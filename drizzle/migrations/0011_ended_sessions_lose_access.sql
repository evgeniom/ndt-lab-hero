-- A token whose session was ended (global sign-out after a password reset) must stop working at once,
-- not when it expires. Service-role and anon calls carry no session_id and are unaffected.
CREATE OR REPLACE FUNCTION public.session_is_live()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN nullif(auth.jwt() ->> 'session_id', '') IS NULL THEN true
    ELSE EXISTS (SELECT 1 FROM auth.sessions s WHERE s.id::text = auth.jwt() ->> 'session_id')
  END
$$;
REVOKE EXECUTE ON FUNCTION public.session_is_live() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.session_is_live() TO service_role;

CREATE OR REPLACE FUNCTION public.user_lab_id(_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lab_id FROM public.profiles
  WHERE id = _user_id AND disabled_at IS NULL
    AND (_user_id IS DISTINCT FROM auth.uid() OR public.session_is_live())
$$;

CREATE OR REPLACE FUNCTION public.has_lab_role(_user_id uuid, _lab_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE r.user_id = _user_id
      AND r.lab_id = _lab_id
      AND r.role = _role
      AND p.disabled_at IS NULL
      AND (_user_id IS DISTINCT FROM auth.uid() OR public.session_is_live())
  )
$$;

CREATE OR REPLACE FUNCTION public.is_portal_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.portal_admins
    WHERE user_id = _user_id
      AND (_user_id IS DISTINCT FROM auth.uid() OR public.session_is_live())
  )
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
      AND (_user_id IS DISTINCT FROM auth.uid() OR public.session_is_live())
  )
$$;