CREATE TABLE public.lab_settings (
  lab_id uuid PRIMARY KEY REFERENCES public.labs(id),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, INSERT, UPDATE ON public.lab_settings TO authenticated;
GRANT ALL ON public.lab_settings TO service_role;
ALTER TABLE public.lab_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.profiles ALTER COLUMN lab_id DROP DEFAULT;

ALTER TABLE public.user_roles ADD COLUMN lab_id uuid;
UPDATE public.user_roles r
SET lab_id = p.lab_id
FROM public.profiles p
WHERE p.id = r.user_id;
ALTER TABLE public.user_roles ALTER COLUMN lab_id SET NOT NULL;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_id_lab_id_key UNIQUE (id, lab_id);
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_user_lab_fkey
  FOREIGN KEY (user_id, lab_id)
  REFERENCES public.profiles(id, lab_id)
  ON UPDATE CASCADE;
CREATE INDEX user_roles_lab_id_idx ON public.user_roles (lab_id);
CREATE INDEX user_roles_user_id_lab_id_idx ON public.user_roles (user_id, lab_id);

INSERT INTO public.lab_settings (lab_id, data)
SELECT l.id,
  CASE
    WHEN l.id = '00000000-0000-0000-0000-000000000017'::uuid
      THEN COALESCE((SELECT s.data FROM public.app_settings s WHERE s.id = 1), '{}'::jsonb)
    ELSE '{}'::jsonb
  END
FROM public.labs l
ON CONFLICT (lab_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.has_lab_role(_user_id uuid, _lab_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND lab_id = _lab_id
      AND role = _role
  )
$$;

CREATE OR REPLACE FUNCTION public.can_write_lab_data(_user_id uuid, _lab_id uuid, _kind text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _lab_id = public.user_lab_id(_user_id)
    AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND login = 'demo')
    AND (
      public.has_lab_role(_user_id, _lab_id, 'head'::public.app_role)
      OR public.has_lab_role(_user_id, _lab_id, 'specialist'::public.app_role)
      OR (_kind = 'quality' AND public.has_lab_role(_user_id, _lab_id, 'auditor'::public.app_role))
    )
$$;

CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF new.lab_id IS DISTINCT FROM old.lab_id THEN
      RAISE EXCEPTION 'Смена лаборатории доступна только администратору портала' USING ERRCODE = '42501';
    END IF;
    new.login := old.login;
    new.name := old.name;
    new.position := old.position;
    new.initials := old.initials;
  END IF;
  RETURN new;
END
$$;

CREATE OR REPLACE FUNCTION public.transfer_user_lab(_user_id uuid, _lab_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_portal_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Только администратор портала может менять лабораторию пользователя' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.labs WHERE id = _lab_id) THEN
    RAISE EXCEPTION 'Лаборатория не найдена' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.profiles SET lab_id = _lab_id WHERE id = _user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Профиль не найден' USING ERRCODE = 'P0002';
  END IF;
END
$$;

DROP POLICY "Users view own profile" ON public.profiles;
DROP POLICY "Users update own presence" ON public.profiles;
CREATE POLICY "Users view own lab profiles" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    auth.uid() = id
    OR (
      lab_id = public.user_lab_id((select auth.uid()))
      AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
    )
  );
CREATE POLICY "Users update own presence" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND lab_id IS NOT DISTINCT FROM public.user_lab_id((select auth.uid()))
  );

DROP POLICY "Users view own role" ON public.user_roles;
DROP POLICY "Head inserts roles" ON public.user_roles;
DROP POLICY "Head updates roles" ON public.user_roles;
DROP POLICY "Head deletes roles" ON public.user_roles;
CREATE POLICY "Users view own lab roles" ON public.user_roles
  FOR SELECT TO authenticated
  USING (
    user_id = (select auth.uid())
    OR (
      lab_id = public.user_lab_id((select auth.uid()))
      AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
    )
  );
CREATE POLICY "Head inserts own lab roles" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (
    lab_id = public.user_lab_id((select auth.uid()))
    AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
    AND public.user_lab_id(user_id) = lab_id
  );
CREATE POLICY "Head updates own lab roles" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (
    lab_id = public.user_lab_id((select auth.uid()))
    AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
    AND public.user_lab_id(user_id) = lab_id
  )
  WITH CHECK (
    lab_id = public.user_lab_id((select auth.uid()))
    AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
    AND public.user_lab_id(user_id) = lab_id
  );
CREATE POLICY "Head deletes own lab roles" ON public.user_roles
  FOR DELETE TO authenticated
  USING (
    lab_id = public.user_lab_id((select auth.uid()))
    AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
    AND public.user_lab_id(user_id) = lab_id
  );

CREATE POLICY "Lab members read settings" ON public.lab_settings
  FOR SELECT TO authenticated
  USING (lab_id = public.user_lab_id((select auth.uid())));
CREATE POLICY "Lab head inserts settings" ON public.lab_settings
  FOR INSERT TO authenticated
  WITH CHECK (
    lab_id = public.user_lab_id((select auth.uid()))
    AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
  );
CREATE POLICY "Lab head updates settings" ON public.lab_settings
  FOR UPDATE TO authenticated
  USING (
    lab_id = public.user_lab_id((select auth.uid()))
    AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
  )
  WITH CHECK (
    lab_id = public.user_lab_id((select auth.uid()))
    AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
  );

DROP POLICY "Head inserts settings" ON public.app_settings;
DROP POLICY "Head reads settings" ON public.app_settings;
DROP POLICY "Head updates settings" ON public.app_settings;
DROP POLICY "Lab staff read settings" ON public.app_settings;
COMMENT ON TABLE public.app_settings IS 'DEPRECATED: per-lab settings are stored in lab_settings; no authenticated or anonymous access';

REVOKE ALL PRIVILEGES ON TABLE
  public.app_settings,
  public.lab_data,
  public.lab_requests,
  public.labs,
  public.news_posts,
  public.portal_admins,
  public.profiles,
  public.user_roles,
  public.lab_settings
FROM anon, authenticated;

GRANT SELECT ON public.labs TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lab_data TO authenticated;
GRANT SELECT, UPDATE ON public.lab_requests TO authenticated;
GRANT SELECT ON public.news_posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.news_posts TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (last_sign_in_at, last_seen_at) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_roles TO authenticated;
GRANT UPDATE (role) ON public.user_roles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.lab_settings TO authenticated;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_lab_role(uuid, uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.user_lab_id(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_portal_admin(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.can_write_lab_data(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.transfer_user_lab(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_lab_role(uuid, uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.user_lab_id(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_portal_admin(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_write_lab_data(uuid, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_user_lab(uuid, uuid) TO authenticated, service_role;
