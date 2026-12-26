-- New audit actions: archive import and personal-data erasure.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO c FROM pg_constraint
  WHERE conrelid = 'public.audit_log'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%hard_delete%';
  IF c IS NOT NULL THEN EXECUTE format('ALTER TABLE public.audit_log DROP CONSTRAINT %I', c); END IF;
END $$;
ALTER TABLE public.audit_log ADD CONSTRAINT audit_log_action_check
  CHECK (action IN ('create', 'update', 'approve', 'supersede', 'delete', 'restore', 'hard_delete', 'export', 'import_archive', 'erase'));

-- Maintenance mode of the archive, deletion and erasure functions: row triggers stand aside so the stored
-- authors, dates and approvals are kept. Only the owner-run functions below can be in this mode.
CREATE FUNCTION public.restore_in_progress() RETURNS boolean
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce(current_setting('lab_master.restoring', true), '') = 'on'
     AND current_user NOT IN ('authenticated', 'anon', 'service_role')
$$;

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['equipment', 'calibrations', 'personnel', 'certificates', 'tests', 'protocols', 'reminders'] LOOP
    EXECUTE format('DROP TRIGGER a_stamp ON public.%I', t);
    EXECUTE format('CREATE TRIGGER a_stamp BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW WHEN (NOT public.restore_in_progress()) EXECUTE FUNCTION public.mvp_stamp_row()', t);
    EXECUTE format('DROP TRIGGER z_audit ON public.%I', t);
    EXECUTE format('CREATE TRIGGER z_audit AFTER INSERT OR DELETE OR UPDATE ON public.%I FOR EACH ROW WHEN (NOT public.restore_in_progress()) EXECUTE FUNCTION public.mvp_audit_row()', t);
  END LOOP;
END $$;
DROP TRIGGER b_guard ON public.tests;
CREATE TRIGGER b_guard BEFORE INSERT OR UPDATE ON public.tests FOR EACH ROW WHEN (NOT public.restore_in_progress()) EXECUTE FUNCTION public.tests_guard();
DROP TRIGGER b_guard ON public.protocols;
CREATE TRIGGER b_guard BEFORE INSERT OR DELETE OR UPDATE ON public.protocols FOR EACH ROW WHEN (NOT public.restore_in_progress()) EXECUTE FUNCTION public.protocols_guard();
DROP TRIGGER y_supersede ON public.protocols;
CREATE TRIGGER y_supersede AFTER INSERT OR UPDATE ON public.protocols FOR EACH ROW WHEN (NOT public.restore_in_progress()) EXECUTE FUNCTION public.protocols_supersede_previous();

-- Who deleted what and when, without the deleted data.
CREATE TABLE public.data_deletion_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('lab', 'person')),
  lab_id uuid NOT NULL,
  entity_id uuid,
  requested_by uuid,
  requested_as text NOT NULL CHECK (requested_as IN ('head', 'portal_admin', 'service')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  pending_account_ids uuid[] NOT NULL DEFAULT '{}'
);
REVOKE ALL ON public.data_deletion_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.data_deletion_log TO authenticated;
GRANT ALL ON public.data_deletion_log TO service_role;
CREATE INDEX data_deletion_log_lab_idx ON public.data_deletion_log (lab_id, requested_at DESC);
ALTER TABLE public.data_deletion_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Portal admin and lab head read the deletion log" ON public.data_deletion_log FOR SELECT TO authenticated
  USING ((SELECT public.is_portal_admin((SELECT auth.uid())))
    OR (lab_id = (SELECT public.user_lab_id((SELECT auth.uid()))) AND public.has_lab_role((SELECT auth.uid()), lab_id, 'head'::public.app_role)));

-- Pilot waiting list from the landing page.
CREATE TABLE public.waitlist_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('pilot', 'demo')),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  email text NOT NULL CHECK (char_length(email) <= 200),
  email_key text NOT NULL UNIQUE,
  organisation text NOT NULL CHECK (char_length(btrim(organisation)) BETWEEN 2 AND 160),
  country text NOT NULL DEFAULT '' CHECK (char_length(country) <= 80),
  team_size text NOT NULL DEFAULT '' CHECK (team_size IN ('', '1-5', '6-10', '11-25', '26+')),
  message text NOT NULL DEFAULT '' CHECK (char_length(message) <= 1000),
  consent_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed'))
);
REVOKE ALL ON public.waitlist_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.waitlist_requests TO authenticated;
GRANT UPDATE (status) ON public.waitlist_requests TO authenticated;
GRANT ALL ON public.waitlist_requests TO service_role;
CREATE INDEX waitlist_requests_created_idx ON public.waitlist_requests (created_at DESC);
ALTER TABLE public.waitlist_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Portal admin reads the waiting list" ON public.waitlist_requests FOR SELECT TO authenticated
  USING ((SELECT public.is_portal_admin((SELECT auth.uid()))));
CREATE POLICY "Portal admin updates the waiting list" ON public.waitlist_requests FOR UPDATE TO authenticated
  USING ((SELECT public.is_portal_admin((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_portal_admin((SELECT auth.uid()))));
CREATE POLICY "Portal admin deletes from the waiting list" ON public.waitlist_requests FOR DELETE TO authenticated
  USING ((SELECT public.is_portal_admin((SELECT auth.uid()))));

CREATE FUNCTION public.submit_waitlist_request(_kind text, _name text, _email text, _organisation text, _country text, _team_size text, _message text, _consent boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_email text := lower(btrim(coalesce(_email, '')));
BEGIN
  IF NOT coalesce(_consent, false) THEN
    RAISE EXCEPTION 'Consent is required' USING ERRCODE = '22023';
  END IF;
  IF char_length(v_email) > 200 OR v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]{2,}$' THEN
    RAISE EXCEPTION 'Enter a valid email address' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.waitlist_requests WHERE created_at > now() - interval '1 hour') >= 40 THEN
    RAISE EXCEPTION 'Too many requests, try again later' USING ERRCODE = '53400';
  END IF;
  INSERT INTO public.waitlist_requests (kind, name, email, email_key, organisation, country, team_size, message)
  VALUES (coalesce(_kind, 'pilot'), btrim(coalesce(_name, '')), btrim(coalesce(_email, '')), v_email, btrim(coalesce(_organisation, '')),
          btrim(coalesce(_country, '')), coalesce(_team_size, ''), btrim(coalesce(_message, '')))
  ON CONFLICT (email_key) DO NOTHING;
  RETURN 'ok';
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_waitlist_request(text, text, text, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_waitlist_request(text, text, text, text, text, text, text, boolean) TO anon, authenticated, service_role;

-- Errors raised in visitors' browsers, kept for 30 days.
CREATE TABLE public.client_errors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid,
  lab_id uuid,
  source text NOT NULL CHECK (source IN ('window', 'promise', 'boundary')),
  message text NOT NULL,
  stack text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '',
  user_agent text NOT NULL DEFAULT ''
);
REVOKE ALL ON public.client_errors FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.client_errors TO authenticated;
GRANT ALL ON public.client_errors TO service_role;
CREATE INDEX client_errors_created_idx ON public.client_errors (created_at DESC);
ALTER TABLE public.client_errors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Portal admin reads client errors" ON public.client_errors FOR SELECT TO authenticated
  USING ((SELECT public.is_portal_admin((SELECT auth.uid()))));
CREATE POLICY "Portal admin clears client errors" ON public.client_errors FOR DELETE TO authenticated
  USING ((SELECT public.is_portal_admin((SELECT auth.uid()))));

CREATE FUNCTION public.log_client_error(_source text, _message text, _stack text, _url text, _user_agent text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF btrim(coalesce(_message, '')) = '' OR coalesce(_source, '') NOT IN ('window', 'promise', 'boundary') THEN RETURN; END IF;
  DELETE FROM public.client_errors WHERE created_at < now() - interval '30 days';
  IF (SELECT count(*) FROM public.client_errors WHERE created_at > now() - interval '1 hour') >= 200 THEN RETURN; END IF;
  INSERT INTO public.client_errors (user_id, lab_id, source, message, stack, url, user_agent)
  VALUES (v_uid, CASE WHEN v_uid IS NULL THEN NULL ELSE public.user_lab_id(v_uid) END, _source, left(btrim(_message), 500),
          left(coalesce(_stack, ''), 4000), left(coalesce(_url, ''), 300), left(coalesce(_user_agent, ''), 300));
END $$;
REVOKE EXECUTE ON FUNCTION public.log_client_error(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_client_error(text, text, text, text, text) TO anon, authenticated, service_role;

CREATE FUNCTION public.health_ping() RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public AS $$ SELECT now() $$;
REVOKE EXECUTE ON FUNCTION public.health_ping() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.health_ping() TO anon, authenticated, service_role;

-- Everything a laboratory holds, as one document. Head of that laboratory or the portal administrator.
CREATE FUNCTION public.export_lab_archive(_lab_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_lab uuid; v_tables jsonb := '{}'::jsonb; v_counts jsonb := '{}'::jsonb; v_rows jsonb; t text;
BEGIN
  v_lab := coalesce(_lab_id, public.user_lab_id(v_uid));
  IF v_lab IS NULL OR NOT (v_uid IS NULL OR coalesce(public.is_portal_admin(v_uid), false)
      OR coalesce(public.user_lab_id(v_uid) = v_lab AND public.has_lab_role(v_uid, v_lab, 'head'::public.app_role), false)) THEN
    RAISE EXCEPTION 'Only the head of the laboratory exports its data' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.labs WHERE id = v_lab) THEN
    RAISE EXCEPTION 'Laboratory not found' USING ERRCODE = '42501';
  END IF;
  FOREACH t IN ARRAY ARRAY['equipment', 'calibrations', 'personnel', 'certificates', 'tests', 'protocols', 'reminders', 'audit_log'] LOOP
    EXECUTE format('SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at, x.id), ''[]''::jsonb) FROM public.%I x WHERE x.lab_id = $1', t)
      INTO v_rows USING v_lab;
    v_tables := v_tables || jsonb_build_object(t, v_rows);
    v_counts := v_counts || jsonb_build_object(t, jsonb_array_length(v_rows));
  END LOOP;
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.kind), '[]'::jsonb) INTO v_rows FROM public.lab_data x WHERE x.lab_id = v_lab;
  v_tables := v_tables || jsonb_build_object('lab_data', v_rows);
  v_counts := v_counts || jsonb_build_object('lab_data', jsonb_array_length(v_rows));
  SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO v_rows FROM public.lab_settings x WHERE x.lab_id = v_lab;
  v_tables := v_tables || jsonb_build_object('lab_settings', v_rows);
  v_counts := v_counts || jsonb_build_object('lab_settings', jsonb_array_length(v_rows));
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'login', p.login, 'name', p.name, 'position', p.position, 'role', r.role,
           'disabled_at', p.disabled_at, 'created_at', p.created_at) ORDER BY p.created_at, p.id), '[]'::jsonb) INTO v_rows
  FROM public.profiles p LEFT JOIN public.user_roles r ON r.user_id = p.id AND r.lab_id = p.lab_id WHERE p.lab_id = v_lab;
  v_tables := v_tables || jsonb_build_object('staff', v_rows);
  v_counts := v_counts || jsonb_build_object('staff', jsonb_array_length(v_rows));
  INSERT INTO public.audit_log (lab_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (v_lab, v_uid, 'export', 'lab_archive', v_lab, v_counts);
  RETURN jsonb_build_object('format', 'lab-master-archive', 'format_version', 1, 'exported_at', now(), 'exported_by', v_uid,
    'lab', (SELECT to_jsonb(l) FROM public.labs l WHERE l.id = v_lab), 'tables', v_tables);
END $$;

-- Loads an archive into an empty laboratory, keeping the links between records. Portal administrator only.
CREATE FUNCTION public.restore_lab_archive(_archive jsonb, _lab_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_t jsonb := _archive -> 'tables'; v_src text := _archive #>> '{lab,id}';
  t text; v_hit boolean; v_remap boolean := false; m jsonb; v_counts jsonb := '{}'::jsonb; n bigint;
  e CONSTANT jsonb := '[]'::jsonb;
BEGIN
  IF v_uid IS NOT NULL AND NOT coalesce(public.is_portal_admin(v_uid), false) THEN
    RAISE EXCEPTION 'Only the portal administrator restores a laboratory from an archive' USING ERRCODE = '42501';
  END IF;
  IF coalesce(_archive ->> 'format', '') <> 'lab-master-archive' OR coalesce(_archive ->> 'format_version', '') <> '1'
     OR jsonb_typeof(v_t) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Unsupported archive format' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.labs WHERE id = _lab_id AND NOT is_demo) THEN
    RAISE EXCEPTION 'The target laboratory was not found' USING ERRCODE = '22023';
  END IF;
  FOREACH t IN ARRAY ARRAY['equipment', 'calibrations', 'personnel', 'certificates', 'tests', 'protocols', 'reminders'] LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE lab_id = $1)', t) INTO v_hit USING _lab_id;
    IF v_hit THEN
      RAISE EXCEPTION 'The target laboratory already has records; restore only into an empty laboratory' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['equipment', 'calibrations', 'personnel', 'certificates', 'tests', 'protocols', 'reminders', 'audit_log'] LOOP
    IF jsonb_typeof(coalesce(v_t -> t, e)) <> 'array' THEN
      RAISE EXCEPTION 'Unsupported archive format' USING ERRCODE = '22023';
    END IF;
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM public.%I x JOIN jsonb_array_elements($1) r ON x.id = (r ->> ''id'')::uuid)', t)
      INTO v_hit USING coalesce(v_t -> t, e);
    v_remap := v_remap OR v_hit;
  END LOOP;
  -- The same ids when they are free (a true restore), new ones when the source still exists (a copy).
  SELECT coalesce(jsonb_object_agg(x.old, CASE WHEN v_remap THEN gen_random_uuid()::text ELSE x.old END), '{}'::jsonb) INTO m
  FROM (SELECT DISTINCT r ->> 'id' AS old FROM jsonb_array_elements(coalesce(v_t -> 'equipment', e) || coalesce(v_t -> 'calibrations', e)
          || coalesce(v_t -> 'personnel', e) || coalesce(v_t -> 'certificates', e) || coalesce(v_t -> 'tests', e) || coalesce(v_t -> 'protocols', e)
          || coalesce(v_t -> 'reminders', e) || coalesce(v_t -> 'audit_log', e)) r WHERE r ->> 'id' IS NOT NULL) x;
  IF v_src IS NOT NULL THEN m := m || jsonb_build_object(v_src, _lab_id::text); END IF;

  PERFORM set_config('lab_master.restoring', 'on', true);
  INSERT INTO public.personnel SELECT x.* FROM jsonb_array_elements(coalesce(v_t -> 'personnel', e)) r,
    LATERAL jsonb_populate_record(NULL::public.personnel, r || jsonb_build_object('id', m ->> (r ->> 'id'), 'lab_id', _lab_id,
      'user_id', (SELECT p.id FROM public.profiles p WHERE p.id = nullif(r ->> 'user_id', '')::uuid AND p.lab_id = _lab_id))) x;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('personnel', n);
  INSERT INTO public.equipment SELECT x.* FROM jsonb_array_elements(coalesce(v_t -> 'equipment', e)) r,
    LATERAL jsonb_populate_record(NULL::public.equipment, r || jsonb_build_object('id', m ->> (r ->> 'id'), 'lab_id', _lab_id,
      'responsible_personnel_id', m ->> (r ->> 'responsible_personnel_id'))) x;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('equipment', n);
  INSERT INTO public.calibrations SELECT x.* FROM jsonb_array_elements(coalesce(v_t -> 'calibrations', e)) r,
    LATERAL jsonb_populate_record(NULL::public.calibrations, r || jsonb_build_object('id', m ->> (r ->> 'id'), 'lab_id', _lab_id,
      'equipment_id', m ->> (r ->> 'equipment_id'))) x;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('calibrations', n);
  INSERT INTO public.certificates SELECT x.* FROM jsonb_array_elements(coalesce(v_t -> 'certificates', e)) r,
    LATERAL jsonb_populate_record(NULL::public.certificates, r || jsonb_build_object('id', m ->> (r ->> 'id'), 'lab_id', _lab_id,
      'personnel_id', m ->> (r ->> 'personnel_id'))) x;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('certificates', n);
  INSERT INTO public.tests SELECT x.* FROM jsonb_array_elements(coalesce(v_t -> 'tests', e)) r,
    LATERAL jsonb_populate_record(NULL::public.tests, r || jsonb_build_object('id', m ->> (r ->> 'id'), 'lab_id', _lab_id,
      'personnel_id', m ->> (r ->> 'personnel_id'), 'equipment_id', m ->> (r ->> 'equipment_id'))) x;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('tests', n);
  INSERT INTO public.protocols SELECT x.* FROM jsonb_array_elements(coalesce(v_t -> 'protocols', e)) r,
    LATERAL jsonb_populate_record(NULL::public.protocols, r || jsonb_build_object('id', m ->> (r ->> 'id'), 'lab_id', _lab_id,
      'test_id', m ->> (r ->> 'test_id'), 'previous_version_id', m ->> (r ->> 'previous_version_id'))) x;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('protocols', n);
  INSERT INTO public.reminders SELECT x.* FROM jsonb_array_elements(coalesce(v_t -> 'reminders', e)) r,
    LATERAL jsonb_populate_record(NULL::public.reminders, r || jsonb_build_object('id', m ->> (r ->> 'id'), 'lab_id', _lab_id,
      'calibration_id', m ->> (r ->> 'calibration_id'), 'certificate_id', m ->> (r ->> 'certificate_id'))) x;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('reminders', n);
  INSERT INTO public.audit_log SELECT x.* FROM jsonb_array_elements(coalesce(v_t -> 'audit_log', e)) r,
    LATERAL jsonb_populate_record(NULL::public.audit_log, r || jsonb_build_object('id', m ->> (r ->> 'id'), 'lab_id', _lab_id,
      'entity_id', coalesce(m ->> (r ->> 'entity_id'), r ->> 'entity_id'))) x;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('audit_log', n);
  PERFORM set_config('lab_master.restoring', 'off', true);

  INSERT INTO public.lab_data (lab_id, kind, items, updated_at, updated_by)
  SELECT _lab_id, r ->> 'kind', coalesce(r -> 'items', '[]'::jsonb), coalesce((r ->> 'updated_at')::timestamptz, now()), nullif(r ->> 'updated_by', '')::uuid
  FROM jsonb_array_elements(coalesce(v_t -> 'lab_data', e)) r
  ON CONFLICT (lab_id, kind) DO UPDATE SET items = EXCLUDED.items, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('lab_data', n);
  INSERT INTO public.lab_settings (lab_id, data, updated_at)
  SELECT _lab_id, coalesce(r -> 'data', '{}'::jsonb), now() FROM jsonb_array_elements(coalesce(v_t -> 'lab_settings', e)) r LIMIT 1
  ON CONFLICT (lab_id) DO UPDATE SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at;
  GET DIAGNOSTICS n = ROW_COUNT; v_counts := v_counts || jsonb_build_object('lab_settings', n);

  INSERT INTO public.audit_log (lab_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (_lab_id, v_uid, 'import_archive', 'lab_archive', _lab_id,
    v_counts || jsonb_build_object('source_lab_id', v_src, 'exported_at', _archive ->> 'exported_at', 'new_ids', v_remap));
  RETURN v_counts || jsonb_build_object('new_ids', v_remap);
END $$;

-- Removes a laboratory with all its records and accounts. The exact laboratory name is the confirmation.
CREATE FUNCTION public.delete_lab(_lab_id uuid, _confirm text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_lab public.labs; v_as text; v_counts jsonb := '{}'::jsonb; v_users uuid[]; v_log uuid; t text; n bigint;
BEGIN
  SELECT * INTO v_lab FROM public.labs WHERE id = _lab_id FOR UPDATE;
  v_as := CASE WHEN v_uid IS NULL THEN 'service'
    WHEN coalesce(public.is_portal_admin(v_uid), false) THEN 'portal_admin'
    WHEN coalesce(public.user_lab_id(v_uid) = _lab_id AND public.has_lab_role(v_uid, _lab_id, 'head'::public.app_role), false) THEN 'head' END;
  IF v_lab.id IS NULL OR v_as IS NULL THEN
    RAISE EXCEPTION 'Only the head of the laboratory or the portal administrator deletes a laboratory' USING ERRCODE = '42501';
  END IF;
  IF v_lab.is_demo THEN
    RAISE EXCEPTION 'The demo laboratory is reset, not deleted' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.portal_admins a JOIN public.profiles p ON p.id = a.user_id WHERE p.lab_id = _lab_id) THEN
    RAISE EXCEPTION 'The laboratory of a portal administrator cannot be deleted' USING ERRCODE = '42501';
  END IF;
  IF btrim(coalesce(_confirm, '')) <> btrim(v_lab.lab_name) THEN
    RAISE EXCEPTION 'Type the exact laboratory name to confirm the deletion' USING ERRCODE = '22023';
  END IF;
  FOREACH t IN ARRAY ARRAY['equipment', 'calibrations', 'personnel', 'certificates', 'tests', 'protocols', 'reminders', 'audit_log', 'lab_data'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE lab_id = $1', t) INTO n USING _lab_id;
    v_counts := v_counts || jsonb_build_object(t, n);
  END LOOP;
  v_users := ARRAY(SELECT id FROM public.profiles WHERE lab_id = _lab_id);
  v_counts := v_counts || jsonb_build_object('accounts', coalesce(array_length(v_users, 1), 0));
  INSERT INTO public.data_deletion_log (kind, lab_id, requested_by, requested_as, completed_at, counts, pending_account_ids)
  VALUES ('lab', _lab_id, v_uid, v_as, now(), v_counts, v_users) RETURNING id INTO v_log;

  PERFORM set_config('lab_master.restoring', 'on', true);
  DELETE FROM public.reminders WHERE lab_id = _lab_id;
  DELETE FROM public.protocols WHERE lab_id = _lab_id;
  DELETE FROM public.tests WHERE lab_id = _lab_id;
  DELETE FROM public.calibrations WHERE lab_id = _lab_id;
  DELETE FROM public.certificates WHERE lab_id = _lab_id;
  DELETE FROM public.equipment WHERE lab_id = _lab_id;
  DELETE FROM public.personnel WHERE lab_id = _lab_id;
  PERFORM set_config('lab_master.restoring', 'off', true);
  DELETE FROM public.audit_log WHERE lab_id = _lab_id;
  DELETE FROM public.lab_data WHERE lab_id = _lab_id;
  DELETE FROM public.lab_settings WHERE lab_id = _lab_id;
  DELETE FROM public.account_links WHERE lab_id = _lab_id;
  DELETE FROM public.lab_requests WHERE user_id = ANY (v_users);
  DELETE FROM public.profiles WHERE lab_id = _lab_id;
  DELETE FROM public.labs WHERE id = _lab_id;
  RETURN jsonb_build_object('log_id', v_log, 'counts', v_counts, 'account_ids', to_jsonb(v_users));
END $$;

-- Erases the personal data of one staff record. The exact name is the confirmation. Approved protocols stay as issued.
CREATE FUNCTION public.erase_personal_data(_personnel_id uuid, _confirm text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_p public.personnel; v_as text; v_label text; v_certs uuid[]; v_rems uuid[]; v_drafts uuid[];
  v_ids uuid[]; v_kept bigint; v_keep jsonb; v_counts jsonb;
BEGIN
  SELECT * INTO v_p FROM public.personnel WHERE id = _personnel_id FOR UPDATE;
  v_as := CASE WHEN v_p.id IS NULL THEN NULL WHEN v_uid IS NULL THEN 'service'
    WHEN coalesce(public.is_portal_admin(v_uid), false) THEN 'portal_admin'
    WHEN coalesce(public.user_lab_id(v_uid) = v_p.lab_id AND public.has_lab_role(v_uid, v_p.lab_id, 'head'::public.app_role), false) THEN 'head' END;
  IF v_as IS NULL THEN
    RAISE EXCEPTION 'Only the head of the laboratory or the portal administrator erases personal data' USING ERRCODE = '42501';
  END IF;
  IF btrim(coalesce(_confirm, '')) <> btrim(v_p.full_name) THEN
    RAISE EXCEPTION 'Type the exact name to confirm the erasure' USING ERRCODE = '22023';
  END IF;
  v_label := 'Erased person ' || left(_personnel_id::text, 8);
  v_certs := ARRAY(SELECT id FROM public.certificates WHERE personnel_id = _personnel_id AND lab_id = v_p.lab_id);
  v_rems := ARRAY(SELECT id FROM public.reminders WHERE certificate_id = ANY (v_certs) AND lab_id = v_p.lab_id);
  v_drafts := ARRAY(SELECT p.id FROM public.protocols p JOIN public.tests t ON t.id = p.test_id
                    WHERE t.personnel_id = _personnel_id AND p.lab_id = v_p.lab_id AND p.status = 'draft');
  SELECT count(*) INTO v_kept FROM public.protocols p JOIN public.tests t ON t.id = p.test_id
  WHERE t.personnel_id = _personnel_id AND p.lab_id = v_p.lab_id AND p.status <> 'draft';

  PERFORM set_config('lab_master.restoring', 'on', true);
  UPDATE public.personnel SET full_name = v_label, position = '', user_id = NULL, deleted_at = coalesce(deleted_at, now()),
    updated_at = now(), updated_by = v_uid WHERE id = _personnel_id;
  UPDATE public.certificates SET certificate_number = 'erased-' || left(id::text, 8), certification_body = '', sector = '',
    deleted_at = coalesce(deleted_at, now()), updated_at = now(), updated_by = v_uid WHERE id = ANY (v_certs);
  UPDATE public.reminders SET title = 'Erased', deleted_at = coalesce(deleted_at, now()), updated_at = now() WHERE id = ANY (v_rems);
  UPDATE public.protocols SET content = content || jsonb_build_object('performer', v_label), updated_at = now() WHERE id = ANY (v_drafts);
  PERFORM set_config('lab_master.restoring', 'off', true);

  -- The change log keeps who did what and when for these records, without the erased values.
  v_ids := _personnel_id || v_certs || v_rems || v_drafts;
  SELECT coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) INTO v_keep FROM public.audit_log a WHERE a.lab_id = v_p.lab_id AND a.entity_id = ANY (v_ids);
  DELETE FROM public.audit_log WHERE lab_id = v_p.lab_id AND entity_id = ANY (v_ids);
  INSERT INTO public.audit_log (id, lab_id, actor_id, action, entity_type, entity_id, created_at)
  SELECT x.id, x.lab_id, x.actor_id, x.action, x.entity_type, x.entity_id, x.created_at FROM jsonb_populate_recordset(NULL::public.audit_log, v_keep) x;

  v_counts := jsonb_build_object('certificates', coalesce(array_length(v_certs, 1), 0), 'reminders', coalesce(array_length(v_rems, 1), 0),
    'draft_protocols', coalesce(array_length(v_drafts, 1), 0), 'approved_protocols_kept', v_kept, 'log_entries_cleared', jsonb_array_length(v_keep));
  INSERT INTO public.audit_log (lab_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (v_p.lab_id, v_uid, 'erase', 'personnel', _personnel_id, v_counts);
  INSERT INTO public.data_deletion_log (kind, lab_id, entity_id, requested_by, requested_as, completed_at, counts)
  VALUES ('person', v_p.lab_id, _personnel_id, v_uid, v_as, now(), v_counts);
  RETURN v_counts;
END $$;

REVOKE EXECUTE ON FUNCTION public.export_lab_archive(uuid), public.restore_lab_archive(jsonb, uuid), public.delete_lab(uuid, text),
  public.erase_personal_data(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_lab_archive(uuid), public.restore_lab_archive(jsonb, uuid), public.delete_lab(uuid, text),
  public.erase_personal_data(uuid, text) TO authenticated, service_role;