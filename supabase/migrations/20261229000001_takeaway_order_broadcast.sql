-- =============================================================================
-- Live status for take-away guests
-- =============================================================================
-- Dine-in guests may read their orders, so Realtime sends them the changes.
-- Take-away guests may not (their orders must not be listable), so the database
-- sends an empty "changed" message on a channel named after the order's random
-- id, and the page reads the order again through the API.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.broadcast_takeaway_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- No order data in the message: the channel is public
    PERFORM realtime.send('{}'::jsonb, 'changed', 'takeaway:' || NEW.id::text, false);
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.broadcast_takeaway_change() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER orders_broadcast_takeaway
    AFTER UPDATE OF status, payment_status ON public.orders
    FOR EACH ROW
    WHEN (
        NEW.order_type = 'TAKEAWAY'
        AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.payment_status IS DISTINCT FROM NEW.payment_status)
    )
    EXECUTE FUNCTION public.broadcast_takeaway_change();
