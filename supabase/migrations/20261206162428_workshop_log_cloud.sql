create table public.workshop_log_entries (
 id uuid primary key default gen_random_uuid(),
 hotel_id uuid not null references public.hotels(id),
 title text not null check(length(btrim(title)) between 1 and 160),
 body text not null default '' check(length(body)<=4000),
 recipient_id uuid references public.staff_operators(id),
 priority text not null default 'NORMAL' check(priority in ('NORMAL','HIGH','CRITICAL')),
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now()
);
create index workshop_log_entries_hotel_date on public.workshop_log_entries(hotel_id,created_at desc,id);
alter table public.workshop_log_entries enable row level security;
revoke all on public.workshop_log_entries from public,anon,authenticated;
grant select on public.workshop_log_entries to authenticated;
grant insert (id,hotel_id,title,body,recipient_id,priority) on public.workshop_log_entries to authenticated;
create policy workshop_log_read on public.workshop_log_entries for select to authenticated
 using (auth.uid() is not null and public.is_platform_admin() and public.has_hotel_permission(hotel_id,'maintenance.view'));
create policy workshop_log_create on public.workshop_log_entries for insert to authenticated
 with check (auth.uid() is not null and public.is_platform_admin() and public.has_hotel_permission(hotel_id,'maintenance.create') and created_by=auth.uid());
create function public.workshop_log_before_insert()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Se requiere sesión activa' using errcode='42501'; end if;
 if new.recipient_id is not null and not exists(select 1 from public.staff_operators s where s.id=new.recipient_id and s.hotel_id=new.hotel_id and s.active=true) then raise exception 'Operario no disponible en este hotel'; end if;
 if (new.title||' '||new.body) ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' then raise exception 'No incluyas direcciones de correo en la bitácora'; end if;
 new.created_by:=auth.uid(); new.created_at:=clock_timestamp();
 return new;
end $$;
revoke all on function public.workshop_log_before_insert() from public,anon,authenticated;
create trigger workshop_log_set_fields before insert on public.workshop_log_entries for each row execute function public.workshop_log_before_insert();
