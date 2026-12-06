begin;
-- Workshop screen displays messages only; ordinary users and PIN authors use narrow RPCs.
alter table public.workshop_settings drop constraint workshop_settings_enabled_modules_check;
alter table public.workshop_settings alter column enabled_modules set default array['led','fancoils','records','schedule','rooms','board','pending','tickets','materials','deliveries','messages'];
alter table public.workshop_settings add constraint workshop_settings_enabled_modules_check check(enabled_modules <@ array['led','fancoils','records','schedule','rooms','board','pending','tickets','materials','deliveries','messages']::text[]);
create table public.workshop_messages(
 id uuid primary key default gen_random_uuid(),
 hotel_id uuid not null references public.hotels(id),
 author_user_id uuid not null references auth.users(id),
 author_operator_id uuid references public.staff_operators(id),
 author_name text not null,
 recipient_operator_id uuid references public.staff_operators(id),
 recipient_name text,
 body text not null check(length(btrim(body)) between 1 and 2000),
 priority text not null default 'NORMAL' check(priority in ('CRITICAL','HIGH','NORMAL','LOW')),
 room text not null default '' check(length(room)<=30),
 created_at timestamptz not null default now(),
 pinned boolean not null default false
);
create index workshop_messages_feed_idx on public.workshop_messages(hotel_id,created_at desc);
alter table public.workshop_messages enable row level security;
revoke all on public.workshop_messages from public,anon,authenticated;
grant select on public.workshop_messages to authenticated;
create policy workshop_messages_read on public.workshop_messages for select to authenticated using(public.has_hotel_permission(hotel_id,'maintenance.view'));
create table workshop_private.operator_pins(
 operator_id uuid primary key references public.staff_operators(id),
 pin_hash text not null,
 updated_at timestamptz not null default now(),
 updated_by uuid not null references auth.users(id)
);
create table workshop_private.pin_attempts(
 hotel_id uuid primary key references public.hotels(id),
 failed integer not null default 0,
 locked_until timestamptz,
 window_start timestamptz not null default now()
);
alter table workshop_private.operator_pins enable row level security;
alter table workshop_private.pin_attempts enable row level security;
revoke all on workshop_private.operator_pins,workshop_private.pin_attempts from public,anon,authenticated;

create function workshop_private.is_terminal(target_hotel uuid) returns boolean language sql stable security definer set search_path=pg_catalog,public as $pin$
 select auth.uid() is not null and public.has_hotel_permission(target_hotel,'maintenance.view') and exists(
 select 1 from public.user_hotel_roles a join public.roles r on r.id=a.role_id
 where a.user_id=auth.uid() and a.hotel_id=target_hotel and a.active and r.active and r.code='TERMINAL_TALLER')
$pin$;
revoke all on function workshop_private.is_terminal(uuid) from public,anon,authenticated;
grant execute on function workshop_private.is_terminal(uuid) to authenticated;
create function public.workshop_is_terminal(target_hotel uuid) returns boolean language sql stable security invoker set search_path=pg_catalog,public as $pin$
 select workshop_private.is_terminal(target_hotel)
$pin$;
revoke all on function public.workshop_is_terminal(uuid) from public,anon,authenticated;
grant execute on function public.workshop_is_terminal(uuid) to authenticated;

create function workshop_private.set_operator_pin(target_hotel uuid,target_operator uuid,new_pin text) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $pin$
begin
 if auth.uid() is null or not public.has_hotel_permission(target_hotel,'maintenance.configure') or not arias_session_private.current_session_valid() then raise exception 'Access denied' using errcode='42501';end if;
 if new_pin is null or new_pin !~ '^[0-9]{4}$' then raise exception 'Four digits required';end if;
 if not exists(select 1 from public.staff_operators s where s.id=target_operator and s.hotel_id=target_hotel and s.active) then raise exception 'Invalid operator';end if;
 insert into workshop_private.operator_pins(operator_id,pin_hash,updated_by)
 values(target_operator,extensions.crypt(new_pin,extensions.gen_salt('bf',10)),auth.uid())
 on conflict(operator_id) do update set pin_hash=excluded.pin_hash,updated_by=excluded.updated_by,updated_at=now();
 return true;
end
$pin$;
revoke all on function workshop_private.set_operator_pin(uuid,uuid,text) from public,anon,authenticated;
grant execute on function workshop_private.set_operator_pin(uuid,uuid,text) to authenticated;
create function public.workshop_set_operator_pin(target_hotel uuid,target_operator uuid,new_pin text) returns boolean language sql security invoker set search_path=pg_catalog,public as $pin$
 select workshop_private.set_operator_pin(target_hotel,target_operator,new_pin)
$pin$;
revoke all on function public.workshop_set_operator_pin(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.workshop_set_operator_pin(uuid,uuid,text) to authenticated;

create function workshop_private.post_message(target_hotel uuid,message_body text,message_priority text,message_room text,recipient_operator uuid,author_operator uuid,operator_pin text,message_pinned boolean)
returns text language plpgsql security definer set search_path=pg_catalog,public as $pin$
declare actor uuid:=auth.uid(); author_label text; recipient_label text; stored_hash text; terminal boolean; bucket workshop_private.pin_attempts%rowtype;
begin
 if actor is null or not public.has_hotel_permission(target_hotel,'maintenance.view') or not arias_session_private.current_session_valid() then raise exception 'Access denied' using errcode='42501';end if;
 if message_body is null or length(btrim(message_body)) not between 1 and 2000 or message_priority is null or message_priority not in ('CRITICAL','HIGH','NORMAL','LOW') or length(coalesce(message_room,''))>30 then return 'INVALID';end if;
 if recipient_operator is not null then
  select s.display_name into recipient_label from public.staff_operators s where s.id=recipient_operator and s.hotel_id=target_hotel and s.active;
  if not found then return 'INVALID';end if;
 end if;
 terminal:=workshop_private.is_terminal(target_hotel);
 if terminal then
  if message_pinned then return 'INVALID';end if;
  -- Shared, durable per-hotel failure budget covers attempts across all operators and sessions.
  insert into workshop_private.pin_attempts(hotel_id) values(target_hotel) on conflict do nothing;
  select * into bucket from workshop_private.pin_attempts where hotel_id=target_hotel for update;
  if bucket.locked_until>now() then return 'LOCKED';end if;
  if bucket.window_start<now()-interval '15 minutes' or bucket.locked_until is not null then
   update workshop_private.pin_attempts set failed=0,locked_until=null,window_start=now() where hotel_id=target_hotel;
   bucket.failed:=0;
  end if;
  select s.display_name,p.pin_hash into author_label,stored_hash from public.staff_operators s join workshop_private.operator_pins p on p.operator_id=s.id where s.id=author_operator and s.hotel_id=target_hotel and s.active;
  if stored_hash is null or operator_pin is null or operator_pin !~ '^[0-9]{4}$' or extensions.crypt(operator_pin,stored_hash)<>stored_hash then
   update workshop_private.pin_attempts set failed=bucket.failed+1,locked_until=case when bucket.failed+1>=5 then now()+interval '15 minutes' else null end where hotel_id=target_hotel;
   return case when bucket.failed+1>=5 then 'LOCKED' else 'BAD_PIN' end;
  end if;
  -- Do not reset failures on success: valid PIN holders cannot erase failed guesses.
 else
  if not public.has_hotel_permission(target_hotel,'maintenance.create') or author_operator is not null or operator_pin is not null then raise exception 'Access denied' using errcode='42501';end if;
  if message_pinned and not public.has_hotel_permission(target_hotel,'maintenance.configure') then return 'INVALID';end if;
  select coalesce(nullif(btrim(p.full_name),''),p.login_identifier) into author_label from public.profiles p where p.id=actor and p.active;
  if author_label is null then return 'INVALID';end if;
 end if;
 insert into public.workshop_messages(hotel_id,author_user_id,author_operator_id,author_name,recipient_operator_id,recipient_name,body,priority,room,pinned)
 values(target_hotel,actor,case when terminal then author_operator else null end,author_label,recipient_operator,recipient_label,btrim(message_body),message_priority,coalesce(message_room,''),coalesce(message_pinned,false));
 return 'OK';
end
$pin$;
revoke all on function workshop_private.post_message(uuid,text,text,text,uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function workshop_private.post_message(uuid,text,text,text,uuid,uuid,text,boolean) to authenticated;
create function public.workshop_post_message(target_hotel uuid,message_body text,message_priority text,message_room text,recipient_operator uuid,author_operator uuid,operator_pin text,message_pinned boolean)
returns text language sql security invoker set search_path=pg_catalog,public as $pin$
 select workshop_private.post_message(target_hotel,message_body,message_priority,message_room,recipient_operator,author_operator,operator_pin,message_pinned)
$pin$;
revoke all on function public.workshop_post_message(uuid,text,text,text,uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.workshop_post_message(uuid,text,text,text,uuid,uuid,text,boolean) to authenticated;
create function workshop_private.set_message_pin(target_hotel uuid,message_id uuid,pin_state boolean) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $pin$
begin
 if auth.uid() is null or not public.has_hotel_permission(target_hotel,'maintenance.configure') or not arias_session_private.current_session_valid() then raise exception 'Access denied' using errcode='42501';end if;
 update public.workshop_messages set pinned=pin_state where id=message_id and hotel_id=target_hotel;
 return found;
end
$pin$;
revoke all on function workshop_private.set_message_pin(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function workshop_private.set_message_pin(uuid,uuid,boolean) to authenticated;
create function public.workshop_set_message_pin(target_hotel uuid,message_id uuid,pin_state boolean) returns boolean language sql security invoker set search_path=pg_catalog,public as $pin$
 select workshop_private.set_message_pin(target_hotel,message_id,pin_state)
$pin$;
revoke all on function public.workshop_set_message_pin(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.workshop_set_message_pin(uuid,uuid,boolean) to authenticated;
commit;
