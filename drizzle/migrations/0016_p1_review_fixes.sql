DROP POLICY "Lab staff insert own reminders" ON public.reminders;
DROP POLICY "Lab staff update own reminders" ON public.reminders;
REVOKE INSERT, UPDATE ON public.reminders FROM authenticated;

CREATE OR REPLACE FUNCTION public.protocols_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); prev public.protocols; v_result text;
  v_app boolean := current_user IN ('authenticated', 'anon');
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
    IF TG_OP = 'UPDATE' OR (v_uid IS NOT NULL AND v_app) THEN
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
    IF v_app THEN
      IF v_uid IS NULL OR NOT public.has_lab_role(v_uid, NEW.lab_id, 'head'::public.app_role) THEN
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