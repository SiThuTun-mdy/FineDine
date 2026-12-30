-- =============================================================================
-- Keep sales history when a table is deleted
-- =============================================================================
-- orders.table_id cascades, and payments cascade from orders, so deleting a
-- table erased the money taken at it. A table with orders is now refused; the
-- owner switches it off (is_active = false) instead.
--
-- Deleting a whole restaurant still works: its row is already gone when the
-- cascade reaches the tables.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.keep_table_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.restaurants WHERE id = OLD.restaurant_id)
       AND EXISTS (SELECT 1 FROM public.orders WHERE table_id = OLD.id) THEN
        RAISE EXCEPTION 'Cannot delete table: it has sales history';
    END IF;

    RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.keep_table_history() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tables_keep_history
    BEFORE DELETE ON public.tables
    FOR EACH ROW
    EXECUTE FUNCTION public.keep_table_history();
