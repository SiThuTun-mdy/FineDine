-- =============================================================================
-- Multiple orders per table on one bill
-- =============================================================================
-- Before: a table had one ACTIVE session holding one order. A second order was
--         rejected until the first was paid.
-- After:  the first order opens a bill for the table and later orders join it.
--         Each order has its own session and status. Paying settles the whole
--         bill and closes it, so the next order opens a new one.
--
-- bill_status: OPEN -> PAID (process_payment) or OPEN -> VOID (release_table)
-- Lock order in every function: tables -> bills -> orders
-- =============================================================================

CREATE TYPE public.bill_status AS ENUM ('OPEN', 'PAID', 'VOID');

CREATE TABLE public.bills (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id   UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
    table_id        UUID NOT NULL REFERENCES public.tables(id) ON DELETE CASCADE,
    status          public.bill_status NOT NULL DEFAULT 'OPEN',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    closed_at       TIMESTAMPTZ
);

COMMENT ON TABLE public.bills IS 'One bill per table visit. Groups every order placed until the bill is paid or the table is released.';

ALTER TABLE public.orders
    ADD COLUMN bill_id UUID REFERENCES public.bills(id) ON DELETE SET NULL;
ALTER TABLE public.payments
    ADD COLUMN bill_id UUID REFERENCES public.bills(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.orders.bill_id IS 'Bill this order is charged to. Orders placed at a table share its OPEN bill.';
COMMENT ON COLUMN public.orders.table_session_id IS 'This order''s own session. Each order has a separate session.';
COMMENT ON COLUMN public.payments.bill_id IS 'Bill settled by this payment.';
COMMENT ON COLUMN public.payments.order_id IS 'Order the payment was taken from. The payment covers every order on bill_id.';
COMMENT ON TABLE public.order_sessions IS 'One session per order. A table can have several ACTIVE sessions, all on its OPEN bill.';

-- ---------------------------------------------------------------------------
-- Backfill: one bill per existing session, reusing the session id
-- ---------------------------------------------------------------------------
-- ACTIVE sessions of the same table share one bill, because only one may be OPEN.
CREATE TEMP TABLE session_bill AS
SELECT
    s.id AS session_id,
    CASE WHEN s.status = 'ACTIVE'
        THEN first_value(s.id) OVER (PARTITION BY s.table_id, s.status ORDER BY s.created_at, s.id)
        ELSE s.id
    END AS bill_id
FROM public.order_sessions s
WHERE EXISTS (SELECT 1 FROM public.orders o WHERE o.table_session_id = s.id);

INSERT INTO public.bills (id, restaurant_id, table_id, status, created_at, closed_at)
SELECT
    s.id, s.restaurant_id, s.table_id,
    CASE s.status
        WHEN 'ACTIVE' THEN 'OPEN'
        WHEN 'CLOSED' THEN 'PAID'
        ELSE 'VOID'
    END::public.bill_status,
    s.created_at, s.closed_at
FROM public.order_sessions s
WHERE s.id IN (SELECT bill_id FROM session_bill);

-- Keep updated_at as it was: linking a bill is not a change to the order
ALTER TABLE public.orders DISABLE TRIGGER set_updated_at_orders;
ALTER TABLE public.payments DISABLE TRIGGER set_updated_at_payments;

UPDATE public.orders o
SET bill_id = sb.bill_id
FROM session_bill sb
WHERE o.table_session_id = sb.session_id;

UPDATE public.payments p
SET bill_id = o.bill_id
FROM public.orders o
WHERE p.order_id = o.id;

DROP TABLE session_bill;

ALTER TABLE public.orders ENABLE TRIGGER set_updated_at_orders;
ALTER TABLE public.payments ENABLE TRIGGER set_updated_at_payments;

CREATE UNIQUE INDEX idx_bills_one_open_per_table ON public.bills(table_id) WHERE status = 'OPEN';
CREATE INDEX idx_bills_table_id ON public.bills(table_id, created_at DESC);
CREATE INDEX idx_bills_restaurant_id ON public.bills(restaurant_id, status);
CREATE INDEX idx_orders_bill_id ON public.orders(bill_id);
CREATE INDEX idx_payments_bill_id ON public.payments(bill_id);

-- ---------------------------------------------------------------------------
-- RLS: read-only for clients. Only the functions below write bills.
-- ---------------------------------------------------------------------------
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.bills FROM anon, authenticated;
GRANT SELECT ON public.bills TO anon, authenticated;
GRANT ALL ON public.bills TO service_role;

-- Same roles as "View payments" in feature-spec.md section 11
CREATE POLICY bills_select_restaurant_staff ON public.bills
    FOR SELECT
    TO authenticated
    USING (
        public.user_has_role('super_admin', 'restaurant_owner', 'manager', 'waiter', 'cashier')
        AND public.user_belongs_to_restaurant(restaurant_id)
    );

-- Same scope as order_sessions_select_public_active
CREATE POLICY bills_select_public ON public.bills
    FOR SELECT
    TO public
    USING (
        auth.uid() IS NULL
        AND status IN ('OPEN', 'PAID')
        AND EXISTS (
            SELECT 1 FROM public.tables t
            JOIN public.restaurants r ON r.id = t.restaurant_id
            WHERE t.id = bills.table_id AND t.is_active = true AND r.is_active = true
        )
    );

ALTER PUBLICATION supabase_realtime ADD TABLE public.bills;

-- ---------------------------------------------------------------------------
-- 1. create_order_with_session
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_order_with_session(
    p_restaurant_id     UUID,
    p_table_id          UUID,
    p_customer_name     TEXT DEFAULT NULL,
    p_special_instructions TEXT DEFAULT NULL,
    p_items             JSONB DEFAULT '[]'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_bill_id       UUID;
    v_session_id    UUID;
    v_order_id      UUID;
    v_item          JSONB;
    v_menu_item     RECORD;
    v_new_order     RECORD;
    v_current_user_id UUID;
    v_restaurant_id UUID;
    v_is_service_role BOOLEAN;
BEGIN
    v_current_user_id := auth.uid();
    v_is_service_role := current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role';

    -- Allow: anon (customers), authenticated (super_admin/customer), service_role
    -- No authentication check here — anonymous customers are allowed

    -- -----------------------------------------------------------------------
    -- Step 1: Lock the table row, so concurrent orders share one bill
    -- -----------------------------------------------------------------------
    SELECT restaurant_id INTO v_restaurant_id
    FROM public.tables
    WHERE id = p_table_id
    AND restaurant_id = p_restaurant_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Table not found or does not belong to this restaurant';
    END IF;

    -- Authorization: role + restaurant membership (skip for service_role and anon)
    IF NOT v_is_service_role AND v_current_user_id IS NOT NULL THEN
        IF NOT public.user_has_role('super_admin', 'customer')
           OR NOT public.user_belongs_to_restaurant(v_restaurant_id) THEN
            RAISE EXCEPTION 'Forbidden: insufficient permissions to create an order';
        END IF;
    END IF;
    -- If auth.uid() IS NULL — anonymous customer, proceed with order

    -- -----------------------------------------------------------------------
    -- Step 2: Join the table's open bill, or open one for the first order
    -- -----------------------------------------------------------------------
    SELECT id INTO v_bill_id
    FROM public.bills
    WHERE table_id = p_table_id
    AND status = 'OPEN';

    IF NOT FOUND THEN
        INSERT INTO public.bills (restaurant_id, table_id)
        VALUES (v_restaurant_id, p_table_id)
        RETURNING id INTO v_bill_id;
    END IF;

    -- -----------------------------------------------------------------------
    -- Step 3: Create this order's own session
    -- -----------------------------------------------------------------------
    INSERT INTO public.order_sessions (restaurant_id, table_id, status)
    VALUES (v_restaurant_id, p_table_id, 'ACTIVE')
    RETURNING id INTO v_session_id;

    -- -----------------------------------------------------------------------
    -- Step 4: Create the order
    -- -----------------------------------------------------------------------
    INSERT INTO public.orders (
        restaurant_id,
        table_session_id,
        bill_id,
        table_id,
        customer_name,
        status,
        payment_status,
        special_instructions
    )
    VALUES (
        v_restaurant_id,
        v_session_id,
        v_bill_id,
        p_table_id,
        p_customer_name,
        'PENDING',
        'UNPAID',
        p_special_instructions
    )
    RETURNING * INTO v_new_order;

    v_order_id := v_new_order.id;

    -- -----------------------------------------------------------------------
    -- Step 5: Insert order items
    -- -----------------------------------------------------------------------
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        SELECT id, price, is_available, name INTO v_menu_item
        FROM public.menu_items
        WHERE id = (v_item->>'menu_item_id')::UUID
        AND restaurant_id = v_restaurant_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Menu item not found: %', v_item->>'menu_item_id';
        END IF;

        IF NOT v_menu_item.is_available THEN
            RAISE EXCEPTION 'Menu item is not available: %', v_menu_item.name;
        END IF;

        IF (v_item->>'quantity')::INTEGER <= 0 THEN
            RAISE EXCEPTION 'Quantity must be at least 1 for item: %', v_menu_item.name;
        END IF;

        INSERT INTO public.order_items (
            order_id,
            menu_item_id,
            quantity,
            unit_price,
            special_instructions
        )
        VALUES (
            v_order_id,
            (v_item->>'menu_item_id')::UUID,
            (v_item->>'quantity')::INTEGER,
            v_menu_item.price,
            v_item->>'special_instructions'
        );
    END LOOP;

    -- -----------------------------------------------------------------------
    -- Step 6: Update table status to OCCUPIED
    -- -----------------------------------------------------------------------
    UPDATE public.tables
    SET status = 'OCCUPIED', updated_at = now()
    WHERE id = p_table_id;

    RETURN v_order_id;
END;
$$;

COMMENT ON FUNCTION public.create_order_with_session(UUID, UUID, TEXT, TEXT, JSONB) IS
    'Atomically creates an order with its own session on the table''s OPEN bill, opening a bill if there is none. '
    'Items is a JSONB array of {menu_item_id, quantity, special_instructions}. '
    'Allows anonymous customers (anon) to place orders. Authenticated users must be super_admin or customer.';

-- ---------------------------------------------------------------------------
-- 2. process_payment: p_order_id may be any order on the bill
-- ---------------------------------------------------------------------------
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
    v_bill_status       public.bill_status;
    v_not_ready         INTEGER;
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
    -- Step 1: Find the order
    -- ====================================================================
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;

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
    -- Step 3: Lock table, bill, then orders, and validate their status
    -- ====================================================================
    -- The table row is locked first, as in create_order_with_session(), so an
    -- order cannot join the bill while it is being paid.
    PERFORM 1 FROM public.tables WHERE id = v_order.table_id FOR UPDATE;

    SELECT status INTO v_bill_status
    FROM public.bills WHERE id = v_order.bill_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order has no bill: %', p_order_id;
    END IF;

    PERFORM 1 FROM public.orders WHERE bill_id = v_order.bill_id ORDER BY id FOR UPDATE;

    -- Re-read now that the rows are locked
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;

    IF v_order.payment_status = 'PAID' OR v_bill_status = 'PAID' THEN
        RAISE EXCEPTION 'Order is already paid';
    END IF;

    IF v_order.status = 'CANCELLED' OR v_bill_status = 'VOID' THEN
        RAISE EXCEPTION 'Cannot process payment for a cancelled order';
    END IF;

    SELECT COUNT(*) INTO v_not_ready
    FROM public.orders
    WHERE bill_id = v_order.bill_id
    AND status NOT IN ('READY', 'COMPLETED', 'CANCELLED');

    IF v_not_ready > 0 THEN
        RAISE EXCEPTION 'Cannot process payment: % order(s) on this bill are not ready', v_not_ready;
    END IF;

    -- ====================================================================
    -- Step 4: Subtotal of every order on the bill (never trust the client)
    -- ====================================================================
    SELECT COALESCE(SUM(oi.unit_price * oi.quantity), 0) INTO v_subtotal
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE o.bill_id = v_order.bill_id
    AND o.status != 'CANCELLED';

    IF v_subtotal <= 0 THEN
        RAISE EXCEPTION 'Bill has no items or subtotal is zero';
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
        RAISE EXCEPTION 'Discount % exceeds bill subtotal %', p_discount_amount, v_subtotal;
    END IF;

    -- ====================================================================
    -- Step 7: Calculate expected total and validate payment amount
    -- ====================================================================
    v_expected_total := v_subtotal + v_calculated_tax - p_discount_amount;

    -- Allow free orders (100% discount) but validate amount matches
    -- Use $0.01 tolerance for rounding differences
    IF ABS(p_amount - v_expected_total) > 0.01 THEN
        RAISE EXCEPTION 'Payment amount % does not match bill total %. Expected: % (subtotal: % + tax: % - discount: %)',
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
        order_id, bill_id, restaurant_id, amount, tax_amount, discount_amount,
        total_amount, payment_method, payment_status, transaction_id,
        processed_by, notes
    )
    VALUES (
        p_order_id, v_order.bill_id, v_restaurant_id, p_amount, v_calculated_tax, p_discount_amount,
        v_expected_total, p_payment_method, 'COMPLETED',
        p_transaction_id, v_current_user_id, p_notes
    )
    RETURNING id INTO v_payment_id;

    -- ====================================================================
    -- Step 9: Complete every order on the bill
    -- ====================================================================
    UPDATE public.orders
    SET payment_status = 'PAID', status = 'COMPLETED', updated_at = now()
    WHERE bill_id = v_order.bill_id AND status != 'CANCELLED';

    -- ====================================================================
    -- Step 10: Close the bill and its sessions, then release the table
    -- ====================================================================
    UPDATE public.bills
    SET status = 'PAID', closed_at = now()
    WHERE id = v_order.bill_id;

    UPDATE public.order_sessions
    SET status = 'CLOSED', closed_at = now()
    WHERE status = 'ACTIVE'
    AND id IN (
        SELECT table_session_id FROM public.orders WHERE bill_id = v_order.bill_id
    );

    UPDATE public.tables
    SET status = 'AVAILABLE', updated_at = now()
    WHERE id = v_order.table_id;

    RETURN v_payment_id;
END;
$$;

COMMENT ON FUNCTION public.process_payment(UUID, DECIMAL, DECIMAL, DECIMAL, public.payment_method, TEXT, TEXT) IS
    'Atomically pays the whole bill that p_order_id belongs to, with server-side amount validation. '
    'Every order on the bill must be READY, COMPLETED or CANCELLED; cancelled orders are not charged. '
    'Completes the orders, closes the bill and its sessions, and releases the table. '
    'Requires super_admin, restaurant_owner, manager, or cashier role.';

-- ---------------------------------------------------------------------------
-- 3. release_table
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_table(
    p_table_id  UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_current_user_id   UUID;
    v_restaurant_id     UUID;
    v_is_service_role   BOOLEAN;
BEGIN
    v_current_user_id := auth.uid();
    v_is_service_role := current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role';

    IF v_current_user_id IS NULL AND NOT v_is_service_role THEN
        RAISE EXCEPTION 'Unauthorized: authentication required';
    END IF;

    -- Same lock order as create_order_with_session() and process_payment()
    SELECT restaurant_id INTO v_restaurant_id
    FROM public.tables
    WHERE id = p_table_id
    FOR UPDATE;

    IF NOT FOUND OR NOT EXISTS (
        SELECT 1 FROM public.order_sessions
        WHERE table_id = p_table_id AND status = 'ACTIVE'
    ) THEN
        RAISE EXCEPTION 'No active session found for this table';
    END IF;

    IF NOT v_is_service_role THEN
        IF NOT public.user_has_role('super_admin', 'restaurant_owner', 'manager', 'waiter')
           OR NOT public.user_belongs_to_restaurant(v_restaurant_id) THEN
            RAISE EXCEPTION 'Forbidden: insufficient permissions to release this table';
        END IF;
    END IF;

    UPDATE public.orders
    SET status = 'CANCELLED', updated_at = now()
    WHERE table_session_id IN (
        SELECT id FROM public.order_sessions
        WHERE table_id = p_table_id AND status = 'ACTIVE'
    )
    AND payment_status = 'UNPAID' AND status != 'CANCELLED';

    UPDATE public.order_sessions
    SET status = 'RELEASED', closed_at = now()
    WHERE table_id = p_table_id AND status = 'ACTIVE';

    UPDATE public.bills
    SET status = 'VOID', closed_at = now()
    WHERE table_id = p_table_id AND status = 'OPEN';

    UPDATE public.tables
    SET status = 'AVAILABLE', updated_at = now()
    WHERE id = p_table_id;
END;
$$;

COMMENT ON FUNCTION public.release_table(UUID) IS
    'Manually releases a table: cancels unpaid orders, closes their sessions as RELEASED, voids the open bill, '
    'and sets table status to AVAILABLE. Requires super_admin, restaurant_owner, manager, or waiter role.';

-- ---------------------------------------------------------------------------
-- 4. refund_payment
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refund_payment(
    p_payment_id    UUID,
    p_reason        TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_payment           RECORD;
    v_current_user_id   UUID;
    v_restaurant_id     UUID;
    v_is_service_role   BOOLEAN;
BEGIN
    v_current_user_id := auth.uid();
    v_is_service_role := current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role';

    IF v_current_user_id IS NULL AND NOT v_is_service_role THEN
        RAISE EXCEPTION 'Unauthorized: authentication required';
    END IF;

    SELECT * INTO v_payment
    FROM public.payments WHERE id = p_payment_id FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Payment not found: %', p_payment_id;
    END IF;

    v_restaurant_id := v_payment.restaurant_id;

    IF NOT v_is_service_role THEN
        IF NOT public.user_has_role('super_admin', 'restaurant_owner', 'manager', 'cashier')
           OR NOT public.user_belongs_to_restaurant(v_restaurant_id) THEN
            RAISE EXCEPTION 'Forbidden: insufficient permissions to refund this payment';
        END IF;
    END IF;

    -- Better error messages for different statuses
    IF v_payment.payment_status = 'REFUNDED' THEN
        RAISE EXCEPTION 'Payment has already been refunded';
    ELSIF v_payment.payment_status != 'COMPLETED' THEN
        RAISE EXCEPTION 'Cannot refund a payment that is not completed. Current status: %', v_payment.payment_status;
    END IF;

    IF p_reason IS NULL OR length(trim(p_reason)) = 0 THEN
        RAISE EXCEPTION 'A refund reason is required';
    END IF;

    UPDATE public.payments
    SET payment_status = 'REFUNDED',
        notes = COALESCE(notes || E'\n', '') || 'REFUNDED by ' || COALESCE(v_current_user_id::TEXT, 'system') || ': ' || p_reason,
        updated_at = now()
    WHERE id = p_payment_id;

    UPDATE public.orders
    SET payment_status = 'REFUNDED', updated_at = now()
    WHERE id = v_payment.order_id
    OR (bill_id = v_payment.bill_id AND payment_status = 'PAID');

    RETURN p_payment_id;
END;
$$;

COMMENT ON FUNCTION public.refund_payment(UUID, TEXT) IS
    'Reverses a completed payment: sets payment_status to REFUNDED, appends the reason to notes, '
    'and marks every paid order on the bill REFUNDED. The bill stays closed. '
    'Requires super_admin, restaurant_owner, manager, or cashier role.';
