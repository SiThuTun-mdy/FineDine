-- =============================================================================
-- Development seed data
-- =============================================================================
-- Loaded automatically by `supabase db reset` (see supabase/config.toml [db.seed]).
--
-- Contents:
--   1. The Local Bistro: restaurant, menu and tables
--   2. Trattoria Demo1 (Italian): restaurant, menu and tables, same as hosted
--   3. Demo logins for both restaurants, password "password"
--
-- Local development only. Never run this file against the hosted project.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. The Local Bistro
-- ---------------------------------------------------------------------------
INSERT INTO public.restaurants (id, name, description, phone, email, address, tax_rate)
VALUES (
    '00000000-0000-4000-8000-000000000001',
    'The Local Bistro',
    'Seed restaurant for local development',
    '555-0100',
    'contact@localbistro.dev',
    '123 Dev Street',
    0.0825
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, restaurant_id, name, sort_order)
VALUES
    ('00000000-0000-4000-8000-000000000010', '00000000-0000-4000-8000-000000000001', 'Appetizers', 0),
    ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', 'Main Course', 1),
    ('00000000-0000-4000-8000-000000000012', '00000000-0000-4000-8000-000000000001', 'Desserts', 2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.menu_items (restaurant_id, category_id, name, description, price)
VALUES
    ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000010', 'Garlic Bread', 'Toasted with herb butter', 6.50),
    ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000011', 'Grilled Salmon', 'With seasonal vegetables', 22.00),
    ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000012', 'Chocolate Cake', 'Warm, with vanilla ice cream', 8.00)
ON CONFLICT DO NOTHING;

INSERT INTO public.tables (restaurant_id, table_number, name, capacity)
VALUES
    ('00000000-0000-4000-8000-000000000001', 1, 'Window 1', 2),
    ('00000000-0000-4000-8000-000000000001', 2, 'Window 2', 4),
    ('00000000-0000-4000-8000-000000000001', 3, 'Patio 1', 6)
ON CONFLICT (restaurant_id, table_number) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Trattoria Demo1 (Italian)
-- ---------------------------------------------------------------------------
INSERT INTO public.restaurants (id, name, description, phone, email, address, tax_rate)
VALUES (
    '00000000-0000-4000-8000-000000000101',
    'Trattoria Demo1',
    'Family-style Italian kitchen — demo restaurant',
    '555-0101',
    'ciao@trattoria-demo1.local',
    '12 Via Roma',
    0.0800
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.categories (id, restaurant_id, name, sort_order)
VALUES
    ('00000000-0000-4000-8000-000000000110', '00000000-0000-4000-8000-000000000101', 'Antipasti', 0),
    ('00000000-0000-4000-8000-000000000111', '00000000-0000-4000-8000-000000000101', 'Pasta', 1),
    ('00000000-0000-4000-8000-000000000112', '00000000-0000-4000-8000-000000000101', 'Pizza', 2),
    ('00000000-0000-4000-8000-000000000113', '00000000-0000-4000-8000-000000000101', 'Dolci', 3)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.menu_items (restaurant_id, category_id, name, description, price, sort_order)
VALUES
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000110', 'Bruschetta al Pomodoro', 'Grilled bread, tomato, basil, garlic', 7.50, 0),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000110', 'Caprese Salad', 'Buffalo mozzarella, tomato, basil oil', 10.00, 1),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000111', 'Spaghetti Carbonara', 'Guanciale, egg yolk, pecorino, black pepper', 16.50, 0),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000111', 'Penne all''Arrabbiata', 'Spicy tomato sauce, garlic, chili', 14.00, 1),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000112', 'Pizza Margherita', 'Tomato, fior di latte, basil', 13.00, 0),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000112', 'Pizza Diavola', 'Tomato, mozzarella, spicy salami', 15.50, 1),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000113', 'Tiramisu', 'Espresso-soaked savoiardi, mascarpone', 8.00, 0),
    ('00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000113', 'Panna Cotta', 'Vanilla cream, berry coulis', 7.00, 1)
ON CONFLICT DO NOTHING;

INSERT INTO public.tables (restaurant_id, table_number, name, capacity)
VALUES
    ('00000000-0000-4000-8000-000000000101', 1, 'Terrazza 1', 2),
    ('00000000-0000-4000-8000-000000000101', 2, 'Terrazza 2', 4),
    ('00000000-0000-4000-8000-000000000101', 3, 'Sala 1', 4),
    ('00000000-0000-4000-8000-000000000101', 4, 'Sala 2', 6)
ON CONFLICT (restaurant_id, table_number) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 3. Demo logins (password: "password")
-- ---------------------------------------------------------------------------
-- Written straight to the auth tables, so the local password-strength rule
-- does not apply. handle_new_user() makes every new account a 'customer',
-- so each profile is then given its role and restaurant.
DO $$
DECLARE
    v_user RECORD;
BEGIN
    FOR v_user IN
        SELECT * FROM (VALUES
            ('00000000-0000-4000-8000-0000000000b1'::UUID, 'manager@demo.local',                'manager',          'Demo Manager',  '00000000-0000-4000-8000-000000000001'::UUID),
            ('00000000-0000-4000-8000-0000000000b2'::UUID, 'kitchen_staff@demo.local',          'kitchen_staff',    'Demo Kitchen',  '00000000-0000-4000-8000-000000000001'::UUID),
            ('00000000-0000-4000-8000-0000000000b3'::UUID, 'waiter@demo.local',                 'waiter',           'Demo Waiter',   '00000000-0000-4000-8000-000000000001'::UUID),
            ('00000000-0000-4000-8000-0000000000b4'::UUID, 'cashier@demo.local',                'cashier',          'Demo Cashier',  '00000000-0000-4000-8000-000000000001'::UUID),
            ('00000000-0000-4000-8000-0000000001b1'::UUID, 'restaurant_owner.demo1@demo.local', 'restaurant_owner', 'Demo1 Owner',   '00000000-0000-4000-8000-000000000101'::UUID),
            ('00000000-0000-4000-8000-0000000001b2'::UUID, 'manager.demo1@demo.local',          'manager',          'Demo1 Manager', '00000000-0000-4000-8000-000000000101'::UUID),
            ('00000000-0000-4000-8000-0000000001b3'::UUID, 'kitchen_staff.demo1@demo.local',    'kitchen_staff',    'Demo1 Kitchen', '00000000-0000-4000-8000-000000000101'::UUID),
            ('00000000-0000-4000-8000-0000000001b4'::UUID, 'waiter.demo1@demo.local',           'waiter',           'Demo1 Waiter',  '00000000-0000-4000-8000-000000000101'::UUID),
            ('00000000-0000-4000-8000-0000000001b5'::UUID, 'cashier.demo1@demo.local',          'cashier',          'Demo1 Cashier', '00000000-0000-4000-8000-000000000101'::UUID)
        ) AS u(id, email, role, full_name, restaurant_id)
    LOOP
        IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = v_user.email) THEN
            INSERT INTO auth.users (
                instance_id, id, aud, role, email, encrypted_password,
                email_confirmed_at, created_at, updated_at,
                raw_app_meta_data, raw_user_meta_data,
                confirmation_token, recovery_token, email_change_token_new,
                email_change, email_change_token_current, phone_change,
                phone_change_token, reauthentication_token
            )
            VALUES (
                '00000000-0000-0000-0000-000000000000', v_user.id, 'authenticated', 'authenticated',
                v_user.email, extensions.crypt('password', extensions.gen_salt('bf')),
                now(), now(), now(),
                '{"provider": "email", "providers": ["email"]}'::jsonb,
                jsonb_build_object('full_name', v_user.full_name),
                '', '', '', '', '', '', '', ''
            );

            INSERT INTO auth.identities (
                id, user_id, provider_id, provider, identity_data,
                last_sign_in_at, created_at, updated_at
            )
            VALUES (
                gen_random_uuid(), v_user.id, v_user.id::text, 'email',
                jsonb_build_object('sub', v_user.id::text, 'email', v_user.email, 'email_verified', true),
                now(), now(), now()
            );
        END IF;

        UPDATE public.profiles
        SET role = v_user.role::public.user_role,
            restaurant_id = v_user.restaurant_id,
            full_name = v_user.full_name,
            updated_at = now()
        WHERE email = v_user.email;
    END LOOP;
END;
$$;
