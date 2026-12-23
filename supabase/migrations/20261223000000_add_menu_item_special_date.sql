-- Today's special: a menu item is a special on the date stored here, so it stops
-- being one by itself the next day. Existing menu_items RLS policies already let
-- owners and managers update it and customers read it.
ALTER TABLE public.menu_items ADD COLUMN special_date DATE;

COMMENT ON COLUMN public.menu_items.special_date IS 'Date (restaurant local) on which the item is shown as Today''s Special. NULL if never featured.';
