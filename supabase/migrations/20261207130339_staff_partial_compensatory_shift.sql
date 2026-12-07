-- Atomic partial compensatory recovery within a saved shift; no historic data migration.
CREATE OR REPLACE FUNCTION public.staff_schedule_partial_recovery(
 p_hotel_id uuid,p_operator_id uuid,p_work_date date,p_expected_updated_at timestamptz,p_allocations jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE
 v_day public.staff_schedule_entries%ROWTYPE;
 v_item jsonb; v_source public.staff_overtime_ledger%ROWTYPE;
 v_minutes integer; v_total integer:=0; v_used integer; v_available bigint; v_existing bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.is_platform_admin() OR public.has_hotel_permission(p_hotel_id,'maintenance.configure'),false) THEN
   RAISE EXCEPTION 'Sin permiso para modificar el planificador' USING ERRCODE='42501';
 END IF;
 IF p_allocations IS NULL OR jsonb_typeof(p_allocations)<>'array' THEN RAISE EXCEPTION 'Selección no válida'; END IF;
 IF jsonb_array_length(p_allocations)>30 THEN RAISE EXCEPTION 'Demasiados registros'; END IF;
 PERFORM 1 FROM public.staff_operators WHERE id=p_operator_id AND hotel_id=p_hotel_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Trabajador no válido'; END IF;
 SELECT * INTO v_day FROM public.staff_schedule_entries WHERE hotel_id=p_hotel_id AND operator_id=p_operator_id AND work_date=p_work_date FOR UPDATE;
 IF NOT FOUND OR v_day.state<>'SHIFT' OR coalesce(v_day.planned_minutes,0)<=0 OR v_day.start_time IS NULL OR v_day.end_time IS NULL THEN
   RAISE EXCEPTION 'Guarda primero un turno válido en esta jornada';
 END IF;
 IF v_day.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'La jornada ha cambiado. Recarga antes de guardar'; END IF;
 IF EXISTS(SELECT 1 FROM public.staff_overtime_ledger l WHERE l.hotel_id=p_hotel_id AND l.operator_id=p_operator_id AND l.entry_date=p_work_date AND l.entry_type='REST_TAKEN' AND (l.linked_schedule_entry_id IS DISTINCT FROM v_day.id OR l.source_kind IS DISTINCT FROM 'SCHEDULE')) THEN
   RAISE EXCEPTION 'Ya existe una recuperación histórica o manual. No se modificará ni descontará otra vez';
 END IF;
 IF EXISTS(SELECT 1 FROM public.staff_overtime_ledger l WHERE l.linked_schedule_entry_id=v_day.id AND (l.source_kind IS DISTINCT FROM 'SCHEDULE' OR l.entry_type<>'REST_TAKEN' OR l.entry_date<>p_work_date OR l.hotel_id<>p_hotel_id OR l.operator_id<>p_operator_id)) THEN RAISE EXCEPTION 'Revisa la vinculación existente'; END IF;
 IF (SELECT count(DISTINCT value->>'sourceId') FROM jsonb_array_elements(p_allocations))<>jsonb_array_length(p_allocations) THEN RAISE EXCEPTION 'No repitas un origen'; END IF;
 PERFORM 1 FROM public.staff_overtime_ledger WHERE hotel_id=p_hotel_id AND operator_id=p_operator_id AND entry_type IN ('EARNED','ADJUSTMENT_PLUS') ORDER BY id FOR UPDATE;
 FOR v_item IN SELECT value FROM jsonb_array_elements(p_allocations) LOOP
   IF coalesce(v_item->>'sourceId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR coalesce(v_item->>'minutes','') !~ '^[0-9]{1,4}$' THEN RAISE EXCEPTION 'Origen o minutos inválidos'; END IF;
   v_minutes:=(v_item->>'minutes')::integer;
   IF v_minutes<=0 OR v_minutes>=v_day.planned_minutes THEN RAISE EXCEPTION 'Cantidad parcial inválida'; END IF;
   SELECT * INTO v_source FROM public.staff_overtime_ledger WHERE id=(v_item->>'sourceId')::uuid AND hotel_id=p_hotel_id AND operator_id=p_operator_id AND entry_type IN ('EARNED','ADJUSTMENT_PLUS') AND entry_date<=p_work_date;
   IF NOT FOUND THEN RAISE EXCEPTION 'Origen no disponible en esa fecha o trabajador'; END IF;
   SELECT coalesce(sum(minutes),0) INTO v_used FROM public.staff_overtime_ledger WHERE compensates_entry_id=v_source.id AND linked_schedule_entry_id IS DISTINCT FROM v_day.id;
   IF v_used+v_minutes>v_source.minutes THEN RAISE EXCEPTION 'Saldo insuficiente del origen'; END IF;
   v_total:=v_total+v_minutes;
 END LOOP;
 IF v_total>=v_day.planned_minutes THEN RAISE EXCEPTION 'Para recuperar toda la jornada usa Recuperación de horas'; END IF;
 SELECT coalesce(sum(CASE WHEN entry_type IN ('EARNED','ADJUSTMENT_PLUS') THEN minutes ELSE -minutes END),0) INTO v_available FROM public.staff_overtime_ledger WHERE hotel_id=p_hotel_id AND operator_id=p_operator_id;
 SELECT coalesce(sum(minutes),0) INTO v_existing FROM public.staff_overtime_ledger WHERE linked_schedule_entry_id=v_day.id AND source_kind='SCHEDULE' AND entry_type='REST_TAKEN';
 IF v_total>0 AND v_total>v_available+v_existing THEN RAISE EXCEPTION 'Saldo global insuficiente'; END IF;
 IF v_total=0 AND v_existing=0 THEN RETURN v_day.id; END IF;
 PERFORM set_config('arias.partial_recovery_write',v_day.id::text,true);
 UPDATE public.staff_schedule_entries SET comp_rest_minutes=nullif(v_total,0),comp_source_entry_id=NULL,changed_by=auth.uid(),updated_at=clock_timestamp() WHERE id=v_day.id;
 PERFORM set_config('arias.partial_recovery_write','',true);
 DELETE FROM public.staff_overtime_ledger WHERE linked_schedule_entry_id=v_day.id AND source_kind='SCHEDULE';
 FOR v_item IN SELECT value FROM jsonb_array_elements(p_allocations) LOOP
   INSERT INTO public.staff_overtime_ledger(hotel_id,operator_id,entry_date,entry_type,minutes,reason,source_kind,confirmed,changed_by,compensates_entry_id,linked_schedule_entry_id)
   VALUES(p_hotel_id,p_operator_id,p_work_date,'REST_TAKEN',(v_item->>'minutes')::integer,'Recuperación parcial vinculada al turno','SCHEDULE',p_work_date<=(now() AT TIME ZONE 'Europe/Madrid')::date,auth.uid(),(v_item->>'sourceId')::uuid,v_day.id);
 END LOOP;
 RETURN v_day.id;
END $$;
REVOKE ALL ON FUNCTION public.staff_schedule_partial_recovery(uuid,uuid,date,timestamptz,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.staff_schedule_partial_recovery(uuid,uuid,date,timestamptz,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_guard_partial_recovery_shift() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
 IF OLD.state='SHIFT' AND OLD.comp_rest_minutes IS NOT NULL AND current_setting('arias.partial_recovery_write',true) IS DISTINCT FROM OLD.id::text THEN
   IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Quita primero la recuperación parcial desde el cuadrante'; END IF;
   RAISE EXCEPTION 'Edita o quita primero la recuperación parcial desde el cuadrante';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.staff_guard_partial_recovery_shift() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS staff_guard_partial_recovery_shift ON public.staff_schedule_entries;
CREATE TRIGGER staff_guard_partial_recovery_shift BEFORE UPDATE OF state,comp_source_entry_id,comp_rest_minutes,work_date,start_time,end_time,planned_minutes OR DELETE ON public.staff_schedule_entries FOR EACH ROW EXECUTE FUNCTION public.staff_guard_partial_recovery_shift();
