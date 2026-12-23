-- Lets a customer add items to a table's open bill. The items become a new order,
-- so the kitchen receives them as a new ticket with its own status.
CREATE OR REPLACE FUNCTION public.add_order_to_session(
    p_restaurant_id         UUID,
    p_table_id              UUID,
    p_items                 JSONB,
    p_special_instructions  TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_session_id    UUID;
    v_order_id      UUID;
    v_item          JSONB;
    v_menu_item     RECORD;
BEGIN
    -- Same callers as create_order_with_session: guests, customers, super_admin
    IF auth.uid() IS NOT NULL
       AND COALESCE(current_setting('request.jwt.claims', true)::jsonb->>'role', '') <> 'service_role'
       AND (NOT public.user_has_role('super_admin', 'customer')
            OR NOT public.user_belongs_to_restaurant(p_restaurant_id)) THEN
        RAISE EXCEPTION 'Forbidden: insufficient permissions to create an order';
    END IF;

    PERFORM 1 FROM public.tables
    WHERE id = p_table_id AND restaurant_id = p_restaurant_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Table not found or does not belong to this restaurant';
    END IF;

    SELECT id INTO v_session_id FROM public.order_sessions
    WHERE table_id = p_table_id AND status = 'ACTIVE';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'There is no open bill for this table';
    END IF;

    IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Order has no items';
    END IF;

    INSERT INTO public.orders (restaurant_id, table_session_id, table_id, special_instructions)
    VALUES (p_restaurant_id, v_session_id, p_table_id, p_special_instructions)
    RETURNING id INTO v_order_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        SELECT id, price, is_available, name INTO v_menu_item
        FROM public.menu_items
        WHERE id = (v_item->>'menu_item_id')::UUID AND restaurant_id = p_restaurant_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Menu item not found: %', v_item->>'menu_item_id';
        END IF;
        IF NOT v_menu_item.is_available THEN
            RAISE EXCEPTION 'Menu item is not available: %', v_menu_item.name;
        END IF;

        -- order_items.quantity has a CHECK (quantity > 0)
        INSERT INTO public.order_items (order_id, menu_item_id, quantity, unit_price, special_instructions)
        VALUES (v_order_id, v_menu_item.id, (v_item->>'quantity')::INTEGER,
                v_menu_item.price, v_item->>'special_instructions');
    END LOOP;

    UPDATE public.tables SET status = 'OCCUPIED', updated_at = now() WHERE id = p_table_id;

    RETURN v_order_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.add_order_to_session(UUID, UUID, JSONB, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_order_to_session(UUID, UUID, JSONB, TEXT) TO anon, authenticated, service_role;

-- A payment now closes the session only when no other order on it is unpaid
CREATE OR REPLACE FUNCTION public.process_payment(
    p_order_id          UUID,
    p_amount            DECIMAL(10,2),
    p_tax_amount        DECIMAL(10,2) DEFAULT 0,
    p_discount_amount   DECIMAL(10,2) DEFAULT 0,
    p_payment_method    public.payment_method DEFAULT 'CASH',
    p_transaction_id    TEXT DEFAULT NULL,
    p_notes             TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_order             RECORD;
    v_session           RECORD;
    v_subtotal          DECIMAL(10,2);
    v_tax_rate          DECIMAL(5,4);
    v_calculated_tax    DECIMAL(10,2);
    v_expected_total    DECIMAL(10,2);
    v_payment_id        UUID;
    v_current_user_id   UUID;
    v_restaurant_id     UUID;
    v_is_service_role   BOOLEAN;
BEGIN
    v_current_user_id := auth.uid();
    v_is_service_role := current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role';

    IF v_current_user_id IS NULL AND NOT v_is_service_role THEN
        RAISE EXCEPTION 'Unauthorized: authentication required';
    END IF;

    -- ====================================================================
    -- Step 1: Lock and verify the order
    -- ====================================================================
    SELECT o.*, t.table_id, t.id AS session_id, t.restaurant_id AS session_restaurant_id
    INTO v_order
    FROM public.orders o
    LEFT JOIN public.order_sessions t ON o.table_session_id = t.id
    WHERE o.id = p_order_id
    FOR UPDATE OF o;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found: %', p_order_id;
    END IF;

    v_restaurant_id := v_order.restaurant_id;

    -- ====================================================================
    -- Step 2: Authorization check
    -- ====================================================================
    IF NOT v_is_service_role THEN
        IF NOT public.user_has_role('super_admin', 'restaurant_owner', 'manager', 'cashier')
           OR NOT public.user_belongs_to_restaurant(v_restaurant_id) THEN
            RAISE EXCEPTION 'Forbidden: insufficient permissions to process payment';
        END IF;
    END IF;

    -- ====================================================================
    -- Step 3: Order status validation
    -- ====================================================================
    IF v_order.payment_status = 'PAID' THEN
        RAISE EXCEPTION 'Order is already paid';
    END IF;

    IF v_order.status = 'CANCELLED' THEN
        RAISE EXCEPTION 'Cannot process payment for a cancelled order';
    END IF;

    IF v_order.status != 'READY' THEN
        RAISE EXCEPTION 'Cannot process payment for an order that is not ready. Current status: %', v_order.status;
    END IF;

    -- ====================================================================
    -- Step 4: Calculate subtotal from order items (server-side, never trust client)
    -- ====================================================================
    SELECT COALESCE(SUM(unit_price * quantity), 0) INTO v_subtotal
    FROM public.order_items
    WHERE order_id = p_order_id;

    IF v_subtotal <= 0 THEN
        RAISE EXCEPTION 'Order has no items or subtotal is zero';
    END IF;

    -- ====================================================================
    -- Step 5: Calculate tax from restaurant's tax_rate (server-side)
    -- ====================================================================
    SELECT tax_rate INTO v_tax_rate
    FROM public.restaurants
    WHERE id = v_restaurant_id;

    v_calculated_tax := ROUND(v_subtotal * v_tax_rate, 2);

    -- Validate client-sent tax matches calculated tax (within 1% tolerance for rounding)
    IF ABS(p_tax_amount - v_calculated_tax) > GREATEST(v_calculated_tax * 0.01, 0.01) THEN
        RAISE EXCEPTION 'Tax amount mismatch: expected %, got %', v_calculated_tax, p_tax_amount;
    END IF;

    -- ====================================================================
    -- Step 6: Validate discount
    -- ====================================================================
    IF p_discount_amount < 0 THEN
        RAISE EXCEPTION 'Discount amount cannot be negative';
    END IF;

    IF p_discount_amount > v_subtotal THEN
        RAISE EXCEPTION 'Discount % exceeds order subtotal %', p_discount_amount, v_subtotal;
    END IF;

    -- ====================================================================
    -- Step 7: Calculate expected total and validate payment amount
    -- ====================================================================
    v_expected_total := v_subtotal + v_calculated_tax - p_discount_amount;

    -- Allow free orders (100% discount) but validate amount matches
    -- Use $0.01 tolerance for rounding differences
    IF ABS(p_amount - v_expected_total) > 0.01 THEN
        RAISE EXCEPTION 'Payment amount % does not match order total %. Expected: % (subtotal: % + tax: % - discount: %)',
            p_amount, v_expected_total, v_expected_total, v_subtotal, v_calculated_tax, p_discount_amount;
    END IF;

    -- Block negative total (shouldn't happen after discount validation, but defensive)
    IF v_expected_total < 0 THEN
        RAISE EXCEPTION 'Total amount cannot be negative: %', v_expected_total;
    END IF;

    -- ====================================================================
    -- Step 8: Create payment record
    -- ====================================================================
    INSERT INTO public.payments (
        order_id, restaurant_id, amount, tax_amount, discount_amount,
        total_amount, payment_method, payment_status, transaction_id,
        processed_by, notes
    )
    VALUES (
        p_order_id, v_restaurant_id, p_amount, v_calculated_tax, p_discount_amount,
        v_expected_total, p_payment_method, 'COMPLETED',
        p_transaction_id, v_current_user_id, p_notes
    )
    RETURNING id INTO v_payment_id;

    -- ====================================================================
    -- Step 9: Update order status
    -- ====================================================================
    UPDATE public.orders
    SET payment_status = 'PAID', status = 'COMPLETED', updated_at = now()
    WHERE id = p_order_id;

    -- ====================================================================
    -- Step 10: Close session and release table, once nothing else is owed
    -- ====================================================================
    -- Lock the table so add_order_to_session() cannot add an order meanwhile
    IF v_order.table_id IS NOT NULL THEN
        PERFORM 1 FROM public.tables WHERE id = v_order.table_id FOR UPDATE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.orders
        WHERE table_session_id = v_order.session_id
        AND payment_status = 'UNPAID'
        AND status <> 'CANCELLED'
    ) THEN
        IF v_order.session_id IS NOT NULL THEN
            UPDATE public.order_sessions
            SET status = 'CLOSED', closed_at = now()
            WHERE id = v_order.session_id AND status = 'ACTIVE';
        END IF;

        IF v_order.table_id IS NOT NULL THEN
            UPDATE public.tables
            SET status = 'AVAILABLE', updated_at = now()
            WHERE id = v_order.table_id;
        END IF;
    END IF;

    RETURN v_payment_id;
END;
$$;
