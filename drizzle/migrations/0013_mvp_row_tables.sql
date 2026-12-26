-- Access helpers: the caller's lab when they may read / write row data.
CREATE FUNCTION public.member_lab_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.id FROM (SELECT public.user_lab_id(auth.uid()) AS id) l
  WHERE l.id IS NOT NULL
    AND (public.has_lab_role(auth.uid(), l.id, 'head'::public.app_role)
      OR public.has_lab_role(auth.uid(), l.id, 'specialist'::public.app_role)
      OR public.has_lab_role(auth.uid(), l.id, 'auditor'::public.app_role))
$$;
CREATE FUNCTION public.writer_lab_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT l.id FROM (SELECT public.user_lab_id(auth.uid()) AS id) l
  WHERE l.id IS NOT NULL
    AND (public.has_lab_role(auth.uid(), l.id, 'head'::public.app_role)
      OR public.has_lab_role(auth.uid(), l.id, 'specialist'::public.app_role))
    AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND login = 'demo')
$$;
REVOKE EXECUTE ON FUNCTION public.member_lab_id(), public.writer_lab_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_lab_id(), public.writer_lab_id() TO authenticated, service_role;

CREATE TABLE public.equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (btrim(name) <> ''),
  model text NOT NULL DEFAULT '',
  equipment_type text NOT NULL DEFAULT '',
  method text CHECK (method IN ('VT','RT','PT','MT','UT')),
  serial_number text NOT NULL DEFAULT '',
  inventory_number text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'in_service' CHECK (status IN ('in_service','out_of_service','in_calibration','retired')),
  location text NOT NULL DEFAULT '',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  legacy_id text,
  created_by uuid, updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, lab_id),
  UNIQUE (lab_id, legacy_id)
);

CREATE TABLE public.calibrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  equipment_id uuid NOT NULL,
  calibration_type text NOT NULL DEFAULT '',
  calibrated_on date NOT NULL,
  next_due_on date,
  organization text NOT NULL DEFAULT '',
  certificate_number text NOT NULL DEFAULT '',
  result text NOT NULL DEFAULT 'pass' CHECK (result IN ('pass','fail','limited')),
  legacy_id text,
  created_by uuid, updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, lab_id),
  UNIQUE (lab_id, legacy_id),
  CONSTRAINT calibrations_due_after_date CHECK (next_due_on IS NULL OR next_due_on >= calibrated_on),
  CONSTRAINT calibrations_equipment_same_lab FOREIGN KEY (equipment_id, lab_id) REFERENCES public.equipment(id, lab_id)
);
CREATE INDEX calibrations_equipment_idx ON public.calibrations (equipment_id, lab_id);

CREATE TABLE public.personnel (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (btrim(full_name) <> ''),
  position text NOT NULL DEFAULT '',
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by uuid, updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, lab_id)
);
CREATE INDEX personnel_user_idx ON public.personnel (user_id);

CREATE TABLE public.certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  personnel_id uuid NOT NULL,
  method text NOT NULL CHECK (method IN ('VT','RT','PT','MT','UT')),
  level smallint NOT NULL CHECK (level IN (1,2,3)),
  sector text NOT NULL DEFAULT '',
  certificate_number text NOT NULL CHECK (btrim(certificate_number) <> ''),
  issued_on date NOT NULL,
  expires_on date NOT NULL,
  certification_body text NOT NULL DEFAULT '',
  created_by uuid, updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, lab_id),
  CONSTRAINT certificates_expiry_after_issue CHECK (expires_on >= issued_on),
  CONSTRAINT certificates_personnel_same_lab FOREIGN KEY (personnel_id, lab_id) REFERENCES public.personnel(id, lab_id)
);
CREATE INDEX certificates_personnel_idx ON public.certificates (personnel_id, lab_id);

CREATE TABLE public.tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('VT','RT')),
  object text NOT NULL CHECK (btrim(object) <> ''),
  tested_on date NOT NULL,
  personnel_id uuid,
  equipment_id uuid,
  result text CHECK (result IN ('accept','reject')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  legacy_id text,
  created_by uuid, updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, lab_id),
  UNIQUE (lab_id, legacy_id),
  CONSTRAINT tests_approved_has_result CHECK (status <> 'approved' OR result IS NOT NULL),
  CONSTRAINT tests_personnel_same_lab FOREIGN KEY (personnel_id, lab_id) REFERENCES public.personnel(id, lab_id),
  CONSTRAINT tests_equipment_same_lab FOREIGN KEY (equipment_id, lab_id) REFERENCES public.equipment(id, lab_id)
);
CREATE INDEX tests_personnel_idx ON public.tests (personnel_id, lab_id);
CREATE INDEX tests_equipment_idx ON public.tests (equipment_id, lab_id);

CREATE TABLE public.protocols (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  test_id uuid NOT NULL,
  protocol_number text NOT NULL CHECK (btrim(protocol_number) <> ''),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','superseded')),
  correction_reason text,
  previous_version_id uuid,
  approved_by uuid,
  approved_at timestamptz,
  content jsonb NOT NULL DEFAULT '{}'::jsonb,
  legacy_id text,
  created_by uuid, updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, lab_id),
  UNIQUE (lab_id, legacy_id),
  CONSTRAINT protocols_correction_needs_reason CHECK (version = 1 OR btrim(coalesce(correction_reason, '')) <> ''),
  CONSTRAINT protocols_version_chain CHECK ((version = 1) = (previous_version_id IS NULL)),
  CONSTRAINT protocols_approval_stamp CHECK ((status = 'draft') = (approved_at IS NULL)),
  CONSTRAINT protocols_test_same_lab FOREIGN KEY (test_id, lab_id) REFERENCES public.tests(id, lab_id),
  CONSTRAINT protocols_previous_same_lab FOREIGN KEY (previous_version_id, lab_id) REFERENCES public.protocols(id, lab_id)
);
CREATE UNIQUE INDEX protocols_lab_number_version_key ON public.protocols (lab_id, protocol_number, version) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX protocols_one_successor_key ON public.protocols (previous_version_id) WHERE previous_version_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX protocols_test_idx ON public.protocols (test_id, lab_id);
CREATE INDEX protocols_previous_idx ON public.protocols (previous_version_id, lab_id);

CREATE TABLE public.reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('calibration','certificate')),
  calibration_id uuid,
  certificate_id uuid,
  remind_on date NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','dismissed')),
  created_by uuid, updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  UNIQUE (id, lab_id),
  CONSTRAINT reminders_target_matches_kind CHECK (
    (kind = 'calibration' AND calibration_id IS NOT NULL AND certificate_id IS NULL)
    OR (kind = 'certificate' AND certificate_id IS NOT NULL AND calibration_id IS NULL)),
  CONSTRAINT reminders_calibration_same_lab FOREIGN KEY (calibration_id, lab_id) REFERENCES public.calibrations(id, lab_id),
  CONSTRAINT reminders_certificate_same_lab FOREIGN KEY (certificate_id, lab_id) REFERENCES public.certificates(id, lab_id)
);
CREATE INDEX reminders_calibration_idx ON public.reminders (calibration_id, lab_id);
CREATE INDEX reminders_certificate_idx ON public.reminders (certificate_id, lab_id);

CREATE TABLE public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('create','update','approve','supersede','delete','restore','hard_delete','export')),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  old_values jsonb,
  new_values jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_lab_created_idx ON public.audit_log (lab_id, created_at DESC);
CREATE INDEX audit_log_entity_idx ON public.audit_log (entity_type, entity_id);
REVOKE ALL ON public.audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Lab members read own audit log" ON public.audit_log FOR SELECT TO authenticated
  USING (lab_id = (SELECT public.member_lab_id()));

-- Author and time of every change; lab and creation facts never change.
CREATE FUNCTION public.mvp_stamp_row() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF v_uid IS NOT NULL THEN
      NEW.created_by := v_uid; NEW.updated_by := v_uid;
      NEW.created_at := now(); NEW.updated_at := now();
    ELSE
      NEW.updated_by := coalesce(NEW.updated_by, NEW.created_by);
    END IF;
  ELSE
    IF NEW.lab_id IS DISTINCT FROM OLD.lab_id OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'A record cannot be moved to another laboratory' USING ERRCODE = '42501';
    END IF;
    NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
    NEW.updated_at := now();
    IF v_uid IS NOT NULL THEN NEW.updated_by := v_uid; END IF;
  END IF;
  RETURN NEW;
END $$;

-- Audit trail written only here.
CREATE FUNCTION public.mvp_audit_row() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old jsonb; v_new jsonb; v_do jsonb; v_dn jsonb; v_action text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM public.labs WHERE id = OLD.lab_id) THEN
      INSERT INTO public.audit_log (lab_id, actor_id, action, entity_type, entity_id, old_values)
      VALUES (OLD.lab_id, auth.uid(), 'hard_delete', TG_TABLE_NAME, OLD.id, to_jsonb(OLD));
    END IF;
    RETURN NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_log (lab_id, actor_id, action, entity_type, entity_id, new_values)
    VALUES (NEW.lab_id, auth.uid(), 'create', TG_TABLE_NAME, NEW.id, to_jsonb(NEW));
    RETURN NULL;
  END IF;
  v_old := to_jsonb(OLD) - 'updated_at' - 'updated_by';
  v_new := to_jsonb(NEW) - 'updated_at' - 'updated_by';
  IF v_old = v_new THEN RETURN NULL; END IF;
  SELECT jsonb_object_agg(k, v_old -> k), jsonb_object_agg(k, v_new -> k) INTO v_do, v_dn
  FROM jsonb_object_keys(v_new) k WHERE (v_old -> k) IS DISTINCT FROM (v_new -> k);
  v_action := CASE
    WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN 'delete'
    WHEN OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN 'restore'
    WHEN (v_old ->> 'status') IS DISTINCT FROM (v_new ->> 'status') AND (v_new ->> 'status') = 'approved' THEN 'approve'
    WHEN (v_old ->> 'status') IS DISTINCT FROM (v_new ->> 'status') AND (v_new ->> 'status') = 'superseded' THEN 'supersede'
    ELSE 'update' END;
  INSERT INTO public.audit_log (lab_id, actor_id, action, entity_type, entity_id, old_values, new_values)
  VALUES (NEW.lab_id, auth.uid(), v_action, TG_TABLE_NAME, NEW.id, v_do, v_dn);
  RETURN NULL;
END $$;

-- The audit trail cannot be edited by anyone, nor deleted by the app or server code (only together with its laboratory).
CREATE FUNCTION public.audit_log_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_user NOT IN ('authenticated', 'anon', 'service_role') THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'The audit log cannot be changed' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER audit_log_guard BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.audit_log_guard();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON public.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.audit_log_guard();

-- A linked account must belong to the same laboratory.
CREATE FUNCTION public.personnel_user_same_lab() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.user_id IS DISTINCT FROM OLD.user_id)
     AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.user_id AND lab_id = NEW.lab_id) THEN
    RAISE EXCEPTION 'The linked account belongs to another laboratory' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_user_same_lab BEFORE INSERT OR UPDATE ON public.personnel
  FOR EACH ROW EXECUTE FUNCTION public.personnel_user_same_lab();

-- Protocol life cycle: draft -> approved -> superseded by an approved next version. Approved and superseded are frozen.
CREATE FUNCTION public.protocols_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); prev public.protocols;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' AND current_user IN ('authenticated', 'anon', 'service_role') THEN
      RAISE EXCEPTION 'An approved protocol cannot be deleted' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'superseded' THEN
      RAISE EXCEPTION 'A superseded protocol cannot be changed' USING ERRCODE = '42501';
    END IF;
    IF OLD.status = 'approved' THEN
      IF NEW.status = 'superseded'
         AND (to_jsonb(NEW) - 'status' - 'updated_at' - 'updated_by') = (to_jsonb(OLD) - 'status' - 'updated_at' - 'updated_by')
         AND EXISTS (SELECT 1 FROM public.protocols s WHERE s.previous_version_id = OLD.id AND s.status = 'approved' AND s.deleted_at IS NULL) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'An approved protocol cannot be changed; create a new version with a correction reason' USING ERRCODE = '42501';
    END IF;
    IF NEW.version IS DISTINCT FROM OLD.version OR NEW.previous_version_id IS DISTINCT FROM OLD.previous_version_id THEN
      RAISE EXCEPTION 'The version chain of a protocol cannot be changed' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status = 'superseded' THEN
    IF TG_OP = 'UPDATE' OR v_uid IS NOT NULL THEN
      RAISE EXCEPTION 'A protocol becomes superseded only when its next version is approved' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.previous_version_id IS NOT NULL THEN
    SELECT * INTO prev FROM public.protocols WHERE id = NEW.previous_version_id AND lab_id = NEW.lab_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The previous version was not found in this laboratory' USING ERRCODE = '23503';
    END IF;
    IF prev.status <> 'approved' OR prev.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'A new version can only correct the current approved protocol' USING ERRCODE = '23514';
    END IF;
    IF NEW.protocol_number IS DISTINCT FROM prev.protocol_number OR NEW.test_id IS DISTINCT FROM prev.test_id
       OR NEW.version IS DISTINCT FROM prev.version + 1 THEN
      RAISE EXCEPTION 'A new version keeps the protocol number and test and takes the next version number' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.status = 'approved' THEN
    IF NEW.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'A deleted protocol cannot be approved' USING ERRCODE = '23514';
    END IF;
    IF v_uid IS NOT NULL THEN
      NEW.approved_by := v_uid; NEW.approved_at := now();
    ELSE
      NEW.approved_at := coalesce(NEW.approved_at, now());
    END IF;
  ELSE
    NEW.approved_by := NULL; NEW.approved_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_guard BEFORE INSERT OR UPDATE OR DELETE ON public.protocols
  FOR EACH ROW EXECUTE FUNCTION public.protocols_guard();

CREATE FUNCTION public.protocols_supersede_previous() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'approved' AND NEW.previous_version_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.status = 'draft') THEN
    UPDATE public.protocols SET status = 'superseded'
    WHERE id = NEW.previous_version_id AND lab_id = NEW.lab_id AND status = 'approved';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER y_supersede AFTER INSERT OR UPDATE ON public.protocols
  FOR EACH ROW EXECUTE FUNCTION public.protocols_supersede_previous();

REVOKE EXECUTE ON FUNCTION public.mvp_stamp_row(), public.mvp_audit_row(), public.audit_log_guard(),
  public.personnel_user_same_lab(), public.protocols_guard(), public.protocols_supersede_previous()
  FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['equipment','calibrations','personnel','certificates','tests','protocols','reminders'] LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "Lab members read own %s" ON public.%I FOR SELECT TO authenticated USING (lab_id = (SELECT public.member_lab_id()))', t, t);
    EXECUTE format('CREATE POLICY "Lab staff insert own %s" ON public.%I FOR INSERT TO authenticated WITH CHECK (lab_id = (SELECT public.writer_lab_id()))', t, t);
    EXECUTE format('CREATE POLICY "Lab staff update own %s" ON public.%I FOR UPDATE TO authenticated USING (lab_id = (SELECT public.writer_lab_id())) WITH CHECK (lab_id = (SELECT public.writer_lab_id()))', t, t);
    EXECUTE format('CREATE INDEX %I ON public.%I (lab_id)', t || '_lab_id_idx', t);
    EXECUTE format('CREATE TRIGGER a_stamp BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.mvp_stamp_row()', t);
    EXECUTE format('CREATE TRIGGER z_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.mvp_audit_row()', t);
  END LOOP;
END $$;