ALTER TABLE public.profiles ADD COLUMN disabled_at timestamptz, ADD COLUMN disabled_by uuid;

CREATE OR REPLACE FUNCTION public.user_lab_id(_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lab_id FROM public.profiles WHERE id = _user_id AND disabled_at IS NULL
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
    IF new.disabled_at IS DISTINCT FROM old.disabled_at OR new.disabled_by IS DISTINCT FROM old.disabled_by THEN
      RAISE EXCEPTION 'Отключение учётной записи доступно только руководителю лаборатории' USING ERRCODE = '42501';
    END IF;
    new.login := old.login;
    new.name := old.name;
    new.position := old.position;
    new.initials := old.initials;
  END IF;
  RETURN new;
END
$$;

CREATE TABLE public.account_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('invite', 'reset')),
  lab_id uuid NOT NULL REFERENCES public.labs(id),
  token_hash text NOT NULL UNIQUE,
  email text NOT NULL DEFAULT '',
  name text NOT NULL DEFAULT '',
  position text NOT NULL DEFAULT '',
  role public.app_role,
  user_id uuid,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX account_links_lab_created_idx ON public.account_links (lab_id, created_at DESC);
CREATE INDEX account_links_user_id_idx ON public.account_links (user_id);
GRANT SELECT (id, kind, lab_id, email, name, position, role, user_id, created_by, created_at, expires_at, used_at, revoked_at)
  ON public.account_links TO authenticated;
GRANT ALL ON public.account_links TO service_role;
ALTER TABLE public.account_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Lab head reads own lab links" ON public.account_links
  FOR SELECT TO authenticated
  USING (
    lab_id = public.user_lab_id((select auth.uid()))
    AND public.has_lab_role((select auth.uid()), lab_id, 'head'::public.app_role)
  );

CREATE OR REPLACE FUNCTION public.create_account_link(
  _kind text,
  _token_hash text,
  _email text DEFAULT '',
  _name text DEFAULT '',
  _position text DEFAULT '',
  _role public.app_role DEFAULT NULL,
  _user_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_lab uuid;
  v_is_head boolean;
  t_lab uuid;
  t_disabled timestamptz;
  t_login text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Требуется вход' USING ERRCODE = '42501';
  END IF;
  IF _token_hash IS NULL OR _token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Некорректная ссылка' USING ERRCODE = '22023';
  END IF;
  v_lab := public.user_lab_id(v_uid);
  v_is_head := v_lab IS NOT NULL AND public.has_lab_role(v_uid, v_lab, 'head'::public.app_role);

  IF _kind = 'invite' THEN
    IF NOT v_is_head THEN
      RAISE EXCEPTION 'Приглашать сотрудников может только руководитель своей лаборатории' USING ERRCODE = '42501';
    END IF;
    IF _role IS NULL
       OR char_length(btrim(coalesce(_name, ''))) NOT BETWEEN 2 AND 80
       OR char_length(coalesce(_position, '')) > 120
       OR char_length(coalesce(_email, '')) > 254
       OR coalesce(_email, '') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
      RAISE EXCEPTION 'Укажите ФИО, email и роль сотрудника' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.account_links (kind, lab_id, token_hash, email, name, position, role, created_by, expires_at)
    VALUES ('invite', v_lab, _token_hash, lower(btrim(_email)), btrim(_name), btrim(coalesce(_position, '')), _role, v_uid, now() + interval '7 days')
    RETURNING id INTO v_id;
  ELSIF _kind = 'reset' THEN
    SELECT lab_id, disabled_at, login INTO t_lab, t_disabled, t_login FROM public.profiles WHERE id = _user_id;
    IF NOT FOUND OR t_lab IS NULL
       OR NOT (public.is_portal_admin(v_uid) OR (v_is_head AND t_lab = v_lab)) THEN
      RAISE EXCEPTION 'Сотрудник другой лаборатории' USING ERRCODE = '42501';
    END IF;
    IF public.is_portal_admin(_user_id) AND _user_id <> v_uid AND NOT public.is_portal_admin(v_uid) THEN
      RAISE EXCEPTION 'Пароль администратора портала может сбросить только он сам' USING ERRCODE = '42501';
    END IF;
    IF t_disabled IS NOT NULL THEN
      RAISE EXCEPTION 'Учётная запись отключена' USING ERRCODE = '42501';
    END IF;
    IF t_login = 'demo' THEN
      RAISE EXCEPTION 'Пароль демо-пользователя не меняется' USING ERRCODE = '42501';
    END IF;
    UPDATE public.account_links SET revoked_at = now()
    WHERE kind = 'reset' AND user_id = _user_id AND used_at IS NULL AND revoked_at IS NULL;
    INSERT INTO public.account_links (kind, lab_id, token_hash, user_id, created_by, expires_at)
    VALUES ('reset', t_lab, _token_hash, _user_id, v_uid, now() + interval '24 hours')
    RETURNING id INTO v_id;
  ELSE
    RAISE EXCEPTION 'Неизвестный вид ссылки' USING ERRCODE = '22023';
  END IF;
  RETURN v_id;
END
$$;

CREATE OR REPLACE FUNCTION public.claim_account_link(_token_hash text, _kind text)
RETURNS SETOF public.account_links
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE public.account_links
  SET used_at = now()
  WHERE token_hash = _token_hash
    AND kind = _kind
    AND used_at IS NULL
    AND revoked_at IS NULL
    AND expires_at > now()
  RETURNING *
$$;

CREATE OR REPLACE FUNCTION public.revoke_account_link(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_lab uuid := public.user_lab_id(auth.uid());
BEGIN
  IF v_lab IS NULL OR NOT public.has_lab_role(v_uid, v_lab, 'head'::public.app_role) THEN
    RAISE EXCEPTION 'Отзывать ссылки может только руководитель своей лаборатории' USING ERRCODE = '42501';
  END IF;
  UPDATE public.account_links SET revoked_at = now()
  WHERE id = _id AND lab_id = v_lab AND used_at IS NULL AND revoked_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ссылка не найдена' USING ERRCODE = '42501';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.set_member_disabled(_user_id uuid, _disabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_lab uuid := public.user_lab_id(auth.uid());
  t_lab uuid;
  t_login text;
BEGIN
  IF v_lab IS NULL OR NOT public.has_lab_role(v_uid, v_lab, 'head'::public.app_role) THEN
    RAISE EXCEPTION 'Отключать сотрудников может только руководитель своей лаборатории' USING ERRCODE = '42501';
  END IF;
  SELECT lab_id, login INTO t_lab, t_login FROM public.profiles WHERE id = _user_id FOR UPDATE;
  IF NOT FOUND OR t_lab IS DISTINCT FROM v_lab THEN
    RAISE EXCEPTION 'Сотрудник другой лаборатории' USING ERRCODE = '42501';
  END IF;
  IF _disabled THEN
    IF _user_id = v_uid THEN
      RAISE EXCEPTION 'Нельзя отключить собственную учётную запись' USING ERRCODE = '42501';
    END IF;
    IF public.is_portal_admin(_user_id) THEN
      RAISE EXCEPTION 'Нельзя отключить администратора портала' USING ERRCODE = '42501';
    END IF;
    IF t_login = 'demo' THEN
      RAISE EXCEPTION 'Нельзя отключить демо-пользователя' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND lab_id = v_lab AND role = 'head'::public.app_role)
       AND NOT EXISTS (
         SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
         WHERE r.lab_id = v_lab AND r.role = 'head'::public.app_role AND r.user_id <> _user_id AND p.disabled_at IS NULL
       ) THEN
      RAISE EXCEPTION 'Нельзя отключить последнего руководителя лаборатории' USING ERRCODE = '42501';
    END IF;
    UPDATE public.profiles SET disabled_at = now(), disabled_by = v_uid, last_seen_at = NULL
    WHERE id = _user_id AND disabled_at IS NULL;
    UPDATE public.account_links SET revoked_at = now()
    WHERE kind = 'reset' AND user_id = _user_id AND used_at IS NULL AND revoked_at IS NULL;
  ELSE
    UPDATE public.profiles SET disabled_at = NULL, disabled_by = NULL WHERE id = _user_id;
  END IF;
END
$$;

REVOKE EXECUTE ON FUNCTION public.create_account_link(text, text, text, text, text, public.app_role, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.revoke_account_link(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.set_member_disabled(uuid, boolean) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_account_link(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_account_link(text, text, text, text, text, public.app_role, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.revoke_account_link(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_member_disabled(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_account_link(text, text) TO service_role;