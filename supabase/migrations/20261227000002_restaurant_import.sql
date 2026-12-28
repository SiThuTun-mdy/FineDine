-- Creating and updating restaurants from an uploaded workbook.

-- A restaurant created by upload stays offline until its first owner accepts.
ALTER TABLE public.restaurants ADD COLUMN activated_at timestamptz DEFAULT now();
UPDATE public.restaurants SET activated_at = created_at;
COMMENT ON COLUMN public.restaurants.activated_at IS 'NULL until the first owner of an uploaded restaurant accepts.';

CREATE OR REPLACE FUNCTION public.guard_restaurant_activation()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NEW.is_active AND NEW.activated_at IS NULL THEN
        RAISE EXCEPTION 'AWAITING_OWNER';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER guard_restaurant_activation
    BEFORE INSERT OR UPDATE ON public.restaurants
    FOR EACH ROW EXECUTE FUNCTION public.guard_restaurant_activation();

CREATE OR REPLACE FUNCTION public.activate_restaurant_on_owner_acceptance()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    UPDATE public.restaurants
    SET is_active = true, activated_at = now()
    WHERE id = NEW.restaurant_id AND activated_at IS NULL;
    RETURN NEW;
END;
$$;

CREATE TRIGGER activate_restaurant_on_owner_acceptance
    AFTER UPDATE OF status ON public.invites
    FOR EACH ROW
    WHEN (NEW.status = 'accepted' AND NEW.role = 'restaurant_owner')
    EXECUTE FUNCTION public.activate_restaurant_on_owner_acceptance();

CREATE TABLE public.restaurant_imports (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    restaurant_id UUID NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
    uploaded_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    mode          TEXT NOT NULL CHECK (mode IN ('create', 'update')),
    file_sha256   TEXT NOT NULL,
    counts        JSONB NOT NULL DEFAULT '{}'::jsonb,
    changes       JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The same file cannot create two restaurants. Updates are protected by the data version.
CREATE UNIQUE INDEX restaurant_imports_create_once ON public.restaurant_imports(file_sha256) WHERE mode = 'create';

ALTER TABLE public.restaurant_imports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.restaurant_imports FROM anon, authenticated;
GRANT SELECT ON public.restaurant_imports TO authenticated;
GRANT ALL ON public.restaurant_imports TO service_role;
CREATE POLICY "Super admin can view imports"
    ON public.restaurant_imports FOR SELECT TO authenticated
    USING (public.user_has_role('super_admin'));

ALTER TABLE public.invites
    ADD COLUMN import_id   UUID REFERENCES public.restaurant_imports(id) ON DELETE SET NULL,
    ADD COLUMN send_status TEXT CHECK (send_status IN ('sent', 'failed')),
    ADD COLUMN sent_at     TIMESTAMPTZ,
    ADD COLUMN send_error  TEXT;

CREATE UNIQUE INDEX invites_one_open_import_per_email
    ON public.invites (lower(email))
    WHERE import_id IS NOT NULL AND status IN ('pending', 'pending_approval');

-- A fingerprint of everything an export contains, so an old file cannot overwrite newer edits.
CREATE OR REPLACE FUNCTION public.restaurant_data_version(p_restaurant_id UUID)
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT md5(jsonb_build_array(
        (SELECT jsonb_build_array(name, email, phone, address, description, tax_rate, default_locale, logo_url)
           FROM restaurants WHERE id = p_restaurant_id),
        (SELECT jsonb_agg(jsonb_build_array(id, name, translations, sort_order, is_active) ORDER BY id)
           FROM categories WHERE restaurant_id = p_restaurant_id),
        (SELECT jsonb_agg(jsonb_build_array(id, category_id, name, translations, price, description,
                                            is_available, sort_order, image_url) ORDER BY id)
           FROM menu_items WHERE restaurant_id = p_restaurant_id),
        (SELECT jsonb_agg(jsonb_build_array(id, table_number, name, capacity, is_active) ORDER BY id)
           FROM tables WHERE restaurant_id = p_restaurant_id),
        (SELECT jsonb_agg(jsonb_build_array(id, email, full_name, phone, role) ORDER BY id)
           FROM profiles WHERE restaurant_id = p_restaurant_id),
        (SELECT jsonb_agg(jsonb_build_array(id, email, full_name, phone, role) ORDER BY id)
           FROM invites WHERE restaurant_id = p_restaurant_id AND status IN ('pending', 'pending_approval'))
    )::text);
$$;

-- Applies a validated upload in one transaction. Rows that are absent are never deleted.
CREATE OR REPLACE FUNCTION public.import_restaurant(p_payload JSONB, p_actor UUID)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_mode       TEXT := p_payload->>'mode';
    v_restaurant UUID := (p_payload->>'restaurant_id')::uuid;
    v_info       JSONB := p_payload->'restaurant';
    v_import     UUID;
    v_row        JSONB;
    v_count      INTEGER;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = p_actor AND role = 'super_admin' AND is_active) THEN
        RAISE EXCEPTION 'FORBIDDEN';
    END IF;

    IF v_mode = 'create' THEN
        INSERT INTO restaurants (id, name, email, phone, address, description, tax_rate, default_locale,
                                 logo_url, is_active, activated_at)
        VALUES (v_restaurant, v_info->>'name', v_info->>'email', v_info->>'phone', v_info->>'address',
                v_info->>'description', (v_info->>'tax_rate')::numeric, v_info->>'default_locale',
                v_info->>'logo_url', false, NULL);
    ELSIF v_mode = 'update' THEN
        PERFORM 1 FROM restaurants WHERE id = v_restaurant FOR UPDATE;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'UNKNOWN_RESTAURANT';
        END IF;
        IF restaurant_data_version(v_restaurant) <> p_payload->>'version' THEN
            RAISE EXCEPTION 'STALE';
        END IF;
        UPDATE restaurants SET
            name = v_info->>'name', email = v_info->>'email', phone = v_info->>'phone',
            address = v_info->>'address', description = v_info->>'description',
            tax_rate = (v_info->>'tax_rate')::numeric, default_locale = v_info->>'default_locale',
            logo_url = COALESCE(v_info->>'logo_url', logo_url)
        WHERE id = v_restaurant;
    ELSE
        RAISE EXCEPTION 'INVALID_MODE';
    END IF;

    INSERT INTO restaurant_imports (restaurant_id, uploaded_by, mode, file_sha256, counts, changes)
    VALUES (v_restaurant, p_actor, v_mode, p_payload->>'file_sha256', p_payload->'counts', p_payload->'changes')
    RETURNING id INTO v_import;

    FOR v_row IN SELECT * FROM jsonb_array_elements(p_payload->'categories') LOOP
        IF (v_row->>'is_new')::boolean THEN
            INSERT INTO categories (id, restaurant_id, name, translations, sort_order, is_active)
            VALUES ((v_row->>'id')::uuid, v_restaurant, v_row->>'name', v_row->'translations',
                    (v_row->>'sort_order')::int, (v_row->>'is_active')::boolean);
        ELSE
            UPDATE categories SET name = v_row->>'name', translations = v_row->'translations',
                sort_order = (v_row->>'sort_order')::int, is_active = (v_row->>'is_active')::boolean
            WHERE id = (v_row->>'id')::uuid AND restaurant_id = v_restaurant;
            GET DIAGNOSTICS v_count = ROW_COUNT;
            IF v_count <> 1 THEN RAISE EXCEPTION 'UNKNOWN_ROW'; END IF;
        END IF;
    END LOOP;

    FOR v_row IN SELECT * FROM jsonb_array_elements(p_payload->'items') LOOP
        IF NOT EXISTS (SELECT 1 FROM categories
                       WHERE id = (v_row->>'category_id')::uuid AND restaurant_id = v_restaurant) THEN
            RAISE EXCEPTION 'UNKNOWN_ROW';
        END IF;
        IF (v_row->>'is_new')::boolean THEN
            INSERT INTO menu_items (id, restaurant_id, category_id, name, translations, price, description,
                                    is_available, sort_order, image_url)
            VALUES ((v_row->>'id')::uuid, v_restaurant, (v_row->>'category_id')::uuid, v_row->>'name',
                    v_row->'translations', (v_row->>'price')::numeric, v_row->>'description',
                    (v_row->>'is_available')::boolean, (v_row->>'sort_order')::int, v_row->>'image_url');
        ELSE
            UPDATE menu_items SET category_id = (v_row->>'category_id')::uuid, name = v_row->>'name',
                translations = v_row->'translations', price = (v_row->>'price')::numeric,
                description = v_row->>'description', is_available = (v_row->>'is_available')::boolean,
                sort_order = (v_row->>'sort_order')::int, image_url = COALESCE(v_row->>'image_url', image_url)
            WHERE id = (v_row->>'id')::uuid AND restaurant_id = v_restaurant;
            GET DIAGNOSTICS v_count = ROW_COUNT;
            IF v_count <> 1 THEN RAISE EXCEPTION 'UNKNOWN_ROW'; END IF;
        END IF;
    END LOOP;

    FOR v_row IN SELECT * FROM jsonb_array_elements(p_payload->'tables') LOOP
        IF (v_row->>'is_new')::boolean THEN
            INSERT INTO tables (id, restaurant_id, table_number, name, capacity, is_active)
            VALUES ((v_row->>'id')::uuid, v_restaurant, (v_row->>'table_number')::int, v_row->>'name',
                    (v_row->>'capacity')::int, (v_row->>'is_active')::boolean);
        ELSE
            -- The table number is printed in the QR code, so it never changes
            UPDATE tables SET name = v_row->>'name', capacity = (v_row->>'capacity')::int,
                is_active = (v_row->>'is_active')::boolean
            WHERE id = (v_row->>'id')::uuid AND restaurant_id = v_restaurant;
            GET DIAGNOSTICS v_count = ROW_COUNT;
            IF v_count <> 1 THEN RAISE EXCEPTION 'UNKNOWN_ROW'; END IF;
        END IF;
    END LOOP;

    -- Contact details only: roles are never changed by upload
    FOR v_row IN SELECT * FROM jsonb_array_elements(p_payload->'staff') LOOP
        UPDATE profiles SET full_name = v_row->>'full_name', phone = v_row->>'phone'
        WHERE id = (v_row->>'id')::uuid AND restaurant_id = v_restaurant;
        GET DIAGNOSTICS v_count = ROW_COUNT;
        IF v_count = 0 THEN
            UPDATE invites SET full_name = v_row->>'full_name', phone = v_row->>'phone'
            WHERE id = (v_row->>'id')::uuid AND restaurant_id = v_restaurant;
            GET DIAGNOSTICS v_count = ROW_COUNT;
        END IF;
        IF v_count <> 1 THEN RAISE EXCEPTION 'UNKNOWN_ROW'; END IF;
    END LOOP;

    FOR v_row IN SELECT * FROM jsonb_array_elements(p_payload->'invites') LOOP
        IF EXISTS (SELECT 1 FROM profiles WHERE lower(email) = lower(v_row->>'email'))
           OR EXISTS (SELECT 1 FROM invites WHERE lower(email) = lower(v_row->>'email')
                      AND status IN ('pending', 'pending_approval')) THEN
            RAISE EXCEPTION 'EMAIL_IN_USE';
        END IF;
        INSERT INTO invites (email, role, restaurant_id, invited_by, full_name, phone, import_id)
        VALUES (lower(v_row->>'email'), (v_row->>'role')::public.user_role, v_restaurant, p_actor,
                v_row->>'full_name', v_row->>'phone', v_import);
    END LOOP;

    RETURN v_import;
END;
$$;

REVOKE ALL ON FUNCTION public.restaurant_data_version(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_restaurant(JSONB, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restaurant_data_version(UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.import_restaurant(JSONB, UUID) TO service_role;
