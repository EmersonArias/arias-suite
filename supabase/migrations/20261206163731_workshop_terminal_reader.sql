-- Dedicated terminal role, not a maintenance administrator. Existing non-terminal users retain their original hotel access.
insert into public.roles(code,name,description,active)
values('TERMINAL_TALLER','Terminal Taller (solo consulta)','Pantalla compartida de turnos, pizarra y bitácora. Sin permisos generales ni escritura.',true);

create schema workshop_terminal_private;
revoke all on schema workshop_terminal_private from public,anon,authenticated;
grant usage on schema workshop_terminal_private to authenticated;

create function workshop_terminal_private.is_terminal()
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
  select 1 from public.user_hotel_roles u
  join public.roles r on r.id=u.role_id and r.code='TERMINAL_TALLER'
  where u.user_id=auth.uid()
 )
$$;
revoke all on function workshop_terminal_private.is_terminal() from public,anon,authenticated;
grant execute on function workshop_terminal_private.is_terminal() to authenticated;

create function workshop_terminal_private.allowed(hotel uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
  select 1 from public.user_hotel_roles u
  join public.roles r on r.id=u.role_id and r.code='TERMINAL_TALLER' and r.active
  join public.profiles p on p.id=u.user_id and p.active and p.account_status='ACTIVE'
  join public.hotels h on h.id=u.hotel_id and h.active
  join public.user_hotel_context ctx on ctx.user_id=u.user_id and ctx.hotel_id=u.hotel_id
  join public.tenant_contract_hotels tch on tch.hotel_id=h.id and tch.active
  join public.tenant_contracts tc on tc.id=tch.contract_id and tc.tenant_id=h.tenant_id and tc.status='ACTIVE'
  where u.user_id=auth.uid() and u.hotel_id=hotel and u.active is not false
   and (tc.start_date is null or tc.start_date<=current_date)
   and (tc.end_date is null or tc.end_date>=current_date)
 )
$$;
revoke all on function workshop_terminal_private.allowed(uuid) from public,anon,authenticated;
grant execute on function workshop_terminal_private.allowed(uuid) to authenticated;

-- Preserve the existing authorization logic, except the dedicated terminal must never inherit general hotel access.
create or replace function public.has_hotel_access(target_hotel_id uuid)
returns boolean language sql stable security definer set search_path to 'pg_catalog','public' as $$
 select exists (
    select 1 from public.user_hotel_context c
    join public.hotels h on h.id=c.hotel_id and h.active=true
    where c.user_id=auth.uid() and c.hotel_id=target_hotel_id
 )
 and (
    public.is_platform_admin()
    or (
       not workshop_terminal_private.is_terminal()
       and exists (
         select 1 from public.user_hotel_roles uhr
         join public.profiles p on p.id=uhr.user_id and p.active=true and p.account_status='ACTIVE'
         where uhr.user_id=auth.uid() and uhr.hotel_id=target_hotel_id and uhr.active is not false
       )
    )
 )
$$;

create function public.workshop_terminal_mode()
returns boolean language sql stable security invoker set search_path='' as $$
 select workshop_terminal_private.is_terminal() and not public.is_platform_admin()
$$;
revoke all on function public.workshop_terminal_mode() from public,anon,authenticated;
grant execute on function public.workshop_terminal_mode() to authenticated;

create function public.workshop_terminal_access(target_hotel_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select workshop_terminal_private.allowed(target_hotel_id)
$$;
revoke all on function public.workshop_terminal_access(uuid) from public,anon,authenticated;
grant execute on function public.workshop_terminal_access(uuid) to authenticated;

create policy workshop_board_terminal_read on public.workshop_board_entries for select to authenticated
 using (workshop_terminal_private.allowed(hotel_id));
create policy workshop_log_terminal_read on public.workshop_log_entries for select to authenticated
 using (workshop_terminal_private.allowed(hotel_id));
-- The generic template catalogue is not needed by this account.
create policy workshop_terminal_no_templates on public.technical_book_templates as restrictive for select to authenticated
 using (not workshop_terminal_private.is_terminal());

-- Return today's planned hours only, never private notes, absence reasons, historical schedules or overtime.
create function workshop_terminal_private.day(target_hotel_id uuid)
returns table(id uuid,display_name text,state text,start_time text,end_time text)
language sql stable security definer set search_path='' as $$
 select o.id,o.display_name,
   case when d.state is null then null
        when d.state in ('SHIFT','REST','COMP_REST','VACATION','VACATION_PREVIOUS','PUBLIC_HOLIDAY','TRAINING','UNASSIGNED') then d.state
        else 'OTHER' end,
   case when d.state='SHIFT' then d.start_time::text else null end,
   case when d.state='SHIFT' then d.end_time::text else null end
 from public.staff_operators o
 left join public.staff_schedule_entries d on d.hotel_id=o.hotel_id and d.operator_id=o.id and d.work_date=(pg_catalog.timezone('Europe/Madrid',pg_catalog.now()))::date
 where o.hotel_id=target_hotel_id and o.active and workshop_terminal_private.allowed(target_hotel_id)
 order by o.display_name
$$;
revoke all on function workshop_terminal_private.day(uuid) from public,anon,authenticated;
grant execute on function workshop_terminal_private.day(uuid) to authenticated;
create function public.workshop_terminal_today(target_hotel_id uuid)
returns table(id uuid,display_name text,state text,start_time text,end_time text)
language sql stable security invoker set search_path='' as $$
 select * from workshop_terminal_private.day(target_hotel_id)
$$;
revoke all on function public.workshop_terminal_today(uuid) from public,anon,authenticated;
grant execute on function public.workshop_terminal_today(uuid) to authenticated;
