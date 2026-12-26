ALTER TABLE public.equipment ADD COLUMN responsible_personnel_id uuid;
ALTER TABLE public.equipment ADD CONSTRAINT equipment_responsible_same_lab
  FOREIGN KEY (responsible_personnel_id, lab_id) REFERENCES public.personnel(id, lab_id);
CREATE INDEX equipment_responsible_idx ON public.equipment (responsible_personnel_id, lab_id);

ALTER TABLE public.protocols ADD COLUMN approved_by_name text;

ALTER TABLE public.reminders
  ADD COLUMN due_on date,
  ADD COLUMN title text NOT NULL DEFAULT '',
  ADD COLUMN responsible_user_id uuid,
  ADD COLUMN shown_at timestamptz,
  ADD COLUMN read_at timestamptz,
  ADD COLUMN read_by uuid;
CREATE UNIQUE INDEX reminders_one_per_calibration ON public.reminders (calibration_id) WHERE calibration_id IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX reminders_one_per_certificate ON public.reminders (certificate_id) WHERE certificate_id IS NOT NULL AND deleted_at IS NULL;

-- Old block storage: only quality and tasks remain writable.
CREATE OR REPLACE FUNCTION public.can_write_lab_data(_user_id uuid, _lab_id uuid, _kind text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT _lab_id = public.user_lab_id(_user_id)
    AND _kind IN ('quality', 'tasks')
    AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id AND login = 'demo')
    AND (
      public.has_lab_role(_user_id, _lab_id, 'head'::public.app_role)
      OR public.has_lab_role(_user_id, _lab_id, 'specialist'::public.app_role)
      OR (_kind = 'quality' AND public.has_lab_role(_user_id, _lab_id, 'auditor'::public.app_role))
    )
$function$;

-- Protocols: only the head approves; the approver's name is kept for the signature.
CREATE OR REPLACE FUNCTION public.protocols_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); prev public.protocols; v_result text;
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
      IF NOT public.has_lab_role(v_uid, NEW.lab_id, 'head'::public.app_role) THEN
        RAISE EXCEPTION 'Only the head of the laboratory approves protocols' USING ERRCODE = '42501';
      END IF;
      SELECT result INTO v_result FROM public.tests WHERE id = NEW.test_id AND lab_id = NEW.lab_id AND deleted_at IS NULL;
      IF v_result IS NULL THEN
        RAISE EXCEPTION 'Enter the test result before approving the protocol' USING ERRCODE = '23514';
      END IF;
      NEW.approved_by := v_uid; NEW.approved_at := now();
      NEW.approved_by_name := (SELECT name FROM public.profiles WHERE id = v_uid);
    ELSE
      NEW.approved_at := coalesce(NEW.approved_at, now());
    END IF;
  ELSE
    NEW.approved_by := NULL; NEW.approved_at := NULL; NEW.approved_by_name := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.protocols_supersede_previous() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status = 'draft') THEN
    IF NEW.previous_version_id IS NOT NULL THEN
      UPDATE public.protocols SET status = 'superseded'
      WHERE id = NEW.previous_version_id AND lab_id = NEW.lab_id AND status = 'approved';
    END IF;
    UPDATE public.tests SET status = 'approved'
    WHERE id = NEW.test_id AND lab_id = NEW.lab_id AND status <> 'approved' AND result IS NOT NULL;
  END IF;
  RETURN NULL;
END $$;

-- Tests: performer with a valid certificate of the method, equipment with a valid calibration, both on the test date.
CREATE FUNCTION public.tests_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_status text; v_deleted timestamptz;
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'approved' THEN
    RAISE EXCEPTION 'An approved test cannot be changed' USING ERRCODE = '42501';
  END IF;
  IF NEW.status = 'approved' AND pg_trigger_depth() < 2 THEN
    RAISE EXCEPTION 'A test is approved only by approving its protocol' USING ERRCODE = '42501';
  END IF;
  IF NEW.tested_on IS NULL OR NEW.method IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' OR NEW.personnel_id IS DISTINCT FROM OLD.personnel_id OR NEW.equipment_id IS DISTINCT FROM OLD.equipment_id
     OR NEW.tested_on IS DISTINCT FROM OLD.tested_on OR NEW.method IS DISTINCT FROM OLD.method THEN
    IF NEW.personnel_id IS NULL OR NEW.equipment_id IS NULL THEN
      RAISE EXCEPTION 'A test needs a performer and equipment' USING ERRCODE = '23502';
    END IF;
    SELECT status, deleted_at INTO v_status, v_deleted FROM public.equipment WHERE id = NEW.equipment_id AND lab_id = NEW.lab_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The equipment was not found in this laboratory' USING ERRCODE = '23503';
    END IF;
    IF v_deleted IS NOT NULL OR v_status <> 'in_service' THEN
      RAISE EXCEPTION 'The equipment is not in service' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.calibrations c WHERE c.equipment_id = NEW.equipment_id AND c.lab_id = NEW.lab_id
        AND c.deleted_at IS NULL AND c.result = 'pass' AND c.calibrated_on <= NEW.tested_on AND c.next_due_on >= NEW.tested_on) THEN
      RAISE EXCEPTION 'The equipment has no valid calibration on the test date' USING ERRCODE = '23514';
    END IF;
    SELECT deleted_at INTO v_deleted FROM public.personnel WHERE id = NEW.personnel_id AND lab_id = NEW.lab_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The performer was not found in this laboratory' USING ERRCODE = '23503';
    END IF;
    IF v_deleted IS NOT NULL OR NOT EXISTS (SELECT 1 FROM public.certificates c WHERE c.personnel_id = NEW.personnel_id AND c.lab_id = NEW.lab_id
        AND c.deleted_at IS NULL AND c.method = NEW.method AND c.issued_on <= NEW.tested_on AND c.expires_on >= NEW.tested_on) THEN
      RAISE EXCEPTION 'The performer has no valid certificate for this method on the test date' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER b_guard BEFORE INSERT OR UPDATE ON public.tests FOR EACH ROW EXECUTE FUNCTION public.tests_guard();
REVOKE EXECUTE ON FUNCTION public.tests_guard() FROM PUBLIC, anon, authenticated;

-- Reminders about calibration and certificate deadlines.
CREATE FUNCTION public.generate_reminders(_lab uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_eq int := 30; v_cert int := 60; v_data jsonb; n int := 0; k int;
BEGIN
  SELECT data INTO v_data FROM public.lab_settings WHERE lab_id = _lab;
  IF (v_data ->> 'verifyWarnDays') ~ '^\d{1,3}$' THEN v_eq := least(greatest((v_data ->> 'verifyWarnDays')::int, 1), 365); END IF;
  IF (v_data ->> 'certWarnDays') ~ '^\d{1,3}$' THEN v_cert := least(greatest((v_data ->> 'certWarnDays')::int, 1), 365); END IF;

  UPDATE public.reminders r SET status = 'dismissed', read_at = coalesce(r.read_at, now())
  WHERE r.lab_id = _lab AND r.deleted_at IS NULL AND r.status <> 'dismissed' AND (
    (r.kind = 'calibration' AND EXISTS (
      SELECT 1 FROM public.calibrations c JOIN public.calibrations x ON x.equipment_id = c.equipment_id AND x.lab_id = c.lab_id
        AND x.deleted_at IS NULL AND x.calibrated_on > c.calibrated_on WHERE c.id = r.calibration_id))
    OR (r.kind = 'certificate' AND EXISTS (
      SELECT 1 FROM public.certificates c JOIN public.certificates x ON x.personnel_id = c.personnel_id AND x.lab_id = c.lab_id
        AND x.method = c.method AND x.deleted_at IS NULL AND x.expires_on > c.expires_on WHERE c.id = r.certificate_id)));

  INSERT INTO public.reminders (lab_id, kind, calibration_id, remind_on, due_on, title, responsible_user_id)
  SELECT _lab, 'calibration', x.id, x.next_due_on - v_eq, x.next_due_on,
         concat_ws(' · ', e.name, nullif(e.model, ''), nullif(e.inventory_number, '')), p.user_id
  FROM (SELECT DISTINCT ON (c.equipment_id) c.id, c.equipment_id, c.next_due_on FROM public.calibrations c
        WHERE c.lab_id = _lab AND c.deleted_at IS NULL ORDER BY c.equipment_id, c.calibrated_on DESC, c.created_at DESC) x
  JOIN public.equipment e ON e.id = x.equipment_id
  LEFT JOIN public.personnel p ON p.id = e.responsible_personnel_id AND p.deleted_at IS NULL
  WHERE e.deleted_at IS NULL AND e.status <> 'retired' AND x.next_due_on IS NOT NULL AND x.next_due_on <= current_date + v_eq
    AND NOT EXISTS (SELECT 1 FROM public.reminders r WHERE r.calibration_id = x.id AND r.deleted_at IS NULL)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;

  INSERT INTO public.reminders (lab_id, kind, certificate_id, remind_on, due_on, title, responsible_user_id)
  SELECT _lab, 'certificate', c.id, c.expires_on - v_cert, c.expires_on,
         p.full_name || ' · ' || c.method || ' level ' || c.level, p.user_id
  FROM public.certificates c JOIN public.personnel p ON p.id = c.personnel_id
  WHERE c.lab_id = _lab AND c.deleted_at IS NULL AND p.deleted_at IS NULL AND c.expires_on <= current_date + v_cert
    AND NOT EXISTS (SELECT 1 FROM public.certificates x WHERE x.personnel_id = c.personnel_id AND x.method = c.method
                    AND x.deleted_at IS NULL AND x.expires_on > c.expires_on)
    AND NOT EXISTS (SELECT 1 FROM public.reminders r WHERE r.certificate_id = c.id AND r.deleted_at IS NULL)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS k = ROW_COUNT; n := n + k;
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.generate_reminders(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_reminders(uuid) TO service_role;

CREATE FUNCTION public.refresh_reminders() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lab uuid := public.member_lab_id();
BEGIN
  IF v_lab IS NULL THEN RAISE EXCEPTION 'No laboratory' USING ERRCODE = '42501'; END IF;
  RETURN public.generate_reminders(v_lab);
END $$;

CREATE FUNCTION public.mark_reminders(_ids uuid[], _read boolean) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_lab uuid := public.member_lab_id(); v_head boolean; n int;
BEGIN
  IF v_lab IS NULL THEN RAISE EXCEPTION 'No laboratory' USING ERRCODE = '42501'; END IF;
  v_head := public.has_lab_role(v_uid, v_lab, 'head'::public.app_role);
  IF _read THEN
    UPDATE public.reminders SET status = 'dismissed', shown_at = coalesce(shown_at, now()), read_at = now(), read_by = v_uid
    WHERE id = ANY(_ids) AND lab_id = v_lab AND deleted_at IS NULL AND status <> 'dismissed'
      AND (v_head OR responsible_user_id = v_uid);
  ELSE
    UPDATE public.reminders SET status = 'sent', shown_at = now()
    WHERE id = ANY(_ids) AND lab_id = v_lab AND deleted_at IS NULL AND status = 'pending'
      AND (v_head OR responsible_user_id = v_uid);
  END IF;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE FUNCTION public.log_export(_entity_type text, _count integer) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_lab uuid := public.member_lab_id();
BEGIN
  IF v_lab IS NULL THEN RAISE EXCEPTION 'No laboratory' USING ERRCODE = '42501'; END IF;
  IF _entity_type NOT IN ('equipment', 'personnel', 'tests', 'protocols', 'reminders') THEN
    RAISE EXCEPTION 'Unknown export' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.audit_log (lab_id, actor_id, action, entity_type, entity_id, new_values)
  VALUES (v_lab, auth.uid(), 'export', _entity_type, v_lab, jsonb_build_object('rows', _count));
END $$;

-- Imports: all rows or none, as the caller (row security and checks apply).
CREATE FUNCTION public.import_equipment(_rows jsonb) RETURNS integer
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_lab uuid := public.writer_lab_id(); r jsonb; v_id uuid; n int := 0;
BEGIN
  IF v_lab IS NULL THEN RAISE EXCEPTION 'Import is available to the head and specialists of the laboratory' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) > 2000 THEN
    RAISE EXCEPTION 'Up to 2000 rows per import' USING ERRCODE = '22023';
  END IF;
  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    INSERT INTO public.equipment (lab_id, name, model, equipment_type, method, serial_number, inventory_number, status, location)
    VALUES (v_lab, r ->> 'name', coalesce(r ->> 'model', ''), coalesce(r ->> 'equipment_type', ''), nullif(r ->> 'method', ''),
            coalesce(r ->> 'serial_number', ''), coalesce(r ->> 'inventory_number', ''),
            coalesce(nullif(r ->> 'status', ''), 'in_service'), coalesce(r ->> 'location', ''))
    RETURNING id INTO v_id;
    IF coalesce(r ->> 'calibrated_on', '') <> '' THEN
      INSERT INTO public.calibrations (lab_id, equipment_id, calibrated_on, next_due_on, organization, certificate_number)
      VALUES (v_lab, v_id, (r ->> 'calibrated_on')::date, nullif(r ->> 'next_due_on', '')::date,
              coalesce(r ->> 'calibration_organization', ''), coalesce(r ->> 'calibration_certificate', ''));
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

CREATE FUNCTION public.import_personnel(_rows jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_lab uuid := public.writer_lab_id(); r jsonb; v_id uuid; n_p int := 0; n_c int := 0;
BEGIN
  IF v_lab IS NULL THEN RAISE EXCEPTION 'Import is available to the head and specialists of the laboratory' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(_rows) IS DISTINCT FROM 'array' OR jsonb_array_length(_rows) > 2000 THEN
    RAISE EXCEPTION 'Up to 2000 rows per import' USING ERRCODE = '22023';
  END IF;
  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    SELECT id INTO v_id FROM public.personnel
    WHERE lab_id = v_lab AND deleted_at IS NULL AND lower(btrim(full_name)) = lower(btrim(r ->> 'full_name')) LIMIT 1;
    IF NOT FOUND THEN
      INSERT INTO public.personnel (lab_id, full_name, position)
      VALUES (v_lab, btrim(r ->> 'full_name'), coalesce(r ->> 'position', '')) RETURNING id INTO v_id;
      n_p := n_p + 1;
    END IF;
    IF coalesce(r ->> 'method', '') <> '' THEN
      INSERT INTO public.certificates (lab_id, personnel_id, method, level, sector, certificate_number, issued_on, expires_on, certification_body)
      VALUES (v_lab, v_id, r ->> 'method', (r ->> 'level')::smallint, coalesce(r ->> 'sector', ''), r ->> 'certificate_number',
              (r ->> 'issued_on')::date, (r ->> 'expires_on')::date, coalesce(r ->> 'certification_body', ''));
      n_c := n_c + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('personnel', n_p, 'certificates', n_c);
END $$;

-- Demo laboratory: fully fictional data, restorable to the initial state.
CREATE FUNCTION public.seed_demo_lab(_lab uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d date := current_date; yy text := to_char(current_date, 'YY');
  p1 uuid := gen_random_uuid(); p2 uuid := gen_random_uuid(); p3 uuid := gen_random_uuid(); p4 uuid := gen_random_uuid();
  e1 uuid := gen_random_uuid(); e2 uuid := gen_random_uuid(); e3 uuid := gen_random_uuid(); e4 uuid := gen_random_uuid();
  e5 uuid := gen_random_uuid(); e6 uuid := gen_random_uuid(); e7 uuid := gen_random_uuid(); e8 uuid := gen_random_uuid();
  t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid(); t3 uuid := gen_random_uuid(); t4 uuid := gen_random_uuid();
  t5 uuid := gen_random_uuid(); t6 uuid := gen_random_uuid(); v1 uuid := gen_random_uuid();
  f CONSTANT text := 'YYYY-MM-DD'; body CONSTANT text := 'Demo Certification Body (fictional)';
  org CONSTANT text := 'Demo Calibration Centre (fictional)'; cust CONSTANT text := 'Example Fabrication Ltd (fictional)';
BEGIN
  INSERT INTO public.personnel (id, lab_id, full_name, position) VALUES
    (p1, _lab, 'Jan Przykladowy', 'NDT technician VT/RT, level 2'),
    (p2, _lab, 'Anna Wzorcowa', 'Radiography specialist, level 2'),
    (p3, _lab, 'Piotr Testowy', 'NDT technician, level 1'),
    (p4, _lab, 'Ewa Demowa', 'Quality manager');
  INSERT INTO public.certificates (lab_id, personnel_id, method, level, sector, certificate_number, issued_on, expires_on, certification_body) VALUES
    (_lab, p1, 'VT', 2, 'Welds', 'DEMO-VT-0001', d - 700, d + 1100, body),
    (_lab, p1, 'RT', 2, 'Welds', 'DEMO-RT-0001', d - 1000, d + 25, body),
    (_lab, p2, 'RT', 2, 'Welds, castings', 'DEMO-RT-0002', d - 400, d + 1400, body),
    (_lab, p2, 'VT', 2, 'Welds', 'DEMO-VT-0002', d - 1900, d - 20, body),
    (_lab, p3, 'VT', 1, 'Welds', 'DEMO-VT-0003', d - 300, d + 1500, body),
    (_lab, p3, 'PT', 1, 'Welds', 'DEMO-PT-0001', d - 1500, d - 5, body),
    (_lab, p4, 'MT', 2, 'Forgings', 'DEMO-MT-0001', d - 200, d + 1600, body),
    (_lab, p4, 'UT', 2, 'Welds', 'DEMO-UT-0001', d - 100, d + 1700, body);
  INSERT INTO public.equipment (id, lab_id, name, model, equipment_type, method, serial_number, inventory_number, status, location, responsible_personnel_id) VALUES
    (e1, _lab, 'Videoscope', 'Examplo VS-400', 'Videoscope', 'VT', 'DEMO-0001', 'LM-VT-01', 'in_service', 'Lab, cabinet 1', p1),
    (e2, _lab, 'Weld gauge set', 'Examplo WG-12', 'Gauge', 'VT', 'DEMO-0002', 'LM-VT-02', 'in_service', 'Lab, cabinet 1', p3),
    (e3, _lab, 'Lux meter', 'Fictiva LX-1', 'Light meter', 'VT', 'DEMO-0003', 'LM-VT-03', 'in_service', 'Lab, cabinet 2', p1),
    (e4, _lab, 'X-ray generator', 'Fictiva XR-200', 'X-ray source', 'RT', 'DEMO-0004', 'LM-RT-01', 'in_service', 'Exposure room', p2),
    (e5, _lab, 'Densitometer', 'Examplo DN-5', 'Densitometer', 'RT', 'DEMO-0005', 'LM-RT-02', 'in_service', 'Film room', p2),
    (e6, _lab, 'Film viewer', 'Fictiva FV-3', 'Film viewer', 'RT', 'DEMO-0006', 'LM-RT-03', 'in_calibration', 'Film room', p2),
    (e7, _lab, 'Ultrasonic thickness gauge', 'Examplo UT-8', 'Thickness gauge', 'UT', 'DEMO-0007', 'LM-UT-01', 'in_service', 'Field kit', p4),
    (e8, _lab, 'Magnetic yoke', 'Fictiva MY-2', 'Yoke', 'MT', 'DEMO-0008', 'LM-MT-01', 'retired', 'Storage', NULL);
  INSERT INTO public.calibrations (lab_id, equipment_id, calibration_type, calibrated_on, next_due_on, organization, certificate_number, result) VALUES
    (_lab, e1, 'Calibration', d - 485, d - 120, org, 'DCC-0001', 'pass'),
    (_lab, e1, 'Calibration', d - 120, d + 245, org, 'DCC-0101', 'pass'),
    (_lab, e2, 'Calibration', d - 350, d + 15, org, 'DCC-0002', 'pass'),
    (_lab, e3, 'Calibration', d - 400, d - 35, org, 'DCC-0003', 'pass'),
    (_lab, e4, 'Verification', d - 200, d + 165, org, 'DCC-0004', 'pass'),
    (_lab, e5, 'Calibration', d - 60, d + 305, org, 'DCC-0005', 'pass'),
    (_lab, e6, 'Calibration', d - 370, d - 5, org, 'DCC-0006', 'pass'),
    (_lab, e7, 'Calibration', d - 30, d + 335, org, 'DCC-0007', 'pass'),
    (_lab, e8, 'Calibration', d - 800, d - 435, org, 'DCC-0008', 'pass');
  INSERT INTO public.tests (id, lab_id, method, object, tested_on, personnel_id, equipment_id, result, details) VALUES
    (t1, _lab, 'VT', 'Pipeline section P-101, weld W-12', d - 20, p1, e1, 'accept', jsonb_build_object('customer', cust, 'standard', 'EN ISO 17637', 'notes', 'No recordable indications.')),
    (t2, _lab, 'RT', 'Pressure vessel V-7, seam S-3', d - 15, p2, e4, 'reject', jsonb_build_object('customer', cust, 'standard', 'EN ISO 17636-1', 'notes', 'Lack of fusion, 14 mm, at 320 mm from datum.')),
    (t3, _lab, 'VT', 'Steel frame F-22, node N-4', d - 9, p3, e1, 'accept', jsonb_build_object('customer', cust, 'standard', 'EN ISO 17637', 'notes', 'Undercut within acceptance level.')),
    (t4, _lab, 'RT', 'Tank T-3, nozzle weld N-1', d - 4, p2, e4, 'accept', jsonb_build_object('customer', cust, 'standard', 'EN ISO 17636-1', 'notes', '')),
    (t5, _lab, 'VT', 'Bridge girder G-5, weld W-40', d - 2, p1, e1, NULL, jsonb_build_object('customer', cust, 'standard', 'EN ISO 17637', 'notes', '')),
    (t6, _lab, 'RT', 'Pipe spool SP-18, weld W-7', d - 1, p2, e5, 'accept', jsonb_build_object('customer', cust, 'standard', 'EN ISO 17636-1', 'notes', ''));
  INSERT INTO public.protocols (id, lab_id, test_id, protocol_number, version, status, approved_at, approved_by_name, content)
  SELECT x.id, _lab, t.id, x.num, 1, x.st, CASE WHEN x.st = 'approved' THEN (t.tested_on + 1)::timestamptz END,
         CASE WHEN x.st = 'approved' THEN 'Demo Head (fictional)' END,
         jsonb_build_object('method', t.method, 'object', t.object, 'tested_on', to_char(t.tested_on, f), 'performer', p.full_name,
           'equipment', e.name || ' ' || e.model || ' (' || e.inventory_number || ')', 'result', t.result,
           'customer', t.details ->> 'customer', 'standard', t.details ->> 'standard', 'notes', t.details ->> 'notes')
  FROM (VALUES (gen_random_uuid(), t1, 'VT-0001/' || yy, 'approved'), (gen_random_uuid(), t2, 'RT-0001/' || yy, 'approved'),
               (v1, t3, 'VT-0002/' || yy, 'approved'), (gen_random_uuid(), t4, 'RT-0002/' || yy, 'draft')) x(id, tid, num, st)
  JOIN public.tests t ON t.id = x.tid JOIN public.personnel p ON p.id = t.personnel_id JOIN public.equipment e ON e.id = t.equipment_id;
  INSERT INTO public.protocols (lab_id, test_id, protocol_number, version, previous_version_id, correction_reason, status, approved_at, approved_by_name, content)
  SELECT _lab, test_id, protocol_number, 2, id, 'Corrected the node identification', 'approved', approved_at + interval '1 day', approved_by_name,
         content || jsonb_build_object('object', 'Steel frame F-22, node N-5')
  FROM public.protocols WHERE id = v1;

  INSERT INTO public.lab_data (lab_id, kind, items) VALUES
    (_lab, 'tasks', jsonb_build_array(
      jsonb_build_object('id', 1, 'title', 'Send lux meter LM-VT-03 for calibration', 'done', false),
      jsonb_build_object('id', 2, 'title', 'Renew RT certificate of Jan Przykladowy', 'done', false),
      jsonb_build_object('id', 3, 'title', 'Review draft protocol RT-0002', 'done', false),
      jsonb_build_object('id', 4, 'title', 'Check records of environmental conditions', 'done', true))),
    (_lab, 'quality', jsonb_build_object(
      'audits', jsonb_build_array(
        jsonb_build_object('id', 'a1', 'title', 'Internal audit: resources (clause 6)', 'kind', 'Внутренний', 'scope', 'Equipment, personnel', 'clauses', '6.2, 6.4, 6.5', 'date', to_char(d - 62, f), 'lead', 'Ewa Demowa', 'status', 'Завершён', 'findings', 2),
        jsonb_build_object('id', 'a2', 'title', 'Internal audit: VT and RT processes', 'kind', 'Внутренний', 'scope', 'Methods, reports, traceability', 'clauses', '7.2, 7.5, 7.8', 'date', to_char(d + 12, f), 'lead', 'Ewa Demowa', 'status', 'Запланирован', 'findings', 0)),
      'ncs', jsonb_build_array(
        jsonb_build_object('id', 'n1', 'num', 'NC-01', 'title', 'Lux meter used after its calibration expired', 'clause', '6.4.6', 'severity', 'Значительное', 'source', 'Internal audit', 'owner', 'Jan Przykladowy', 'due', to_char(d + 5, f), 'status', 'Выполнение CAPA', 'cause', 'Due dates were tracked by hand', 'action', 'Instrument withdrawn; due dates tracked in the equipment register', 'log', jsonb_build_array(jsonb_build_object('at', to_char(d - 60, 'DD.MM.YYYY'), 'who', 'Ewa Demowa', 'what', 'Registered after the audit'))),
        jsonb_build_object('id', 'n2', 'num', 'NC-02', 'title', 'Room temperature record missing for one RT shift', 'clause', '6.3.3', 'severity', 'Замечание', 'source', 'Internal audit', 'owner', 'Anna Wzorcowa', 'due', to_char(d - 30, f), 'status', 'Закрыто', 'cause', 'Faulty thermometer', 'action', 'Thermometer replaced', 'log', jsonb_build_array(jsonb_build_object('at', to_char(d - 58, 'DD.MM.YYYY'), 'who', 'Ewa Demowa', 'what', 'Registered')))),
      'docs', jsonb_build_array(
        jsonb_build_object('id', 'd1', 'code', 'QM-01', 'title', 'Quality manual of the laboratory', 'version', '2.0', 'approved', to_char(d - 300, f), 'review', to_char(d + 65, f), 'owner', 'Ewa Demowa'),
        jsonb_build_object('id', 'd2', 'code', 'PR-04', 'title', 'Equipment control and metrological traceability', 'version', '1.2', 'approved', to_char(d - 380, f), 'review', to_char(d - 15, f), 'owner', 'Ewa Demowa'),
        jsonb_build_object('id', 'd3', 'code', 'WI-VT-01', 'title', 'Visual testing of welds to EN ISO 17637', 'version', '1.1', 'approved', to_char(d - 200, f), 'review', to_char(d + 165, f), 'owner', 'Jan Przykladowy'))))
  ON CONFLICT (lab_id, kind) DO UPDATE SET items = EXCLUDED.items, updated_at = now(), updated_by = NULL;

  PERFORM public.generate_reminders(_lab);
END $$;
REVOKE EXECUTE ON FUNCTION public.seed_demo_lab(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.reset_demo_lab(_lab_id uuid DEFAULT '00000000-0000-0000-0000-000000000017'::uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_portal_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Only the portal administrator resets the demo laboratory' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.labs WHERE id = _lab_id AND is_demo) THEN
    RAISE EXCEPTION 'Not a demo laboratory' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.reminders WHERE lab_id = _lab_id;
  DELETE FROM public.protocols WHERE lab_id = _lab_id;
  DELETE FROM public.tests WHERE lab_id = _lab_id;
  DELETE FROM public.calibrations WHERE lab_id = _lab_id;
  DELETE FROM public.certificates WHERE lab_id = _lab_id;
  DELETE FROM public.equipment WHERE lab_id = _lab_id;
  DELETE FROM public.personnel WHERE lab_id = _lab_id;
  DELETE FROM public.audit_log WHERE lab_id = _lab_id;
  DELETE FROM public.lab_data WHERE lab_id = _lab_id;
  PERFORM public.seed_demo_lab(_lab_id);
END $$;

REVOKE EXECUTE ON FUNCTION public.refresh_reminders(), public.mark_reminders(uuid[], boolean), public.log_export(text, integer),
  public.import_equipment(jsonb), public.import_personnel(jsonb), public.reset_demo_lab(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_reminders(), public.mark_reminders(uuid[], boolean), public.log_export(text, integer),
  public.import_equipment(jsonb), public.import_personnel(jsonb), public.reset_demo_lab(uuid) TO authenticated, service_role;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.labs WHERE id = '00000000-0000-0000-0000-000000000017' AND is_demo) THEN
    PERFORM public.reset_demo_lab('00000000-0000-0000-0000-000000000017'::uuid);
  END IF;
END $$;