-- Draft: revoke Arias Suite access by verified JWT session ID.
-- Does not manipulate auth.sessions or store bearer/refresh tokens.
-- Do not apply to production until all API and storage paths are reviewed.
begin;
create schema if not exists arias_session_private;
revoke all on schema arias_session_private from public,anon,authenticated;
grant usage on schema arias_session_private to authenticated,anon;
create table arias_session_private.revocations (
 session_id uuid primary key,
 user_id uuid not null,
 revoked_by uuid not null,
 revoked_at timestamptz not null default now()
);
alter table arias_session_private.revocations enable row level security;
revoke all on arias_session_private.revocations from public,anon,authenticated;
create function arias_session_private.current_session_valid()
returns boolean language sql stable security definer set search_path=pg_catalog,public as $session$
 select auth.uid() is not null
 and exists(select 1 from auth.sessions s where s.id::text=auth.jwt()->>'session_id' and s.user_id=auth.uid() and (s.not_after is null or s.not_after>now()))
 and not exists(select 1 from arias_session_private.revocations r where r.session_id::text=auth.jwt()->>'session_id')
$session$;
revoke all on function arias_session_private.current_session_valid() from public,anon,authenticated;
grant execute on function arias_session_private.current_session_valid() to authenticated;
create function public.arias_current_session_valid()
returns boolean language sql stable security invoker set search_path=pg_catalog,public as $session$
 select arias_session_private.current_session_valid()
$session$;
revoke all on function public.arias_current_session_valid() from public,anon,authenticated;
grant execute on function public.arias_current_session_valid() to authenticated;
create function arias_session_private.admin_sessions(target_user_id uuid)
returns table(session_id uuid,user_id uuid,created_at timestamptz,last_refresh timestamptz,user_agent text,revoked_at timestamptz,current_session boolean)
language plpgsql stable security definer set search_path=pg_catalog,public as $session$
begin
 if not arias_session_private.current_session_valid() or not public.is_platform_admin() then raise exception 'Access denied' using errcode='42501'; end if;
 return query select s.id,s.user_id,s.created_at,coalesce(s.refreshed_at at time zone 'UTC',s.updated_at,s.created_at),s.user_agent,r.revoked_at,s.id::text=auth.jwt()->>'session_id'
 from auth.sessions s left join arias_session_private.revocations r on r.session_id=s.id
 where s.user_id=target_user_id order by s.created_at desc limit 200;
end
$session$;
revoke all on function arias_session_private.admin_sessions(uuid) from public,anon,authenticated;
grant execute on function arias_session_private.admin_sessions(uuid) to authenticated;
create function public.arias_admin_sessions(target_user_id uuid)
returns table(session_id uuid,user_id uuid,created_at timestamptz,last_refresh timestamptz,user_agent text,revoked_at timestamptz,current_session boolean)
language sql stable security invoker set search_path=pg_catalog,public as $session$
 select * from arias_session_private.admin_sessions(target_user_id)
$session$;
revoke all on function public.arias_admin_sessions(uuid) from public,anon,authenticated;
grant execute on function public.arias_admin_sessions(uuid) to authenticated;
create function arias_session_private.revoke_session(target_session_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog,public as $session$
declare target_user uuid;
begin
 if not arias_session_private.current_session_valid() or not public.is_platform_admin() then raise exception 'Access denied' using errcode='42501'; end if;
 if target_session_id::text=auth.jwt()->>'session_id' then raise exception 'Use local sign out for current session'; end if;
 select s.user_id into target_user from auth.sessions s where s.id=target_session_id;
 if target_user is null then return false; end if;
 insert into arias_session_private.revocations(session_id,user_id,revoked_by)
 values(target_session_id,target_user,auth.uid()) on conflict(session_id) do nothing;
 return true;
end
$session$;
revoke all on function arias_session_private.revoke_session(uuid) from public,anon,authenticated;
grant execute on function arias_session_private.revoke_session(uuid) to authenticated;
create function public.arias_admin_revoke_session(target_session_id uuid)
returns boolean language sql security invoker set search_path=pg_catalog,public as $session$
 select arias_session_private.revoke_session(target_session_id)
$session$;
revoke all on function public.arias_admin_revoke_session(uuid) from public,anon,authenticated;
grant execute on function public.arias_admin_revoke_session(uuid) to authenticated;

-- PostgREST request gate; existing policies still apply. The session-status RPC
-- is exempt solely so a revoked browser can detect the result and clear itself.
create function arias_session_private.require_valid_session()
returns void language plpgsql security invoker set search_path=pg_catalog,public as $session$
begin
 if current_user='authenticated' and auth.uid() is not null
 and coalesce(current_setting('request.path',true),'') <> '/rpc/arias_current_session_valid'
 and not arias_session_private.current_session_valid() then
  raise exception 'ARIAS_SESSION_REVOKED' using errcode='PT401';
 end if;
end
$session$;
revoke all on function arias_session_private.require_valid_session() from public,anon,authenticated;
grant execute on function arias_session_private.require_valid_session() to anon,authenticated,service_role;
grant usage on schema arias_session_private to service_role;
-- Do not replace an existing hook silently.
do $guard$
begin
 if exists(select 1 from pg_db_role_setting s where s.setrole=(select oid from pg_roles where rolname='authenticator') and exists(select 1 from unnest(s.setconfig) c where c like 'pgrst.db_pre_request=%')) then
  raise exception 'Existing PostgREST pre-request hook must be composed manually';
 end if;
end
$guard$;
alter role authenticator set pgrst.db_pre_request = 'arias_session_private.require_valid_session';
notify pgrst, 'reload config';
commit;
