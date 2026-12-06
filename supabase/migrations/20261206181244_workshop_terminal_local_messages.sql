-- Local board and diary do not use the cloud. Preserve historical rows.
-- Dedicated terminal: narrow, hotel-scoped interfaces, never general maintenance permissions.
drop policy if exists workshop_board_create on public.workshop_board_entries;
drop policy if exists workshop_board_update on public.workshop_board_entries;
drop policy if exists workshop_board_terminal_read on public.workshop_board_entries;

create function workshop_terminal_private.send_message(target_hotel_id uuid,message_id uuid,message_body text,target_recipient_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not workshop_terminal_private.allowed(target_hotel_id) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 if message_id is null or message_body is null or length(btrim(message_body)) not between 1 and 4000 then raise exception 'Mensaje no válido'; end if;
 if target_recipient_id is not null and not exists(select 1 from public.staff_operators where id=target_recipient_id and hotel_id=target_hotel_id and active) then raise exception 'Destinatario no válido'; end if;
 insert into public.workshop_log_entries(id,hotel_id,title,body,recipient_id,priority)
 values(message_id,target_hotel_id,'Mensaje del TPV',btrim(message_body),target_recipient_id,'NORMAL')
 on conflict(id) do nothing;
 if not exists(select 1 from public.workshop_log_entries where id=message_id and hotel_id=target_hotel_id and created_by=auth.uid() and title='Mensaje del TPV' and body=btrim(message_body) and recipient_id is not distinct from target_recipient_id) then raise exception 'Referencia de mensaje no válida'; end if;
 return message_id;
end $$;
revoke all on function workshop_terminal_private.send_message(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function workshop_terminal_private.send_message(uuid,uuid,text,uuid) to authenticated;
create function public.workshop_terminal_send_message(target_hotel_id uuid,message_id uuid,message_body text,target_recipient_id uuid)
returns uuid language sql security invoker set search_path='' as $$
 select workshop_terminal_private.send_message(target_hotel_id,message_id,message_body,target_recipient_id)
$$;
revoke all on function public.workshop_terminal_send_message(uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.workshop_terminal_send_message(uuid,uuid,text,uuid) to authenticated;

-- Only operational fields: no private absence reasons, user IDs, notes, or raw guest data.
create function workshop_terminal_private.read_module(target_hotel_id uuid,module_code text,requested_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not workshop_terminal_private.allowed(target_hotel_id) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 case module_code
 when 'LED' then
 select jsonb_agg(jsonb_build_object('room',r.room_code,'status',r.status,'date',r.completed_at) order by r.room_code) into result from public.maintenance_room_led_tracking r where r.hotel_id=target_hotel_id;
 when 'FAN' then
 select jsonb_agg(jsonb_build_object('room',r.room_code,'status',r.status,'date',r.completed_at) order by r.room_code) into result from public.maintenance_room_fancoil_tracking r where r.hotel_id=target_hotel_id;
 when 'SCHEDULE' then
 if requested_date is null or requested_date not between current_date-365 and current_date+365 then raise exception 'Fecha no válida'; end if;
 select jsonb_agg(jsonb_build_object('name',o.display_name,'status',case when d.state is null then 'Sin planificar' when d.state='SHIFT' then 'Turno' when d.state in ('REST','COMP_REST') then 'Descanso' when d.state in ('VACATION','VACATION_PREVIOUS') then 'Vacaciones' when d.state='PUBLIC_HOLIDAY' then 'Festivo' else 'No disponible' end,'start',case when d.state='SHIFT' then d.start_time end,'end',case when d.state='SHIFT' then d.end_time end) order by o.display_name) into result
 from public.staff_operators o left join public.staff_schedule_entries d on d.hotel_id=o.hotel_id and d.operator_id=o.id and d.work_date=requested_date where o.hotel_id=target_hotel_id and o.active;
 when 'RECORDS' then
 select jsonb_agg(jsonb_build_object('book',r.book_id,'date',r.created_at,'version',r.version) order by r.created_at desc) into result from (select book_id,created_at,version from public.technical_book_records where hotel_id=target_hotel_id order by created_at desc limit 200) r;
 else raise exception 'Módulo no autorizado' using errcode='42501';
 end case;
 return coalesce(result,'[]'::jsonb);
end $$;
revoke all on function workshop_terminal_private.read_module(uuid,text,date) from public,anon,authenticated;
grant execute on function workshop_terminal_private.read_module(uuid,text,date) to authenticated;
create function public.workshop_terminal_read_module(target_hotel_id uuid,module_code text,requested_date date)
returns jsonb language sql stable security invoker set search_path='' as $$
 select workshop_terminal_private.read_module(target_hotel_id,module_code,requested_date)
$$;
revoke all on function public.workshop_terminal_read_module(uuid,text,date) from public,anon,authenticated;
grant execute on function public.workshop_terminal_read_module(uuid,text,date) to authenticated;

-- A terminal receipt identifies the shared terminal, not the individual recipient.
alter table public.workshop_log_entries add column terminal_seen_at timestamptz;
create function workshop_terminal_private.mark_seen(target_hotel_id uuid,message_id uuid)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare seen_at timestamptz;
begin
 if auth.uid() is null or not workshop_terminal_private.allowed(target_hotel_id) then raise exception 'Acceso denegado' using errcode='42501'; end if;
 update public.workshop_log_entries set terminal_seen_at=coalesce(terminal_seen_at,clock_timestamp()) where id=message_id and hotel_id=target_hotel_id returning terminal_seen_at into seen_at;
 if not found then raise exception 'Mensaje no disponible'; end if;
 return seen_at;
end $$;
revoke all on function workshop_terminal_private.mark_seen(uuid,uuid) from public,anon,authenticated;
grant execute on function workshop_terminal_private.mark_seen(uuid,uuid) to authenticated;
create function public.workshop_terminal_mark_seen(target_hotel_id uuid,message_id uuid)
returns timestamptz language sql security invoker set search_path='' as $$
 select workshop_terminal_private.mark_seen(target_hotel_id,message_id)
$$;
revoke all on function public.workshop_terminal_mark_seen(uuid,uuid) from public,anon,authenticated;
grant execute on function public.workshop_terminal_mark_seen(uuid,uuid) to authenticated;
