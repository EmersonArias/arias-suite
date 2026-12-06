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
language sql stable security definer set search_path=pg_catalog,public as $$
 select s.id,s.display_name,s.linked_user_id from public.staff_operators s
 where s.hotel_id=target_hotel_id and s.active
 and auth.uid() is not null
 and public.has_hotel_permission(target_hotel_id,'maintenance.view')
 order by s.display_name,s.id
$$;
revoke all on function workshop_private.roster(uuid) from public,anon,authenticated;
grant execute on function workshop_private.roster(uuid) to authenticated;
create function public.workshop_roster(target_hotel_id uuid)
returns table(id uuid, display_name text, linked_user_id uuid)
language sql stable security invoker set search_path=pg_catalog,public as $$
 select * from workshop_private.roster(target_hotel_id)
$$;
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

-- Recurring reminders, linked conditions and immutable note activity.
alter table public.workshop_notes
 add column repeat_days integer not null default 0 check(repeat_days between 0 and 365),
 add column previous_note_id uuid references public.workshop_notes(id),
 add column depends_on_id uuid,
 add column updated_by uuid not null default auth.uid() references auth.users(id),
 add constraint workshop_notes_recurrence_date check(repeat_days=0 or due_at is not null),
 add constraint workshop_notes_hotel_id_id_unique unique(hotel_id,id),
 add constraint workshop_notes_previous_unique unique(previous_note_id),
 add constraint workshop_notes_no_self_dependency check(depends_on_id is distinct from id),
 add constraint workshop_notes_shared_dependency check(depends_on_id is null or not private),
 add constraint workshop_notes_dependency_fk foreign key(hotel_id,depends_on_id) references public.workshop_notes(hotel_id,id);
create index workshop_notes_dependency_idx on public.workshop_notes(depends_on_id) where depends_on_id is not null;

revoke insert,update on public.workshop_notes from authenticated;
grant insert(hotel_id,title,details,kind,priority,due_at,condition_text,phone,assignee,private,status,repeat_days,depends_on_id) on public.workshop_notes to authenticated;
grant update(title,details,kind,priority,due_at,condition_text,phone,assignee,private,status,repeat_days,depends_on_id) on public.workshop_notes to authenticated;

create table public.workshop_note_events(
 id bigint generated always as identity primary key,
 note_id uuid not null references public.workshop_notes(id),
 actor_id uuid references auth.users(id),
 action text not null,
 occurred_at timestamptz not null default now()
);
create index workshop_note_events_note_idx on public.workshop_note_events(note_id,occurred_at desc);
alter table public.workshop_note_events enable row level security;
revoke all on public.workshop_note_events from public,anon,authenticated;
grant select on public.workshop_note_events to authenticated;
create policy workshop_note_events_read on public.workshop_note_events for select to authenticated using (
 exists(select 1 from public.workshop_notes n where n.id=note_id)
);

create function public.workshop_condition_guard() returns trigger language plpgsql set search_path=pg_catalog,public as $$
declare event_row public.workshop_notes%rowtype;
begin
 if tg_op='UPDATE' then
   if new.previous_note_id is distinct from old.previous_note_id then raise exception 'Immutable recurrence origin'; end if;
   if (new.private or new.kind not in ('SCHEDULED','EXTERNAL') or new.depends_on_id is not null)
      and exists(select 1 from public.workshop_notes n where n.depends_on_id=old.id) then
      raise exception 'Remove linked tasks before changing the event type or privacy';
   end if;
 end if;
 new.updated_by=auth.uid();
 if new.depends_on_id is not null then
   select * into event_row from public.workshop_notes n where n.id=new.depends_on_id and n.hotel_id=new.hotel_id;
   if not found or event_row.private or event_row.kind not in ('SCHEDULED','EXTERNAL') or event_row.depends_on_id is not null then
      raise exception 'Choose a shared scheduled event in the same hotel';
   end if;
   if new.status <> 'DONE' then
     if event_row.status='DONE' then new.status='OPEN'; else new.status='WAITING'; end if;
   elsif event_row.status<>'DONE' then
     raise exception 'Complete the linked event before closing its task';
   end if;
 end if;
 return new;
end $$;
create trigger workshop_condition_guard before insert or update on public.workshop_notes for each row execute function public.workshop_condition_guard();
revoke all on function public.workshop_condition_guard() from public,anon,authenticated;

-- Trigger-only privileged function: records audit and generates one next occurrence,
-- preserving the original owner. No callable public RPC is added.
create function workshop_private.note_after_change() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare actor uuid:=auth.uid();
begin
 if actor is null then raise exception 'Authenticated actor required'; end if;
 if tg_op='INSERT' then
   insert into public.workshop_note_events(note_id,actor_id,action) values(new.id,actor,'CREATED');
   return new;
 end if;
 insert into public.workshop_note_events(note_id,actor_id,action) values(new.id,actor,case when old.status is distinct from new.status then new.status else 'EDITED' end);
 if old.status<>'DONE' and new.status='DONE' then
   if not public.has_hotel_permission(new.hotel_id,'maintenance.update') then raise exception 'Not authorized'; end if;
   update public.workshop_notes set status='OPEN' where hotel_id=new.hotel_id and depends_on_id=new.id and status='WAITING' and not private;
   if new.repeat_days>0 and new.due_at is not null then
     insert into public.workshop_notes(hotel_id,created_by,title,details,kind,priority,due_at,condition_text,phone,assignee,private,status,repeat_days,previous_note_id,depends_on_id)
     values(new.hotel_id,new.created_by,new.title,new.details,new.kind,new.priority,
      ((new.due_at at time zone 'Europe/Madrid')+make_interval(days=>new.repeat_days)) at time zone 'Europe/Madrid',
      new.condition_text,new.phone,new.assignee,new.private,case when new.condition_text<>'' then 'WAITING' else 'OPEN' end,new.repeat_days,new.id,null)
     on conflict(previous_note_id) do nothing;
   end if;
 end if;
 return new;
end $$;
revoke all on function workshop_private.note_after_change() from public,anon,authenticated;
create trigger workshop_note_after_change after insert or update on public.workshop_notes for each row execute function workshop_private.note_after_change();
commit;
