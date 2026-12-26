REVOKE ALL PRIVILEGES ON TABLE public.account_links FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, kind, lab_id, email, name, position, role, user_id, created_by, created_at, expires_at, used_at, revoked_at)
  ON public.account_links TO authenticated;
GRANT ALL ON public.account_links TO service_role;