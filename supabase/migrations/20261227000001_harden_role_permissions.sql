-- Harden role permissions: a user's role and restaurant are set only by trusted server code.

-- New accounts start with no role. Sign-up metadata is never used for authorisation.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (id, email, full_name, role, restaurant_id)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
        'customer',
        NULL
    );
    RETURN NEW;
END;
$$;

-- Signed-in users may edit contact details only; the row policies still decide whose.
REVOKE INSERT, UPDATE, TRUNCATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.profiles FROM anon;
DROP POLICY IF EXISTS "profiles_insert_super_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_restaurant_owner" ON public.profiles;

-- Invitations: the service role bypasses row-level security, so it needs no policy.
DROP POLICY IF EXISTS "Service role can manage invites" ON public.invites;
DROP POLICY IF EXISTS "Invited user can update their own pending invite" ON public.invites;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.invites FROM anon;
REVOKE TRUNCATE ON public.invites FROM authenticated;

CREATE POLICY "Invitee can view own invite"
    ON public.invites FOR SELECT TO authenticated
    USING (email = auth.email());

CREATE POLICY "Super admin can manage invites"
    ON public.invites FOR ALL TO authenticated
    USING (public.user_has_role('super_admin'))
    WITH CHECK (public.user_has_role('super_admin'));

-- Only staff roles can be invited. NOT VALID: applies to new and changed rows.
ALTER TABLE public.invites
    ADD CONSTRAINT invites_staff_role_check
    CHECK (role IN ('restaurant_owner', 'manager', 'kitchen_staff', 'waiter', 'cashier')) NOT VALID;
