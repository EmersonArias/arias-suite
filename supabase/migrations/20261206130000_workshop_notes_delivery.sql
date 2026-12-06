-- Additive workshop data; existing tables and permissions are unchanged.
begin;
create table public.workshop_notes (
 id uuid primary key default gen_random_uuid(),
 hotel_id uuid not null references public.hotels(id),
 created_by uuid not null default auth.uid() references auth.users(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 title text not null check(length(btrim(title)) between 1 and 300),
 details text not null default '' check(length(details)<=5000),
 kind text not null check(kind in ('REMINDER','CALL','SCHEDULED','CONDITIONAL','MATERIAL','NOTICE','HANDOVER','EXTERNAL')),
 priority text not null default 'NORMAL' check(priority in ('NORMAL','HIGH','CRITICAL')),
 due_at timestamptz,
 condition_text text not null default '',
 phone text not null default '',
 assignee text not null default '',
 private boolean not null default false,
 status text not null default 'OPEN' check(status in ('OPEN','WAITING','DONE')),
 completed_at timestamptz,
 check ((status='DONE') = (completed_at is not null))
);
create index workshop_notes_hotel_status_idx on public.workshop_notes(hotel_id,status,due_at);
alter table public.workshop_notes enable row level security;
revoke all on public.workshop_notes from public,anon,authenticated;
grant select,insert,update on public.workshop_notes to authenticated;
create policy workshop_notes_read on public.workshop_notes for select to authenticated using (
 public.has_hotel_permission(hotel_id,'maintenance.view') and (not private or created_by=auth.uid())
);
create policy workshop_notes_create on public.workshop_notes for insert to authenticated with check (
 public.has_hotel_permission(hotel_id,'maintenance.create') and created_by=auth.uid()
);
create policy workshop_notes_update on public.workshop_notes for update to authenticated using (
 public.has_hotel_permission(hotel_id,'maintenance.update') and (not private or created_by=auth.uid())
) with check (public.has_hotel_permission(hotel_id,'maintenance.update') and (not private or created_by=auth.uid()));
-- Enforce immutable identity/scope and record actual actor and completion time.
create function public.workshop_note_guard() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if new.hotel_id is distinct from old.hotel_id or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at or new.id is distinct from old.id then raise exception 'Immutable note identity'; end if;
 if new.private is distinct from old.private and old.created_by is distinct from auth.uid() then raise exception 'Only the author may change privacy'; end if;
 new.updated_at=now();
 if new.status='DONE' then new.completed_at=coalesce(old.completed_at,now()); else new.completed_at=null; end if;
 return new;
end $$;
create trigger workshop_note_guard before update on public.workshop_notes for each row execute function public.workshop_note_guard();
revoke all on function public.workshop_note_guard() from public,anon,authenticated;
create table public.workshop_delivery_tracking (
 request_id uuid primary key references public.maintenance_material_requests(id) on delete restrict,
 state text not null default 'REQUESTED' check(state in ('REQUESTED','ORDERED','IN_TRANSIT','PARTIAL','RECEIVED')),
 expected_date date,
 notes text not null default '' check(length(notes)<=2000),
 updated_by uuid not null default auth.uid() references auth.users(id),
 updated_at timestamptz not null default now()
);
alter table public.workshop_delivery_tracking enable row level security;
revoke all on public.workshop_delivery_tracking from public,anon,authenticated;
grant select,insert,update on public.workshop_delivery_tracking to authenticated;
create policy workshop_delivery_read on public.workshop_delivery_tracking for select to authenticated using (exists(select 1 from public.maintenance_material_requests r where r.id=request_id and public.has_hotel_permission(r.hotel_id,'maintenance.view')));
create policy workshop_delivery_create on public.workshop_delivery_tracking for insert to authenticated with check (updated_by=auth.uid() and exists(select 1 from public.maintenance_material_requests r where r.id=request_id and r.status='CONFIRMED' and public.has_hotel_permission(r.hotel_id,'maintenance.update')));
create policy workshop_delivery_update on public.workshop_delivery_tracking for update to authenticated using (exists(select 1 from public.maintenance_material_requests r where r.id=request_id and r.status='CONFIRMED' and public.has_hotel_permission(r.hotel_id,'maintenance.update'))) with check (updated_by=auth.uid() and exists(select 1 from public.maintenance_material_requests r where r.id=request_id and r.status='CONFIRMED' and public.has_hotel_permission(r.hotel_id,'maintenance.update')));
create function public.workshop_delivery_guard() returns trigger language plpgsql set search_path=pg_catalog,public as $$
begin
 if new.request_id is distinct from old.request_id then raise exception 'Immutable request'; end if;
 new.updated_by=auth.uid(); new.updated_at=now(); return new;
end $$;
create trigger workshop_delivery_guard before update on public.workshop_delivery_tracking for each row execute function public.workshop_delivery_guard();
revoke all on function public.workshop_delivery_guard() from public,anon,authenticated;

-- Minimal roster for the workshop; no schedule, contact or profile details are exposed.
create schema if not exists workshop_private;
revoke all on schema workshop_private from public,anon,authenticated;
grant usage on schema workshop_private to authenticated;
create function workshop_private.roster(target_hotel_id uuid)
returns table(id uuid, display_name text, linked_user_id uuid)
language sql stable security definer set search_path=pg_catalog,public as $
 select s.id,s.display_name,s.linked_user_id from public.staff_operators s
 where s.hotel_id=target_hotel_id and s.active
 and auth.uid() is not null
 and public.has_hotel_permission(target_hotel_id,'maintenance.view')
 order by s.display_name,s.id
$;
revoke all on function workshop_private.roster(uuid) from public,anon,authenticated;
grant execute on function workshop_private.roster(uuid) to authenticated;
create function public.workshop_roster(target_hotel_id uuid)
returns table(id uuid, display_name text, linked_user_id uuid)
language sql stable security invoker set search_path=pg_catalog,public as $
 select * from workshop_private.roster(target_hotel_id)
$;
revoke all on function public.workshop_roster(uuid) from public,anon,authenticated;
grant execute on function public.workshop_roster(uuid) to authenticated;
create table public.workshop_settings(
 hotel_id uuid primary key references public.hotels(id),
 enabled_modules text[] not null default array['led','fancoils','records','schedule','board','pending','tickets','materials','deliveries'],
 updated_at timestamptz not null default now(),
 check (enabled_modules <@ array['led','fancoils','records','schedule','board','pending','tickets','materials','deliveries']::text[])
);
alter table public.workshop_settings enable row level security;
revoke all on public.workshop_settings from public,anon,authenticated;
grant select,insert,update on public.workshop_settings to authenticated;
create policy workshop_settings_read on public.workshop_settings for select to authenticated using (public.has_hotel_permission(hotel_id,'maintenance.view'));
create policy workshop_settings_insert on public.workshop_settings for insert to authenticated with check (public.has_hotel_permission(hotel_id,'maintenance.configure'));
create policy workshop_settings_update on public.workshop_settings for update to authenticated using (public.has_hotel_permission(hotel_id,'maintenance.configure')) with check (public.has_hotel_permission(hotel_id,'maintenance.configure'));
commit;
