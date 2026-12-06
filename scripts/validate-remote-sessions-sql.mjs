import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const require=createRequire(resolve(process.env.PGLITE_TEST_DIR||'.','package.json'))
const {PGlite}=await import(pathToFileURL(require.resolve('@electric-sql/pglite')).href)
const db=new PGlite()
const admin='10000000-0000-4000-8000-000000000001',worker='10000000-0000-4000-8000-000000000002'
const a='20000000-0000-4000-8000-000000000001',w1='20000000-0000-4000-8000-000000000002',w2='20000000-0000-4000-8000-000000000003'
async function rows(sql,params=[]){return (await db.query(sql,params)).rows}
async function identity(user,id){await db.exec('reset role');await rows("select set_config('test.uid',$1,false),set_config('test.session',$2,false)",[user,id]);await db.exec('set role authenticated')}
try{
 await db.exec(`create role anon;create role authenticated;create role service_role;create role authenticator;
 create schema auth;grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $mock$ select nullif(current_setting('test.uid',true),'')::uuid $mock$;
 create function auth.jwt() returns jsonb language sql stable as $mock$ select jsonb_build_object('session_id',current_setting('test.session',true)) $mock$;
 create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz default now(),updated_at timestamptz,refreshed_at timestamp,user_agent text,not_after timestamptz);
 create function public.is_platform_admin() returns boolean language sql stable as $mock$ select auth.uid()='${admin}'::uuid $mock$;
 insert into auth.sessions(id,user_id) values('${a}','${admin}'),('${w1}','${worker}'),('${w2}','${worker}');`)
 await db.exec(await readFile(new URL('../supabase/migrations/20261206131828_arias_remote_session_control.sql',import.meta.url),'utf8'))
 await identity(worker,w1)
 assert.equal((await rows('select public.arias_current_session_valid() as valid'))[0].valid,true)
 await assert.rejects(rows('select * from public.arias_admin_sessions($1)',[worker]))
 await assert.rejects(rows('select public.arias_admin_revoke_session($1)',[w2]))
 await identity(admin,a)
 assert.equal((await rows('select * from public.arias_admin_sessions($1)',[worker])).length,2)
 await assert.rejects(rows('select public.arias_admin_revoke_session($1)',[a]))
 assert.equal((await rows('select public.arias_admin_revoke_session($1) as ok',[w1]))[0].ok,true)
 await identity(worker,w1)
 assert.equal((await rows('select public.arias_current_session_valid() as valid'))[0].valid,false)
 await rows("select set_config('request.path','/rest/v1/test',false)")
 await assert.rejects(rows('select arias_session_private.require_valid_session()'),e=>e.code==='PT401')
 await rows("select set_config('request.path','/rpc/arias_current_session_valid',false)")
 await rows('select arias_session_private.require_valid_session()')
 await identity(worker,w2)
 assert.equal((await rows('select public.arias_current_session_valid() as valid'))[0].valid,true)
 await rows("select set_config('request.path','/rest/v1/test',false)")
 await rows('select arias_session_private.require_valid_session()')
 console.log('PASS: admin authorization, per-session revocation, server guard, unaffected second session')
}finally{await db.close()}
