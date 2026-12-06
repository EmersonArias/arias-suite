import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const require=createRequire(resolve(process.env.PGLITE_TEST_DIR||'.','package.json'))
const {PGlite}=await import(pathToFileURL(require.resolve('@electric-sql/pglite')).href)
const db=new PGlite()
const admin='10000000-0000-4000-8000-000000000001',terminal='10000000-0000-4000-8000-000000000002',worker='10000000-0000-4000-8000-000000000003',other='10000000-0000-4000-8000-000000000004'
const h1='20000000-0000-4000-8000-000000000001',h2='20000000-0000-4000-8000-000000000002'
const op1='30000000-0000-4000-8000-000000000001',op2='30000000-0000-4000-8000-000000000002',op3='30000000-0000-4000-8000-000000000003'
const role='40000000-0000-4000-8000-000000000001'
async function rows(sql,params=[]){return (await db.query(sql,params)).rows}
async function identity(user){await db.exec('reset role');await rows("select set_config('test.uid',$1,false)",[user]);await db.exec('set role authenticated')}
async function post(hotel,actor,pin,recipient=null,pinned=false){return (await rows("select public.workshop_post_message($1,'Revisar habitación','CRITICAL','1405',$2,$3,$4,$5) as result",[hotel,recipient,actor,pin,pinned]))[0].result}
try{
 await db.exec(`create role anon;create role authenticated;
 create schema auth;grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql stable as $mock$ select nullif(current_setting('test.uid',true),'')::uuid $mock$;
 create table auth.users(id uuid primary key);
 create table public.hotels(id uuid primary key);
 create table public.staff_operators(id uuid primary key,hotel_id uuid,display_name text,active boolean);
 create table public.profiles(id uuid primary key,full_name text,login_identifier text,active boolean);
 create table public.roles(id uuid primary key,code text,active boolean);
 create table public.user_hotel_roles(user_id uuid,hotel_id uuid,role_id uuid,active boolean);
 create table public.workshop_settings(hotel_id uuid primary key,enabled_modules text[] check(enabled_modules <@ array['board','tickets']::text[]));
 create schema workshop_private;grant usage on schema workshop_private to authenticated;
 create schema arias_session_private;
 create function arias_session_private.current_session_valid() returns boolean language sql stable as $mock$ select auth.uid() is not null $mock$;
 create function public.has_hotel_permission(target_hotel uuid,permission_code text) returns boolean language sql stable as $mock$
 select case when auth.uid()='${admin}' then target_hotel='${h1}' when auth.uid()='${terminal}' then target_hotel='${h1}' and permission_code='maintenance.view' when auth.uid()='${worker}' then target_hotel='${h1}' and permission_code in ('maintenance.view','maintenance.create') when auth.uid()='${other}' then target_hotel='${h2}' else false end $mock$;
 -- Test doubles only: PGlite environment lacks pgcrypto. Production SQL uses bcrypt.
 create schema extensions;
 create function extensions.gen_salt(text,integer) returns text language sql as $mock$ select 'test-salt'::text $mock$;
 create function extensions.crypt(text,text) returns text language sql as $mock$ select 'test-salt:'||md5($1) $mock$;
 insert into auth.users values('${admin}'),('${terminal}'),('${worker}'),('${other}');
 insert into public.hotels values('${h1}'),('${h2}');
 insert into public.staff_operators values('${op1}','${h1}','Antonio',true),('${op2}','${h1}','Miguel',true),('${op3}','${h2}','Otro',true);
 insert into public.profiles values('${admin}','Emerson','ADMIN',true),('${worker}','Diego','DIEGO',true);
 insert into public.roles values('${role}','TERMINAL_TALLER',true);
 insert into public.user_hotel_roles values('${terminal}','${h1}','${role}',true);
 `)
 await db.exec(await readFile(new URL('../supabase/migrations/20261206133103_workshop_messages_pin.sql',import.meta.url),'utf8'))
 await identity(admin)
 assert.equal((await rows('select public.workshop_set_operator_pin($1,$2,$3) as ok',[h1,op1,'1234']))[0].ok,true)
 await assert.rejects(rows('select public.workshop_set_operator_pin($1,$2,$3)',[h1,op1,'12345']))
 await assert.rejects(rows('select public.workshop_set_operator_pin($1,$2,$3)',[h1,op3,'1234']))
 assert.equal(await post(h1,null,null,op2,true),'OK')
 await identity(terminal)
 assert.equal((await rows('select public.workshop_is_terminal($1) as terminal',[h1]))[0].terminal,true)
 await assert.rejects(rows('select public.workshop_set_operator_pin($1,$2,$3)',[h1,op1,'4321']))
 await assert.rejects(rows('select pin_hash from workshop_private.operator_pins'))
 await assert.rejects(rows("insert into public.workshop_messages(hotel_id,author_user_id,author_name,body) values($1,$2,'Falso','Prueba')",[h1,terminal]))
 assert.equal(await post(h1,op1,'1234',op2),'OK')
 assert.equal(await post(h1,op1,'1234',op3),'INVALID')
 assert.equal(await post(h1,op1,'1234',op2,true),'INVALID')
 await assert.rejects(post(h2,op3,'1234'))
 const messages=await rows('select author_name,author_operator_id,recipient_name,pinned from public.workshop_messages order by created_at')
 assert.equal(messages.length,2)
 assert.equal(messages[1].author_name,'Antonio')
 assert.equal(messages[1].author_operator_id,op1)
 assert.equal(messages[1].recipient_name,'Miguel')
 for(let i=0;i<4;i++)assert.equal(await post(h1,op1,'9999'),'BAD_PIN')
 assert.equal(await post(h1,op2,'9999'),'LOCKED')
 assert.equal(await post(h1,op1,'1234'),'LOCKED')
 await identity(worker)
 assert.equal(await post(h1,null,null),'OK')
 await assert.rejects(post(h1,op1,'1234'))
 await identity(other)
 assert.equal((await rows('select id from public.workshop_messages')).length,0)
 console.log('PASS: messages, real author, four digits, direct-write denial, cross-hotel isolation, rate limit, administrator-only PIN management. Crypto mocked, actual bcrypt not tested.')
}finally{await db.close()}
