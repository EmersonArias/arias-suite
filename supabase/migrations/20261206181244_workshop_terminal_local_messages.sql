-- Module settings are private, hotel scoped, empty by default and managed only by the platform administrator.
create table workshop_terminal_private.module_settings (
 hotel_id uuid primary key references public.hotels(id),
 enabled text[] not null default '{}'::text[],
 updated_by uuid not null,
 updated_at timestamptz not null default now(),
 check (enabled <@ array['TEAM','BOARD','LOG','MESSAGES','LED','FAN','SCHEDULE','RECORDS']::text[] and array_position(enabled,null) is null)
);
alter table workshop_terminal_private.module_settings enable row level security;
revoke all on workshop_terminal_private.module_settings from public,anon,authenticated;

create function workshop_terminal_private.get_modules(target_hotel_id uuid)
returns text[] language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not (workshop_terminal_private.allowed(target_hotel_id) or (public.is_platform_admin() and public.has_hotel_access(target_hotel_id))) then
  raise exception 'Acceso denegado' using errcode='42501';
 end if;
 return coalesce((select s.enabled from workshop_terminal_private.module_settings s where s.hotel_id=target_hotel_id),'{}'::text[]);
end $$;
revoke all on function workshop_terminal_private.get_modules(uuid) from public,anon,authenticated;
grant execute on function workshop_terminal_private.get_modules(uuid) to authenticated;
create function public.workshop_terminal_get_modules(target_hotel_id uuid)
returns text[] language sql stable security invoker set search_path='' as $$
 select workshop_terminal_private.get_modules(target_hotel_id)
$$;
revoke all on function public.workshop_terminal_get_modules(uuid) from public,anon,authenticated;
grant execute on function public.workshop_terminal_get_modules(uuid) to authenticated;

create function workshop_terminal_private.set_modules(target_hotel_id uuid,enabled_modules text[],expected_modules text[])
returns text[] language plpgsql security definer set search_path='' as $$
declare normalized text[]; previous text[];
begin
 if auth.uid() is null or not (public.is_platform_admin() and public.has_hotel_access(target_hotel_id)) or workshop_terminal_private.is_terminal() then
  raise exception 'Acceso denegado' using errcode='42501';
 end if;
 if enabled_modules is null or expected_modules is null or cardinality(enabled_modules)>8 or cardinality(expected_modules)>8
 or array_position(enabled_modules,null) is not null or array_position(expected_modules,null) is not null
 or not enabled_modules <@ array['TEAM','BOARD','LOG','MESSAGES','LED','FAN','SCHEDULE','RECORDS']::text[]
 or not expected_modules <@ array['TEAM','BOARD','LOG','MESSAGES','LED','FAN','SCHEDULE','RECORDS']::text[] then
  raise exception 'Configuración no válida' using errcode='22023';
 end if;
 select coalesce(array_agg(m.code order by m.ord),'{}'::text[]) into normalized from unnest(array['TEAM','BOARD','LOG','MESSAGES','LED','FAN','SCHEDULE','RECORDS']::text[]) with ordinality m(code,ord) where m.code=any(enabled_modules);
 insert into workshop_terminal_private.module_settings(hotel_id,enabled,updated_by) values(target_hotel_id,'{}'::text[],auth.uid()) on conflict(hotel_id) do nothing;
 select enabled into previous from workshop_terminal_private.module_settings where hotel_id=target_hotel_id for update;
 if previous is distinct from expected_modules then raise exception 'Configuración modificada por otro administrador' using errcode='40001'; end if;
 update workshop_terminal_private.module_settings set enabled=normalized,updated_by=auth.uid(),updated_at=clock_timestamp() where hotel_id=target_hotel_id;
 return normalized;
end $$;
revoke all on function workshop_terminal_private.set_modules(uuid,text[],text[]) from public,anon,authenticated;
grant execute on function workshop_terminal_private.set_modules(uuid,text[],text[]) to authenticated;
create function public.workshop_terminal_set_modules(target_hotel_id uuid,enabled_modules text[],expected_modules text[])
returns text[] language sql security invoker set search_path='' as $$
 select workshop_terminal_private.set_modules(target_hotel_id,enabled_modules,expected_modules)
$$;
revoke all on function public.workshop_terminal_set_modules(uuid,text[],text[]) from public,anon,authenticated;
grant execute on function public.workshop_terminal_set_modules(uuid,text[],text[]) to authenticated;

create function workshop_terminal_private.module_enabled(target_hotel_id uuid,module_code text)
returns boolean language sql stable security definer set search_path='' as $$
 select workshop_terminal_private.allowed(target_hotel_id) and exists(select 1 from workshop_terminal_private.module_settings s where s.hotel_id=target_hotel_id and module_code=any(s.enabled))
$$;
revoke all on function workshop_terminal_private.module_enabled(uuid,text) from public,anon,authenticated;
grant execute on function workshop_terminal_private.module_enabled(uuid,text) to authenticated;

-- Terminal can only receive shared messages when the administrator enables them.
drop policy if exists workshop_log_terminal_read on public.workshop_log_entries;
create policy workshop_log_terminal_read on public.workshop_log_entries for select to authenticated
 using (workshop_terminal_private.module_enabled(hotel_id,'MESSAGES'));
-- Defence in depth even if another permissive read policy is introduced.
create policy workshop_log_terminal_module_guard on public.workshop_log_entries as restrictive for select to authenticated
 using (not workshop_terminal_private.is_terminal() or workshop_terminal_private.module_enabled(hotel_id,'MESSAGES'));

-- Return names for diary/messages; disclose today's shift only with TEAM enabled.
create or replace function workshop_terminal_private.day(target_hotel_id uuid)
returns table(id uuid,display_name text,state text,start_time text,end_time text)
language sql stable security definer set search_path='' as $$
 select o.id,o.display_name,
   case when not workshop_terminal_private.module_enabled(target_hotel_id,'TEAM') or d.state is null then null
        when d.state in ('SHIFT','REST','COMP_REST','VACATION','VACATION_PREVIOUS','PUBLIC_HOLIDAY','TRAINING','UNASSIGNED') then d.state else 'OTHER' end,
   case when workshop_terminal_private.module_enabled(target_hotel_id,'TEAM') and d.state='SHIFT' then d.start_time::text else null end,
   case when workshop_terminal_private.module_enabled(target_hotel_id,'TEAM') and d.state='SHIFT' then d.end_time::text else null end
 from public.staff_operators o
 left join public.staff_schedule_entries d on d.hotel_id=o.hotel_id and d.operator_id=o.id and d.work_date=(pg_catalog.timezone('Europe/Madrid',pg_catalog.now()))::date
 where o.hotel_id=target_hotel_id and o.active and (
 workshop_terminal_private.module_enabled(target_hotel_id,'TEAM') or workshop_terminal_private.module_enabled(target_hotel_id,'LOG') or workshop_terminal_private.module_enabled(target_hotel_id,'MESSAGES'))
 order by o.display_name
$$;
revoke all on function workshop_terminal_private.day(uuid) from public,anon,authenticated;
grant execute on function workshop_terminal_private.day(uuid) to authenticated;

-- Local board and diary do not use the cloud. Preserve historical rows.
-- Dedicated terminal: narrow, hotel-scoped interfaces, never general maintenance permissions.
drop policy if exists workshop_board_create on public.workshop_board_entries;
drop policy if exists workshop_board_update on public.workshop_board_entries;
drop policy if exists workshop_board_terminal_read on public.workshop_board_entries;

create function workshop_terminal_private.send_message(target_hotel_id uuid,message_id uuid,message_body text,target_recipient_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not workshop_terminal_private.module_enabled(target_hotel_id,'MESSAGES') then raise exception 'Módulo desactivado o acceso denegado' using errcode='42501'; end if;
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
 if auth.uid() is null or not workshop_terminal_private.module_enabled(target_hotel_id,module_code) then raise exception 'Módulo desactivado o acceso denegado' using errcode='42501'; end if;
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
 if auth.uid() is null or not workshop_terminal_private.module_enabled(target_hotel_id,'MESSAGES') then raise exception 'Módulo desactivado o acceso denegado' using errcode='42501'; end if;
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
