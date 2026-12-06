-- Staged migration. No hotel is enabled by default.
-- Apply only after isolated validation, recoverable backup and hotel authorization.
create schema corporate_ticket_private;
revoke all on schema corporate_ticket_private from public, anon, authenticated;
create table corporate_ticket_private.authorized_hotels(
 hotel_id uuid primary key references public.hotels(id),
 approval_reference text not null check(length(btrim(approval_reference)) between 1 and 200),
 source_center text not null check(length(btrim(source_center)) between 1 and 300),
 authorized_at timestamptz not null default now()
);
revoke all on corporate_ticket_private.authorized_hotels from public,anon,authenticated;
create table public.corporate_ticket_imports(
 id uuid primary key default gen_random_uuid(), hotel_id uuid not null references public.hotels(id),
 actor_id uuid not null, imported_at timestamptz not null default now(),
 report_as_of timestamptz not null, scope text not null check(scope in ('PARTIAL','ALL_OPEN')),
 row_count int not null check(row_count between 1 and 20000)
);
create unique index corporate_ticket_import_time on public.corporate_ticket_imports(hotel_id,report_as_of);
create table public.corporate_tickets(
 hotel_id uuid not null references public.hotels(id), reference_key text not null,
 reference text not null check(length(reference) between 1 and 100),
 center text not null default '', category text not null default '', subcategory text not null default '',
 location text not null default '', department text not null,
 description text not null default '', corporate_status text not null, priority text not null default '',
 created_date date, changed_date date, resolved_date date,
 lifecycle text not null check(lifecycle in ('OPEN','UNKNOWN','CLOSED_EXPLICIT','MISSING_REVIEW','CLOSED_CONFIRMED')),
 first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
 last_import_id uuid not null references public.corporate_ticket_imports(id),
 missing_since timestamptz, confirmed_at timestamptz, confirmed_by uuid,
 primary key(hotel_id,reference_key), check(reference_key=upper(btrim(reference)))
);
create index corporate_ticket_filters on public.corporate_tickets(hotel_id,department,created_date desc);
create index corporate_ticket_location on public.corporate_tickets(hotel_id,location,subcategory);
create index corporate_ticket_lifecycle on public.corporate_tickets(hotel_id,lifecycle);
create table public.corporate_ticket_events(
 id bigint generated always as identity primary key,
 hotel_id uuid not null, reference_key text not null, actor_id uuid not null,
 event_type text not null check(event_type in ('IMPORTED','UPDATED','REAPPEARED','MISSING_REVIEW','CLOSED_CONFIRMED')),
 occurred_at timestamptz not null default now(),
 import_id uuid references public.corporate_ticket_imports(id),
 previous_lifecycle text, new_lifecycle text not null, snapshot jsonb not null,
 foreign key(hotel_id,reference_key) references public.corporate_tickets(hotel_id,reference_key)
);
create index corporate_ticket_events_history on public.corporate_ticket_events(hotel_id,reference_key,occurred_at);
alter table public.corporate_tickets enable row level security;
alter table public.corporate_ticket_imports enable row level security;
alter table public.corporate_ticket_events enable row level security;
create function corporate_ticket_private.can_read(h uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.has_hotel_access(h)
 and (public.is_platform_admin() or public.has_hotel_permission(h,'maintenance.view'))
 and exists(select 1 from corporate_ticket_private.authorized_hotels a where a.hotel_id=h)
$$;
revoke all on function corporate_ticket_private.can_read(uuid) from public,anon,authenticated;
grant usage on schema corporate_ticket_private to authenticated;
grant execute on function corporate_ticket_private.can_read(uuid) to authenticated;
create policy corporate_tickets_read on public.corporate_tickets for select to authenticated using (corporate_ticket_private.can_read(hotel_id));
create policy corporate_ticket_imports_read on public.corporate_ticket_imports for select to authenticated using (corporate_ticket_private.can_read(hotel_id) and public.is_platform_admin());
create policy corporate_ticket_events_read on public.corporate_ticket_events for select to authenticated using (corporate_ticket_private.can_read(hotel_id));
revoke all on public.corporate_tickets,public.corporate_ticket_imports,public.corporate_ticket_events from public,anon,authenticated;
grant select on public.corporate_tickets,public.corporate_ticket_imports,public.corporate_ticket_events to authenticated;
create function corporate_ticket_private.import_report(h uuid, report_at timestamptz, report_scope text, records jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare batch uuid; item jsonb; k text; original text; state text; life text; old public.corporate_tickets%rowtype;
 has_old boolean; payload jsonb; seen text[]:=array[]::text[]; n int; approved_center text;
begin
 if auth.uid() is null or not public.is_platform_admin() or not corporate_ticket_private.can_read(h) then raise exception 'Importación no autorizada' using errcode='42501'; end if;
 select source_center into approved_center from corporate_ticket_private.authorized_hotels where hotel_id=h for update;
 if not found then raise exception 'Importación deshabilitada' using errcode='42501'; end if;
 if report_scope is null or report_scope not in ('PARTIAL','ALL_OPEN') or report_at is null or report_at>now() then raise exception 'Fecha o alcance de informe no válidos'; end if;
 if records is null or jsonb_typeof(records)<>'array' then raise exception 'Se requiere una lista de registros'; end if;
 n:=jsonb_array_length(records);
 if n<1 or n>20000 or pg_column_size(records)>20000000 then raise exception 'Tamaño de importación no válido'; end if;
 if exists(select 1 from public.corporate_ticket_imports b where b.hotel_id=h and b.report_as_of>=report_at) then raise exception 'El informe no es posterior a la última importación'; end if;
 insert into public.corporate_ticket_imports(hotel_id,actor_id,report_as_of,scope,row_count) values(h,auth.uid(),report_at,report_scope,n) returning id into batch;
 for item in select value from jsonb_array_elements(records) loop
  if jsonb_typeof(item)<>'object' then raise exception 'Registro no válido'; end if;
  if exists(select 1 from jsonb_object_keys(item) x where x not in ('reference','center','category','subcategory','location','department','description','status','priority','date','changed','resolved')) then raise exception 'Columnas no autorizadas'; end if;
  if exists(select 1 from jsonb_each(item) e where jsonb_typeof(e.value) not in ('string','null')) then raise exception 'Campos no válidos'; end if;
  if item::text ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' then raise exception 'El informe contiene correos electrónicos'; end if;
  if lower(btrim(coalesce(item->>'center','')))<>lower(btrim(approved_center)) then raise exception 'El centro del informe no corresponde al centro autorizado'; end if;
  original:=btrim(coalesce(item->>'reference','')); k:=upper(original);
  if length(original)<1 or length(original)>100 or k=any(seen) then raise exception 'Referencia vacía o duplicada'; end if;
  seen:=array_append(seen,k);
  if coalesce(item->>'department','') not in ('Pisos','Supervisión de Pisos','Recepción','Dirección','Control de calidad','Cocina','Restauración','Spa','Mantenimiento','Otros','Sin identificar') then raise exception 'Departamento no reconocido'; end if;
  if length(coalesce(item->>'description',''))>4000 or exists(select 1 from jsonb_each_text(item) e where e.key<>'description' and length(e.value)>300) then raise exception 'Campo demasiado largo'; end if;
  state:=btrim(coalesce(item->>'status',''));
  if state='' or lower(state)='sin estado' then life:='UNKNOWN';
  elsif lower(state) in ('cerrado','cerrada','closed','finalizado','finalizada','resuelto','resuelta') then life:='CLOSED_EXPLICIT'; else life:='OPEN'; end if;
  select * into old from public.corporate_tickets where hotel_id=h and reference_key=k;
  has_old:=found;
  payload:=jsonb_build_object('reference',original,'center',coalesce(item->>'center',''),'category',coalesce(item->>'category',''),'subcategory',coalesce(item->>'subcategory',''),'location',coalesce(item->>'location',''),'department',item->>'department','description',coalesce(item->>'description',''),'status',state,'priority',coalesce(item->>'priority',''),'date',nullif(item->>'date',''),'changed',nullif(item->>'changed',''),'resolved',nullif(item->>'resolved',''));
  insert into public.corporate_tickets(hotel_id,reference_key,reference,center,category,subcategory,location,department,description,corporate_status,priority,created_date,changed_date,resolved_date,lifecycle,last_import_id)
  values(h,k,original,payload->>'center',payload->>'category',payload->>'subcategory',payload->>'location',payload->>'department',payload->>'description',state,payload->>'priority',(payload->>'date')::date,(payload->>'changed')::date,(payload->>'resolved')::date,life,batch)
  on conflict(hotel_id,reference_key) do update set reference=excluded.reference,center=excluded.center,category=excluded.category,subcategory=excluded.subcategory,location=excluded.location,department=excluded.department,description=excluded.description,corporate_status=excluded.corporate_status,priority=excluded.priority,created_date=excluded.created_date,changed_date=excluded.changed_date,resolved_date=excluded.resolved_date,lifecycle=excluded.lifecycle,last_seen=now(),last_import_id=batch,missing_since=null,confirmed_at=null,confirmed_by=null;
  if not has_old or old.lifecycle is distinct from life or jsonb_build_object('reference',old.reference,'center',old.center,'category',old.category,'subcategory',old.subcategory,'location',old.location,'department',old.department,'description',old.description,'status',old.corporate_status,'priority',old.priority,'date',old.created_date,'changed',old.changed_date,'resolved',old.resolved_date) is distinct from payload then
   insert into public.corporate_ticket_events(hotel_id,reference_key,event_type,import_id,actor_id,previous_lifecycle,new_lifecycle,snapshot)
   values(h,k,case when not has_old then 'IMPORTED' when old.lifecycle in ('MISSING_REVIEW','CLOSED_CONFIRMED','CLOSED_EXPLICIT') and life='OPEN' then 'REAPPEARED' else 'UPDATED' end,batch,auth.uid(),old.lifecycle,life,payload);
  end if;
 end loop;
 if report_scope='ALL_OPEN' then
  with missing as (
   update public.corporate_tickets t set lifecycle='MISSING_REVIEW',missing_since=report_at
   where t.hotel_id=h and t.lifecycle='OPEN' and not(t.reference_key=any(seen)) returning t.reference_key,t.reference,t.location,t.subcategory
  )
  insert into public.corporate_ticket_events(hotel_id,reference_key,event_type,import_id,actor_id,previous_lifecycle,new_lifecycle,snapshot)
  select h,m.reference_key,'MISSING_REVIEW',batch,auth.uid(),'OPEN','MISSING_REVIEW',jsonb_build_object('reference',m.reference,'location',m.location,'subcategory',m.subcategory) from missing m;
 end if;
 return batch;
end $$;
revoke all on function corporate_ticket_private.import_report(uuid,timestamptz,text,jsonb) from public,anon,authenticated;
grant execute on function corporate_ticket_private.import_report(uuid,timestamptz,text,jsonb) to authenticated;
create function public.corporate_import_report(target_hotel_id uuid,report_at timestamptz,report_scope text,records jsonb)
returns uuid language sql security invoker set search_path='' as $$ select corporate_ticket_private.import_report(target_hotel_id,report_at,report_scope,records) $$;
revoke all on function public.corporate_import_report(uuid,timestamptz,text,jsonb) from public,anon,authenticated;
grant execute on function public.corporate_import_report(uuid,timestamptz,text,jsonb) to authenticated;
create function corporate_ticket_private.confirm_missing(h uuid,keys text[]) returns int language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if auth.uid() is null or not public.is_platform_admin() or not corporate_ticket_private.can_read(h) then raise exception 'No autorizado' using errcode='42501'; end if;
 perform 1 from corporate_ticket_private.authorized_hotels where hotel_id=h for update;
 if not found then raise exception 'No autorizado' using errcode='42501'; end if;
 if keys is null or cardinality(keys)<1 or cardinality(keys)>20000 then raise exception 'Selección no válida'; end if;
 with confirmed as (
  update public.corporate_tickets set lifecycle='CLOSED_CONFIRMED',confirmed_at=now(),confirmed_by=auth.uid()
  where hotel_id=h and reference_key=any(keys) and lifecycle='MISSING_REVIEW' returning reference_key,reference,location,subcategory
 )
 insert into public.corporate_ticket_events(hotel_id,reference_key,event_type,actor_id,previous_lifecycle,new_lifecycle,snapshot)
 select h,c.reference_key,'CLOSED_CONFIRMED',auth.uid(),'MISSING_REVIEW','CLOSED_CONFIRMED',jsonb_build_object('reference',c.reference,'location',c.location,'subcategory',c.subcategory) from confirmed c;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function corporate_ticket_private.confirm_missing(uuid,text[]) from public,anon,authenticated;
grant execute on function corporate_ticket_private.confirm_missing(uuid,text[]) to authenticated;
create function public.corporate_confirm_missing(target_hotel_id uuid,reference_keys text[]) returns int language sql security invoker set search_path='' as $$ select corporate_ticket_private.confirm_missing(target_hotel_id,reference_keys) $$;
revoke all on function public.corporate_confirm_missing(uuid,text[]) from public,anon,authenticated;
grant execute on function public.corporate_confirm_missing(uuid,text[]) to authenticated;

-- The client cannot enable storage; only a separate authorized administrative change can do so.
create function public.corporate_ticket_storage_enabled(target_hotel_id uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select public.is_platform_admin() and corporate_ticket_private.can_read(target_hotel_id)
$$;
revoke all on function public.corporate_ticket_storage_enabled(uuid) from public,anon,authenticated;
grant execute on function public.corporate_ticket_storage_enabled(uuid) to authenticated;

create function public.corporate_ticket_filter_options(target_hotel_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object(
 'status',coalesce((select jsonb_agg(distinct corporate_status order by corporate_status) from public.corporate_tickets where hotel_id=target_hotel_id),'[]'::jsonb),
 'priority',coalesce((select jsonb_agg(distinct priority order by priority) from public.corporate_tickets where hotel_id=target_hotel_id and priority<>''),'[]'::jsonb))
$$;
revoke all on function public.corporate_ticket_filter_options(uuid) from public,anon,authenticated;
grant execute on function public.corporate_ticket_filter_options(uuid) to authenticated;
