-- =============================================================================
-- Sales report for owners and managers
-- =============================================================================
-- Sales are dated by when the money was taken, refunds by when they were made,
-- both as calendar days in Asia/Yangon. total_amount already includes tax and
-- has the discount taken off; payments.amount is not used.
--
-- A function rather than queries from the app, so totals are not cut off at the
-- API's 1,000 rows. SECURITY INVOKER: the row policies still apply.
-- =============================================================================

CREATE INDEX idx_payments_created_at ON public.payments (restaurant_id, created_at);
CREATE INDEX idx_payments_refunded_at ON public.payments (restaurant_id, updated_at)
    WHERE payment_status = 'REFUNDED';

CREATE OR REPLACE FUNCTION public.get_sales_report(
    p_restaurant_id uuid,
    p_from          date,
    p_to            date,
    p_group         text DEFAULT 'day'
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    v_zone   constant text := 'Asia/Yangon';
    v_start  timestamptz;
    v_end    timestamptz;
    v_report jsonb;
BEGIN
    IF NOT coalesce(public.user_has_role('super_admin', 'restaurant_owner', 'manager'), false)
       OR NOT coalesce(public.user_belongs_to_restaurant(p_restaurant_id), false) THEN
        RAISE EXCEPTION 'Forbidden: insufficient permissions to view reports';
    END IF;

    IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 365
       OR p_group IS NULL OR p_group NOT IN ('day', 'week', 'month') THEN
        RAISE EXCEPTION 'Invalid report period';
    END IF;

    v_start := p_from::timestamp AT TIME ZONE v_zone;
    v_end := (p_to + 1)::timestamp AT TIME ZONE v_zone;

    WITH
    -- Money taken in the period, including payments refunded later
    sales AS MATERIALIZED (
        SELECT p.id, p.order_id, p.bill_id, p.payment_method AS method,
               p.total_amount AS received,
               p.tax_amount AS tax,
               p.discount_amount AS discount,
               p.total_amount - p.tax_amount AS net,
               (p.created_at AT TIME ZONE v_zone)::date AS day
        FROM public.payments p
        WHERE p.restaurant_id = p_restaurant_id
          AND p.payment_status IN ('COMPLETED', 'REFUNDED')
          AND p.created_at >= v_start AND p.created_at < v_end
    ),
    refunds AS MATERIALIZED (
        SELECT p.payment_method AS method, p.total_amount AS amount,
               (p.updated_at AT TIME ZONE v_zone)::date AS day
        FROM public.payments p
        WHERE p.restaurant_id = p_restaurant_id
          AND p.payment_status = 'REFUNDED'
          AND p.updated_at >= v_start AND p.updated_at < v_end
    ),
    -- The order each payment was taken from says what kind of sale it was
    typed AS (
        SELECT s.*, o.order_type, o.table_id
        FROM sales s
        JOIN public.orders o ON o.id = s.order_id
    ),
    -- What was sold: a dine-in payment covers every order on its bill
    covered AS (
        SELECT o.id
        FROM sales s
        JOIN public.orders o ON o.id = s.order_id
        WHERE s.bill_id IS NULL
        UNION ALL
        SELECT o.id
        FROM sales s
        JOIN public.orders o ON o.bill_id = s.bill_id
        WHERE o.restaurant_id = p_restaurant_id AND o.status <> 'CANCELLED'
    ),
    sold AS (
        SELECT m.id AS menu_item_id, m.name, m.translations,
               c.id AS category_id, c.name AS category_name, c.translations AS category_translations,
               i.quantity, i.quantity * i.unit_price AS amount
        FROM covered v
        JOIN public.order_items i ON i.order_id = v.id
        JOIN public.menu_items m ON m.id = i.menu_item_id
        JOIN public.categories c ON c.id = m.category_id
    ),
    items AS (
        SELECT menu_item_id, name, translations, sum(quantity) AS quantity, sum(amount) AS amount
        FROM sold
        GROUP BY menu_item_id, name, translations
    ),
    categories AS (
        SELECT category_id, category_name, category_translations, sum(quantity) AS quantity, sum(amount) AS amount
        FROM sold
        GROUP BY category_id, category_name, category_translations
    ),
    buckets AS (
        SELECT DISTINCT date_trunc(p_group, day::timestamp)::date AS bucket
        FROM generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') AS day
    ),
    bucket_sales AS (
        SELECT date_trunc(p_group, day::timestamp)::date AS bucket,
               count(*) AS bills, sum(net) AS net, sum(received) AS received
        FROM sales GROUP BY 1
    ),
    bucket_refunds AS (
        SELECT date_trunc(p_group, day::timestamp)::date AS bucket, sum(amount) AS amount
        FROM refunds GROUP BY 1
    ),
    order_types AS (
        SELECT order_type, count(*) AS bills, sum(net) AS net
        FROM typed GROUP BY order_type
    ),
    methods AS (
        SELECT method, sum(bills) AS bills, sum(received) AS received, sum(refunded) AS refunded
        FROM (
            SELECT method, 1 AS bills, received, 0 AS refunded FROM sales
            UNION ALL
            SELECT method, 0, 0, amount FROM refunds
        ) m
        GROUP BY method
    ),
    table_sales AS (
        SELECT t.id AS table_id, t.table_number, count(*) AS bills, sum(s.net) AS net,
               round(avg(extract(epoch FROM b.closed_at - b.created_at) / 60)) AS minutes
        FROM typed s
        JOIN public.tables t ON t.id = s.table_id
        LEFT JOIN public.bills b ON b.id = s.bill_id
        GROUP BY t.id, t.table_number
    ),
    -- Orders by when they were placed
    placed AS MATERIALIZED (
        SELECT o.id, o.status, o.payment_status, o.order_type, o.created_at AT TIME ZONE v_zone AS local_time
        FROM public.orders o
        WHERE o.restaurant_id = p_restaurant_id
          AND o.created_at >= v_start AND o.created_at < v_end
    ),
    busy AS (
        SELECT local_time FROM placed
        WHERE status <> 'CANCELLED' AND NOT (order_type = 'TAKEAWAY' AND payment_status = 'UNPAID')
    ),
    problems AS (
        SELECT p.id, k.kind
        FROM placed p
        CROSS JOIN LATERAL (VALUES (
            CASE
                WHEN p.status = 'CANCELLED' AND p.payment_status = 'PAID' THEN 'cancelledPaid'
                WHEN p.status = 'CANCELLED' THEN 'cancelled'
                WHEN p.status = 'COMPLETED' AND p.payment_status = 'UNPAID' THEN 'servedUnpaid'
            END
        )) AS k(kind)
        WHERE k.kind IS NOT NULL
    ),
    attention AS (
        SELECT kind, count(*) AS orders,
               coalesce(sum((SELECT sum(i.quantity * i.unit_price) FROM public.order_items i WHERE i.order_id = problems.id)), 0) AS value
        FROM problems
        GROUP BY kind
    ),
    totals AS (
        SELECT count(*) AS bills,
               coalesce(sum(received - tax + discount), 0) AS gross,
               coalesce(sum(discount), 0) AS discounts,
               coalesce(sum(net), 0) AS net,
               coalesce(sum(tax), 0) AS tax,
               coalesce(sum(received), 0) AS received,
               (SELECT coalesce(sum(amount), 0) FROM refunds) AS refunded
        FROM sales
    )
    SELECT jsonb_build_object(
        'summary', (SELECT jsonb_build_object(
            'grossSales', gross,
            'discounts', discounts,
            'netSales', net,
            'tax', tax,
            'received', received,
            'refunds', refunded,
            'receivedAfterRefunds', received - refunded,
            'paidBills', bills,
            'averageBill', CASE WHEN bills = 0 THEN 0 ELSE round(net / bills, 2) END
        ) FROM totals),
        'trend', (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'period', greatest(b.bucket, p_from),
            'paidBills', coalesce(s.bills, 0),
            'netSales', coalesce(s.net, 0),
            'received', coalesce(s.received, 0),
            'refunds', coalesce(r.amount, 0)
        ) ORDER BY b.bucket), '[]') FROM buckets b
            LEFT JOIN bucket_sales s USING (bucket)
            LEFT JOIN bucket_refunds r USING (bucket)),
        'orderTypes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'orderType', order_type, 'paidBills', bills, 'netSales', net
        ) ORDER BY order_type), '[]') FROM order_types),
        'paymentMethods', (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'method', method, 'paidBills', bills, 'received', received, 'refunds', refunded
        ) ORDER BY received DESC, method), '[]') FROM methods),
        'items', (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'menuItemId', menu_item_id, 'name', name, 'translations', translations,
            'quantity', quantity, 'amount', amount
        ) ORDER BY amount DESC, name), '[]') FROM items),
        'categories', (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'categoryId', category_id, 'name', category_name, 'translations', category_translations,
            'quantity', quantity, 'amount', amount
        ) ORDER BY amount DESC, category_name), '[]') FROM categories),
        'tables', (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'tableId', table_id, 'tableNumber', table_number, 'paidBills', bills,
            'netSales', net, 'averageMinutes', minutes
        ) ORDER BY net DESC, table_number), '[]') FROM table_sales),
        'hours', (SELECT coalesce(jsonb_agg(jsonb_build_object('hour', hour, 'orders', orders) ORDER BY hour), '[]')
            FROM (SELECT extract(hour FROM local_time)::int AS hour, count(*) AS orders FROM busy GROUP BY 1) h),
        'weekdays', (SELECT coalesce(jsonb_agg(jsonb_build_object('weekday', weekday, 'orders', orders) ORDER BY weekday), '[]')
            FROM (SELECT extract(isodow FROM local_time)::int AS weekday, count(*) AS orders FROM busy GROUP BY 1) w),
        'attention', (SELECT jsonb_object_agg(k.kind, jsonb_build_object(
            'count', coalesce(a.orders, 0), 'value', coalesce(a.value, 0)
        )) FROM (VALUES ('cancelled'), ('servedUnpaid'), ('cancelledPaid')) AS k(kind)
            LEFT JOIN attention a USING (kind))
    ) INTO v_report;

    RETURN v_report;
END;
$$;

REVOKE ALL ON FUNCTION public.get_sales_report(uuid, date, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_sales_report(uuid, date, date, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.get_sales_report(uuid, date, date, text) IS
    'Sales figures of one restaurant for a period of up to 366 days (Asia/Yangon). '
    'Requires super_admin, or restaurant_owner or manager of that restaurant.';
