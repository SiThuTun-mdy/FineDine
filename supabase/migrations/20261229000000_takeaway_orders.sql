-- =============================================================================
-- Take-away orders, paid at the counter before the kitchen sees them
-- =============================================================================
-- A take-away order has no table, session or bill. Its life:
--   PENDING/UNPAID --pay_takeaway_order--> PENDING/PAID --kitchen--> READY --> COMPLETED
-- =============================================================================

CREATE TYPE public.order_type AS ENUM ('DINE_IN', 'TAKEAWAY');

ALTER TABLE public.orders
    ADD COLUMN order_type public.order_type NOT NULL DEFAULT 'DINE_IN',
    ADD COLUMN pickup_number integer,
    ALTER COLUMN table_id DROP NOT NULL;

ALTER TABLE public.orders
    ADD CONSTRAINT orders_shape_by_type CHECK (
        (order_type = 'DINE_IN' AND table_id IS NOT NULL AND pickup_number IS NULL)
        OR (order_type = 'TAKEAWAY' AND table_id IS NULL AND table_session_id IS NULL
            AND bill_id IS NULL AND pickup_number IS NOT NULL)
    ),
    -- The pay-first rule, whatever writes the row
    ADD CONSTRAINT orders_takeaway_paid_first CHECK (
        order_type = 'DINE_IN'
        OR status IN ('PENDING', 'CANCELLED')
        OR payment_status = 'PAID'
        OR (status = 'COMPLETED' AND payment_status = 'REFUNDED')
    );

CREATE INDEX idx_orders_takeaway ON public.orders (restaurant_id, created_at DESC)
    WHERE order_type = 'TAKEAWAY';

-- ---------------------------------------------------------------------------
-- Writes go through functions only
-- ---------------------------------------------------------------------------
-- Any signed-in account could insert an order for any restaurant, already paid,
-- and staff could mark one paid without a payment. The app never writes these
-- tables directly.
REVOKE INSERT, UPDATE ON public.orders FROM anon, authenticated;
REVOKE INSERT, UPDATE ON public.order_items FROM anon, authenticated;
REVOKE INSERT, UPDATE ON public.payments FROM anon, authenticated;

DROP POLICY IF EXISTS "orders_insert_authenticated" ON public.orders;
DROP POLICY IF EXISTS "orders_update_kitchen_staff" ON public.orders;
DROP POLICY IF EXISTS "orders_update_cashier" ON public.orders;
DROP POLICY IF EXISTS "orders_update_waiter" ON public.orders;
DROP POLICY IF EXISTS "order_items_insert_restaurant_staff" ON public.order_items;
DROP POLICY IF EXISTS "payments_insert_cashier_manager" ON public.payments;

-- ---------------------------------------------------------------------------
-- The kitchen cannot read a take-away order until it is paid
-- ---------------------------------------------------------------------------
CREATE POLICY orders_kitchen_waits_for_payment ON public.orders
    AS RESTRICTIVE FOR SELECT TO authenticated
    USING (
        order_type = 'DINE_IN'
        OR payment_status <> 'UNPAID'
        OR NOT public.user_has_role('kitchen_staff')
    );

-- ---------------------------------------------------------------------------
-- Pick-up numbers: per restaurant, from 1 each day in Myanmar
-- ---------------------------------------------------------------------------
CREATE TABLE public.takeaway_counters (
    restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
    business_day  date NOT NULL,
    last_number   integer NOT NULL,
    PRIMARY KEY (restaurant_id, business_day)
);
ALTER TABLE public.takeaway_counters ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.takeaway_counters FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.takeaway_counters TO service_role;

-- ---------------------------------------------------------------------------
-- create_takeaway_order: guests may call it
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_takeaway_order(
    p_restaurant_id uuid,
    p_customer_name text,
    p_items         jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_order_id  uuid;
    v_number    integer;
    v_waiting   integer;
    v_item      jsonb;
    v_menu_item record;
    v_quantity  integer;
BEGIN
    PERFORM 1 FROM public.restaurants WHERE id = p_restaurant_id AND is_active;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Restaurant not found';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array'
       OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
        RAISE EXCEPTION 'An order needs between 1 and 50 items';
    END IF;

    IF length(p_customer_name) > 60 THEN
        RAISE EXCEPTION 'Name is too long';
    END IF;

    -- Taking the number first locks the counter, so the limit below cannot be raced
    INSERT INTO public.takeaway_counters AS c (restaurant_id, business_day, last_number)
    VALUES (p_restaurant_id, (now() AT TIME ZONE 'Asia/Yangon')::date, 1)
    ON CONFLICT (restaurant_id, business_day) DO UPDATE SET last_number = c.last_number + 1
    RETURNING last_number INTO v_number;

    SELECT count(*) INTO v_waiting
    FROM public.orders
    WHERE restaurant_id = p_restaurant_id AND order_type = 'TAKEAWAY'
    AND status = 'PENDING' AND payment_status = 'UNPAID'
    AND created_at > now() - interval '1 hour';

    IF v_waiting >= 30 THEN
        RAISE EXCEPTION 'Too many unpaid take-away orders. Please order at the counter.';
    END IF;

    INSERT INTO public.orders (restaurant_id, order_type, pickup_number, customer_name)
    VALUES (p_restaurant_id, 'TAKEAWAY', v_number, nullif(btrim(p_customer_name), ''))
    RETURNING id INTO v_order_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        SELECT id, price, is_available, name INTO v_menu_item
        FROM public.menu_items
        WHERE id = (v_item->>'menu_item_id')::uuid AND restaurant_id = p_restaurant_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Menu item not found: %', v_item->>'menu_item_id';
        END IF;
        IF NOT v_menu_item.is_available THEN
            RAISE EXCEPTION 'Menu item is not available: %', v_menu_item.name;
        END IF;

        v_quantity := (v_item->>'quantity')::integer;
        IF v_quantity IS NULL OR v_quantity NOT BETWEEN 1 AND 99 THEN
            RAISE EXCEPTION 'Quantity must be between 1 and 99 for item: %', v_menu_item.name;
        END IF;
        IF length(v_item->>'special_instructions') > 200 THEN
            RAISE EXCEPTION 'Instructions are too long';
        END IF;

        INSERT INTO public.order_items (order_id, menu_item_id, quantity, unit_price, special_instructions)
        VALUES (v_order_id, v_menu_item.id, v_quantity, v_menu_item.price, v_item->>'special_instructions');
    END LOOP;

    RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_takeaway_order(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_takeaway_order(uuid, text, jsonb) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- pay_takeaway_order: counter staff, same amount rules as process_payment
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pay_takeaway_order(
    p_order_id        uuid,
    p_amount          numeric,
    p_tax_amount      numeric,
    p_discount_amount numeric,
    p_payment_method  public.payment_method,
    p_transaction_id  text DEFAULT NULL,
    p_notes           text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_order      public.orders%ROWTYPE;
    v_subtotal   numeric(10,2);
    v_tax        numeric(10,2);
    v_total      numeric(10,2);
    v_payment_id uuid;
    v_is_service_role boolean :=
        coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role', false);
BEGIN
    IF auth.uid() IS NULL AND NOT v_is_service_role THEN
        RAISE EXCEPTION 'Unauthorized: authentication required';
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found: %', p_order_id;
    END IF;

    IF NOT v_is_service_role THEN
        IF NOT coalesce(public.user_has_role('super_admin', 'restaurant_owner', 'manager', 'cashier'), false)
           OR NOT coalesce(public.user_belongs_to_restaurant(v_order.restaurant_id), false) THEN
            RAISE EXCEPTION 'Forbidden: insufficient permissions to process payment';
        END IF;
    END IF;

    IF v_order.order_type <> 'TAKEAWAY' THEN
        RAISE EXCEPTION 'Not a take-away order';
    END IF;
    IF v_order.payment_status <> 'UNPAID' THEN
        RAISE EXCEPTION 'Order is already paid';
    END IF;
    IF v_order.status <> 'PENDING' THEN
        RAISE EXCEPTION 'Cannot process payment for a cancelled order';
    END IF;

    SELECT coalesce(sum(unit_price * quantity), 0) INTO v_subtotal
    FROM public.order_items WHERE order_id = p_order_id;
    IF v_subtotal <= 0 THEN
        RAISE EXCEPTION 'Bill has no items or subtotal is zero';
    END IF;

    SELECT round(v_subtotal * tax_rate, 2) INTO v_tax
    FROM public.restaurants WHERE id = v_order.restaurant_id;

    IF p_tax_amount IS NULL OR abs(p_tax_amount - v_tax) > greatest(v_tax * 0.01, 0.01) THEN
        RAISE EXCEPTION 'Tax amount mismatch: expected %, got %', v_tax, p_tax_amount;
    END IF;
    IF p_discount_amount IS NULL OR p_discount_amount < 0 THEN
        RAISE EXCEPTION 'Discount amount cannot be negative';
    END IF;
    IF p_discount_amount > v_subtotal THEN
        RAISE EXCEPTION 'Discount % exceeds bill subtotal %', p_discount_amount, v_subtotal;
    END IF;

    v_total := v_subtotal + v_tax - p_discount_amount;
    IF p_amount IS NULL OR abs(p_amount - v_total) > 0.01 THEN
        RAISE EXCEPTION 'Payment amount % does not match bill total %', p_amount, v_total;
    END IF;

    INSERT INTO public.payments (
        order_id, restaurant_id, amount, tax_amount, discount_amount, total_amount,
        payment_method, payment_status, transaction_id, processed_by, notes
    )
    VALUES (
        p_order_id, v_order.restaurant_id, p_amount, v_tax, p_discount_amount, v_total,
        p_payment_method, 'COMPLETED', p_transaction_id, auth.uid(), p_notes
    )
    RETURNING id INTO v_payment_id;

    -- Stays PENDING: this is what puts it in front of the kitchen
    UPDATE public.orders SET payment_status = 'PAID', updated_at = now() WHERE id = p_order_id;

    RETURN v_payment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.pay_takeaway_order(uuid, numeric, numeric, numeric, public.payment_method, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pay_takeaway_order(uuid, numeric, numeric, numeric, public.payment_method, text, text) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- update_order_status: adds the cashier's two take-away actions
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_order_status(
    p_order_id   uuid,
    p_new_status public.order_status
)
RETURNS public.order_status
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_order public.orders%ROWTYPE;
    v_valid boolean;
    v_is_service_role boolean :=
        coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role', false);
BEGIN
    IF auth.uid() IS NULL AND NOT v_is_service_role THEN
        RAISE EXCEPTION 'Unauthorized: authentication required';
    END IF;

    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found: %', p_order_id;
    END IF;

    IF NOT v_is_service_role THEN
        IF NOT coalesce(public.user_belongs_to_restaurant(v_order.restaurant_id), false) THEN
            RAISE EXCEPTION 'Forbidden: insufficient permissions for this order';
        END IF;
        IF NOT coalesce(public.user_has_role('super_admin', 'restaurant_owner', 'manager', 'kitchen_staff'), false) THEN
            IF NOT (
                coalesce(public.user_has_role('cashier'), false)
                AND v_order.order_type = 'TAKEAWAY'
                AND (
                    (v_order.status = 'READY' AND p_new_status = 'COMPLETED' AND v_order.payment_status = 'PAID')
                    OR (v_order.status = 'PENDING' AND p_new_status = 'CANCELLED' AND v_order.payment_status = 'UNPAID')
                )
            ) THEN
                RAISE EXCEPTION 'Forbidden: insufficient permissions for this order';
            END IF;
        END IF;
    END IF;

    v_valid := CASE
        WHEN p_new_status = 'CANCELLED' THEN v_order.status <> 'COMPLETED'
        ELSE (v_order.status, p_new_status) IN (
            ('PENDING', 'ACCEPTED'), ('ACCEPTED', 'PREPARING'), ('PREPARING', 'READY'), ('READY', 'COMPLETED')
        )
    END;

    IF p_new_status = 'CANCELLED' AND v_order.status = 'COMPLETED' THEN
        RAISE EXCEPTION 'Cannot cancel a completed order';
    END IF;
    IF NOT coalesce(v_valid, false) THEN
        RAISE EXCEPTION 'Invalid status transition: % -> %', v_order.status, p_new_status;
    END IF;
    IF v_order.order_type = 'TAKEAWAY' AND v_order.payment_status <> 'PAID' AND p_new_status <> 'CANCELLED' THEN
        RAISE EXCEPTION 'Take-away order must be paid first';
    END IF;

    UPDATE public.orders SET status = p_new_status, updated_at = now() WHERE id = p_order_id;
    RETURN p_new_status;
END;
$$;

-- ---------------------------------------------------------------------------
-- refund_payment: as before, and cancels an uncollected take-away order
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.refund_payment(
    p_payment_id    UUID,
    p_reason        TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_payment           RECORD;
    v_current_user_id   UUID;
    v_restaurant_id     UUID;
    v_is_service_role   BOOLEAN;
BEGIN
    v_current_user_id := auth.uid();
    v_is_service_role := coalesce(current_setting('request.jwt.claims', true)::jsonb->>'role' = 'service_role', false);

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

    -- A take-away order not yet handed over is cancelled with the refund, in one statement
    UPDATE public.orders
    SET payment_status = 'REFUNDED',
        status = CASE WHEN order_type = 'TAKEAWAY' AND status <> 'COMPLETED' THEN 'CANCELLED' ELSE status END,
        updated_at = now()
    WHERE id = v_payment.order_id
    OR (bill_id = v_payment.bill_id AND payment_status = 'PAID');

    RETURN p_payment_id;
END;
$$;
