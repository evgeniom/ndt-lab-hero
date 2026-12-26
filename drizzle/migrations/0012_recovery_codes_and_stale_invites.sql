-- Personal recovery code: proof that the person completing a password reset owns the account.
CREATE TABLE public.account_recovery (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.account_recovery FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.account_recovery TO service_role;
ALTER TABLE public.account_recovery ENABLE ROW LEVEL SECURITY;
-- No policies: only the service role (server code) reads or writes recovery codes.

-- An invitation is valid only while its issuer is still an active head of that lab.
CREATE OR REPLACE FUNCTION public.claim_account_link(_token_hash text, _kind text)
RETURNS SETOF public.account_links
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE public.account_links l
  SET used_at = now()
  WHERE l.token_hash = _token_hash
    AND l.kind = _kind
    AND l.used_at IS NULL
    AND l.revoked_at IS NULL
    AND l.expires_at > now()
    AND (l.kind <> 'invite' OR public.has_lab_role(l.created_by, l.lab_id, 'head'::public.app_role))
  RETURNING l.*
$$;
REVOKE EXECUTE ON FUNCTION public.claim_account_link(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_account_link(text, text) TO service_role;

-- Disabling a member also revokes the invitations that member issued.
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
    WHERE used_at IS NULL AND revoked_at IS NULL
      AND ((kind = 'reset' AND user_id = _user_id) OR (kind = 'invite' AND created_by = _user_id));
  ELSE
    UPDATE public.profiles SET disabled_at = NULL, disabled_by = NULL WHERE id = _user_id;
  END IF;
END
$$;
REVOKE EXECUTE ON FUNCTION public.set_member_disabled(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_disabled(uuid, boolean) TO authenticated, service_role;