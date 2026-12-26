CREATE FUNCTION public.import_lab_data(_lab_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_eq jsonb; v_tests jsonb;
  n_eq int := 0; n_cal int := 0; n_test int := 0; n_prot int := 0;
  m CONSTANT jsonb := '{"ВИК":"VT","РК":"RT","УЗК":"UT","МПК":"MT","ПВК":"PT"}'::jsonb;
  d CONSTANT text := '^\d{4}-\d{2}-\d{2}$';
BEGIN
  SELECT items INTO v_eq FROM public.lab_data WHERE lab_id = _lab_id AND kind = 'equipment';
  SELECT items INTO v_tests FROM public.lab_data WHERE lab_id = _lab_id AND kind = 'tests';
  IF jsonb_typeof(v_eq) IS DISTINCT FROM 'array' THEN v_eq := '[]'::jsonb; END IF;
  IF jsonb_typeof(v_tests) IS DISTINCT FROM 'array' THEN v_tests := '[]'::jsonb; END IF;

  INSERT INTO public.equipment (lab_id, legacy_id, name, model, method, serial_number, inventory_number, status, location, details)
  SELECT _lab_id, e ->> 'id', btrim(e ->> 'name'), coalesce(e ->> 'model', ''), m ->> (e ->> 'method'),
         coalesce(e ->> 'serial', ''), coalesce(e ->> 'inv', ''),
         CASE WHEN (e ->> 'inService') = 'false' THEN 'out_of_service' ELSE 'in_service' END,
         coalesce(e ->> 'location', ''),
         jsonb_strip_nulls(jsonb_build_object('owner', e -> 'owner', 'interval', e -> 'interval', 'specs', e -> 'specs', 'legacy_method', e -> 'method'))
  FROM jsonb_array_elements(v_eq) e
  WHERE jsonb_typeof(e) = 'object' AND coalesce(e ->> 'id', '') <> '' AND btrim(coalesce(e ->> 'name', '')) <> ''
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n_eq = ROW_COUNT;

  INSERT INTO public.calibrations (lab_id, legacy_id, equipment_id, calibration_type, calibrated_on, next_due_on, organization, certificate_number, result)
  SELECT _lab_id, (e ->> 'id') || '#' || (h ->> 'date') || '#' || coalesce(h ->> 'cert', ''), q.id, coalesce(h ->> 'type', ''),
         (h ->> 'date')::date,
         CASE WHEN (h ->> 'date') = (e ->> 'lastDate') AND coalesce(e ->> 'nextDate', '') ~ d AND (e ->> 'nextDate') >= (h ->> 'date')
              THEN (e ->> 'nextDate')::date END,
         coalesce(h ->> 'org', ''), coalesce(h ->> 'cert', ''), 'pass'
  FROM jsonb_array_elements(v_eq) e
  JOIN public.equipment q ON q.lab_id = _lab_id AND q.legacy_id = e ->> 'id'
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(e -> 'history') = 'array' THEN e -> 'history' ELSE '[]'::jsonb END) h
  WHERE jsonb_typeof(e) = 'object' AND coalesce(h ->> 'date', '') ~ d AND (h ->> 'result') = 'Годен'
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n_cal = ROW_COUNT;

  INSERT INTO public.tests (lab_id, legacy_id, method, object, tested_on, status, result, details)
  SELECT _lab_id, t ->> 'id', m ->> (t ->> 'method'), btrim(t ->> 'object'), (t ->> 'date')::date,
         CASE WHEN (t ->> 'status') = 'Утверждён' THEN 'approved' ELSE 'draft' END,
         CASE WHEN (t ->> 'status') = 'Утверждён' THEN
           CASE WHEN EXISTS (
             SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t -> 'defects') = 'array' THEN t -> 'defects' ELSE '[]'::jsonb END) x
             WHERE (x ->> 'grade') = 'Недопустимый') THEN 'reject' ELSE 'accept' END
         END,
         t
  FROM jsonb_array_elements(v_tests) t
  WHERE jsonb_typeof(t) = 'object' AND (t ->> 'method') IN ('ВИК', 'РК') AND coalesce(t ->> 'id', '') <> ''
    AND btrim(coalesce(t ->> 'object', '')) <> '' AND coalesce(t ->> 'date', '') ~ d
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n_test = ROW_COUNT;

  INSERT INTO public.protocols (lab_id, legacy_id, test_id, protocol_number, version, status, approved_at, content)
  SELECT _lab_id, t ->> 'id', x.id, btrim(t ->> 'protocol'), 1, x.status,
         CASE WHEN x.status = 'approved' THEN x.tested_on::timestamptz END, t
  FROM jsonb_array_elements(v_tests) t
  JOIN public.tests x ON x.lab_id = _lab_id AND x.legacy_id = t ->> 'id'
  WHERE jsonb_typeof(t) = 'object' AND btrim(coalesce(t ->> 'protocol', '')) <> ''
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n_prot = ROW_COUNT;

  RETURN jsonb_build_object(
    'equipment', n_eq, 'calibrations', n_cal, 'tests', n_test, 'protocols', n_prot,
    'equipment_source', jsonb_array_length(v_eq), 'tests_source', jsonb_array_length(v_tests));
END $$;
REVOKE EXECUTE ON FUNCTION public.import_lab_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_lab_data(uuid) TO service_role;

DO $$ BEGIN PERFORM public.import_lab_data(l.id) FROM public.labs l; END $$;