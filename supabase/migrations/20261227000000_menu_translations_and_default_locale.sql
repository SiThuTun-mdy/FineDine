-- Burmese menu text lives beside the English columns, which stay as the fallback:
--   {"my": {"name": "...", "description": "..."}}
-- The existing row policies on categories and menu_items cover the new column, so only
-- owners and managers of the restaurant (and super admins) can change it.
ALTER TABLE public.categories
    ADD COLUMN translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT categories_translations_is_object CHECK (jsonb_typeof(translations) = 'object');

ALTER TABLE public.menu_items
    ADD COLUMN translations jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT menu_items_translations_is_object CHECK (jsonb_typeof(translations) = 'object');

-- The language a guest or staff member sees until they choose one themselves
ALTER TABLE public.restaurants
    ADD COLUMN default_locale text NOT NULL DEFAULT 'en'
    CONSTRAINT restaurants_default_locale_supported CHECK (default_locale IN ('en', 'my'));
