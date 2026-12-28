-- Gives every existing restaurant a Burger and features it as Today's Special on
-- the day this migration is applied (database date, UTC). A restaurant that already
-- has an item called Burger keeps it, price included, and only gets it featured.

INSERT INTO public.categories (restaurant_id, name, sort_order)
SELECT r.id, 'Burgers',
       COALESCE((SELECT MAX(sort_order) + 1 FROM public.categories WHERE restaurant_id = r.id), 0)
FROM public.restaurants r
WHERE NOT EXISTS (
        SELECT 1 FROM public.menu_items WHERE restaurant_id = r.id AND lower(name) = 'burger'
      )
  AND NOT EXISTS (
        SELECT 1 FROM public.categories
        WHERE restaurant_id = r.id AND lower(name) = 'burgers' AND is_active
      );

INSERT INTO public.menu_items (restaurant_id, category_id, name, description, price)
SELECT r.id, c.id, 'Burger', 'Beef burger with lettuce, tomato and house sauce', 9.99
FROM public.restaurants r
CROSS JOIN LATERAL (
    SELECT id FROM public.categories
    WHERE restaurant_id = r.id AND lower(name) = 'burgers' AND is_active
    ORDER BY sort_order
    LIMIT 1
) c
WHERE NOT EXISTS (
    SELECT 1 FROM public.menu_items WHERE restaurant_id = r.id AND lower(name) = 'burger'
);

UPDATE public.menu_items SET special_date = CURRENT_DATE WHERE lower(name) = 'burger';
