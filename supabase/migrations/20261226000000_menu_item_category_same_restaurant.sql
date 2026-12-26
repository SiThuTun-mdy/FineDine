-- Owners and managers may edit their own restaurant's menu items. Without a WITH CHECK,
-- an item could be moved into another restaurant's category and appear on that menu.
ALTER POLICY "menu_items_all_restaurant_manager"
    ON public.menu_items
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id = auth.uid()
            AND role IN ('restaurant_owner', 'manager')
            AND restaurant_id = menu_items.restaurant_id
        )
        AND EXISTS (
            SELECT 1 FROM public.categories
            WHERE categories.id = menu_items.category_id
            AND categories.restaurant_id = menu_items.restaurant_id
        )
    );
