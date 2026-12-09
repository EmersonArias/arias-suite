-- Dedicated cloud board. No corporate tickets, imported files or changes to existing tables.
create table public.workshop_board_entries (
 id uuid primary key default gen_random_uuid(),
 hotel_id uuid not null references public.hotels(id),
 title text not null check(length(btrim(title)) between 1 and 160),
 body text not null default '' check(length(body)<=4000),
 assignee_id uuid references public.staff_operators(id),
 priority text not null default 'NORMAL' check(priority in ('NORMAL','HIGH','CRITICAL')),
 due_date date,
 done boolean not null default false,
 created_by uuid not null default auth.uid(),
 updated_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 completed_at timestamptz,
 check((not done and completed_at is null) or (done and completed_at is not null))
);
create index workshop_board_entries_hotel_date on public.workshop_board_entries(hotel_id,done,created_at desc,id);
alter table public.workshop_board_entries enable row level security;
revoke all on public.workshop_board_entries from public,anon,authenticated;
grant select on public.workshop_board_entries to authenticated;
grant insert (id,hotel_id,title,body,assignee_id,priority,due_date) on public.workshop_board_entries to authenticated;
grant update (title,body,assignee_id,priority,due_date,done) on public.workshop_board_entries to authenticated;

-- The current workshop is admin-only. Keep identical authorization at the database.
create policy workshop_board_read on public.workshop_board_entries for select to authenticated
 using (auth.uid() is not null and public.is_platform_admin() and public.has_hotel_permission(hotel_id,'maintenance.view'));
create policy workshop_board_create on public.workshop_board_entries for insert to authenticated
 with check (auth.uid() is not null and public.is_platform_admin() and public.has_hotel_permission(hotel_id,'maintenance.create') and created_by=auth.uid() and updated_by=auth.uid());
create policy workshop_board_update on public.workshop_board_entries for update to authenticated
 using (auth.uid() is not null and public.is_platform_admin() and public.has_hotel_permission(hotel_id,'maintenance.update'))
 with check (auth.uid() is not null and public.is_platform_admin() and public.has_hotel_permission(hotel_id,'maintenance.update'));

create function public.workshop_board_before_change()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Se requiere sesión activa' using errcode='42501'; end if;
 if tg_op='UPDATE' then
  if new.hotel_id is distinct from old.hotel_id or new.id is distinct from old.id or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then raise exception 'Identidad inmutable'; end if;
 end if;
 if new.assignee_id is not null and not exists(select 1 from public.staff_operators s where s.id=new.assignee_id and s.hotel_id=new.hotel_id and s.active=true) then raise exception 'Operario no disponible en este hotel'; end if;
 -- Basic guard only; UI warns that notes must not contain guest data or unnecessary personal information.
 if (new.title||' '||new.body) ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' then raise exception 'No incluyas direcciones de correo en la pizarra'; end if;
 new.updated_by:=auth.uid();
 new.updated_at:=clock_timestamp();
 if tg_op='INSERT' then
  new.created_by:=auth.uid(); new.created_at:=new.updated_at;
 end if;
 if new.done then
  if tg_op='UPDATE' and old.done then new.completed_at:=old.completed_at; else new.completed_at:=new.updated_at; end if;
 else new.completed_at:=null; end if;
 return new;
end $$;
revoke all on function public.workshop_board_before_change() from public,anon,authenticated;
create trigger workshop_board_set_fields before insert or update on public.workshop_board_entries for each row execute function public.workshop_board_before_change();
