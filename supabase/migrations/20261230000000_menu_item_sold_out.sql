-- Sold out: the dish stays on the guest menu but cannot be ordered.
-- This differs from is_available = false, which hides the dish from guests.

ALTER TABLE public.menu_items
    ADD COLUMN is_sold_out boolean NOT NULL DEFAULT false;

-- Checked where order lines are written, so it covers dine-in, take-away and any later order path.
-- FOR SHARE makes an order wait for a manager's change that is being saved.
CREATE OR REPLACE FUNCTION public.reject_sold_out_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_name text;
    v_sold_out boolean;
BEGIN
    SELECT name, is_sold_out INTO v_name, v_sold_out
    FROM public.menu_items
    WHERE id = NEW.menu_item_id
    FOR SHARE;

    IF v_sold_out THEN
        RAISE EXCEPTION 'Menu item is sold out: %', v_name;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.reject_sold_out_item() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER order_items_reject_sold_out
    BEFORE INSERT ON public.order_items
    FOR EACH ROW
    EXECUTE FUNCTION public.reject_sold_out_item();
