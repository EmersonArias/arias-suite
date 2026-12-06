import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const {PGlite}=await import(pathToFileURL(path.join(process.env.PGLITE_TEST_DIR,'node_modules','@electric-sql','pglite','dist','index.js')).href)
const db=new PGlite()
const hotel='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002',terminal='20000000-0000-0000-0000-000000000001',normal='20000000-0000-0000-0000-000000000002',admin='20000000-0000-0000-0000-000000000003',tenant='30000000-0000-0000-0000-000000000001',contract='40000000-0000-0000-0000-000000000001',staff='50000000-0000-0000-0000-000000000001',staff2='50000000-0000-0000-0000-000000000002'
try{
 await db.exec("create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$; grant usage on schema auth to authenticated; grant execute on all functions in schema auth to authenticated; create table public.roles(id uuid primary key default gen_random_uuid(),code text unique,name text,description text,active boolean); create table public.profiles(id uuid primary key,active boolean,account_status text); create table public.hotels(id uuid primary key,tenant_id uuid,active boolean); create table public.user_hotel_roles(user_id uuid,hotel_id uuid,role_id uuid,active boolean); create table public.user_hotel_context(user_id uuid,hotel_id uuid); create table public.tenant_contract_hotels(hotel_id uuid,contract_id uuid,active boolean); create table public.tenant_contracts(id uuid,tenant_id uuid,status text,start_date date,end_date date); create table public.staff_operators(id uuid,hotel_id uuid,display_name text,active boolean); create table public.staff_schedule_entries(operator_id uuid,hotel_id uuid,work_date date,state text,start_time time,end_time time,justification text); create table public.platform_admins(user_id uuid,active boolean); create function public.is_platform_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.platform_admins where user_id=auth.uid() and active) $$; create table public.workshop_board_entries(hotel_id uuid,title text); create table public.workshop_log_entries(hotel_id uuid,title text); create table public.technical_book_templates(title text); create table public.existing_sensitive(hotel_id uuid,title text); alter table public.workshop_board_entries enable row level security; alter table public.workshop_log_entries enable row level security; alter table public.technical_book_templates enable row level security; alter table public.existing_sensitive enable row level security; alter table public.staff_schedule_entries enable row level security; grant select on public.workshop_board_entries,public.workshop_log_entries,public.technical_book_templates,public.existing_sensitive,public.staff_schedule_entries to authenticated; grant insert,update on public.workshop_board_entries,public.workshop_log_entries to authenticated; create policy templates on public.technical_book_templates for select to authenticated using(true);")
 await db.exec(await fs.readFile('supabase/migrations/20261206163731_workshop_terminal_reader.sql','utf8'))
 await db.exec("create policy sensitive on public.existing_sensitive for select to authenticated using(public.has_hotel_access(hotel_id)); create policy staff_sensitive on public.staff_schedule_entries for select to authenticated using(public.has_hotel_access(hotel_id)); create policy board_admin on public.workshop_board_entries for all to authenticated using(public.is_platform_admin() and public.has_hotel_access(hotel_id)) with check(public.is_platform_admin() and public.has_hotel_access(hotel_id));")
 await db.query('insert into public.hotels values($1,$3,true),($2,$3,true)',[hotel,other,tenant])
 await db.query("insert into public.tenant_contracts values($1,$2,'ACTIVE',null,null)",[contract,tenant])
 await db.query('insert into public.tenant_contract_hotels values($1,$3,true),($2,$3,true)',[hotel,other,contract])
 await db.query("insert into public.profiles values($1,true,'ACTIVE'),($2,true,'ACTIVE'),($3,true,'ACTIVE')",[terminal,normal,admin])
 await db.query("insert into public.user_hotel_context values($1,$4),($2,$4),($3,$4)",[terminal,normal,admin,hotel])
 await db.query('insert into public.platform_admins values($1,true)',[admin])
 await db.exec("insert into public.roles(code,name,active) values('TECHNICIAN','Technician',true)")
 await db.query("insert into public.user_hotel_roles select $1,$2,id,true from public.roles where code='TERMINAL_TALLER'",[terminal,hotel])
 await db.query("insert into public.user_hotel_roles select $1,$2,id,true from public.roles where code='TECHNICIAN'",[normal,hotel])
 await db.query("insert into public.staff_operators values($1,$3,'Worker 1',true),($2,$3,'Worker 2',true)",[staff,staff2,hotel])
 await db.query("insert into public.staff_schedule_entries values($1,$3,timezone('Europe/Madrid',now())::date,'SHIFT','07:00','15:00','private'),($2,$3,timezone('Europe/Madrid',now())::date,'MEDICAL_LEAVE',null,null,'private')",[staff,staff2,hotel])
 await db.query("insert into public.workshop_board_entries values($1,'Own board'),($2,'Other board')",[hotel,other])
 await db.query("insert into public.workshop_log_entries values($1,'Own log'),($2,'Other log')",[hotel,other])
 await db.query("insert into public.existing_sensitive values($1,'Private')",[hotel])
 await db.exec("insert into public.technical_book_templates values('template')")
 async function login(id){await db.exec('reset role');await db.query("select set_config('app.uid',$1,false)",[id]);await db.exec('set role authenticated')}
 const one=async(s,args=[])=>Object.values((await db.query(s,args)).rows[0])[0]
 await login(terminal)
 assert.equal(await one('select public.workshop_terminal_mode()'),true)
 assert.equal(await one('select public.workshop_terminal_access($1)',[hotel]),true)
 assert.equal(await one('select public.workshop_terminal_access($1)',[other]),false)
 assert.equal(await one('select public.has_hotel_access($1)',[hotel]),false)
 assert.equal(await one('select count(*)::int from public.existing_sensitive'),0)
 assert.equal(await one('select count(*)::int from public.staff_schedule_entries'),0)
 assert.equal(await one('select count(*)::int from public.technical_book_templates'),0)
 assert.deepEqual((await db.query('select title from public.workshop_board_entries')).rows,[{title:'Own board'}])
 assert.deepEqual((await db.query('select title from public.workshop_log_entries')).rows,[{title:'Own log'}])
 await assert.rejects(db.query("insert into public.workshop_board_entries values($1,'Not allowed')",[hotel]),/row-level security/)
 assert.equal((await db.query("update public.workshop_board_entries set title='not allowed' returning title")).rows.length,0)
 const rows=(await db.query('select * from public.workshop_terminal_today($1)',[hotel])).rows
 assert.equal(rows.length,2);assert.equal(rows[0].start_time,'07:00:00');assert.equal(rows[1].state,'OTHER');assert.equal(rows[1].start_time,null);assert.ok(!('justification' in rows[0]))
 assert.equal((await db.query('select * from public.workshop_terminal_today($1)',[other])).rows.length,0)
 await login(normal);assert.equal(await one('select public.workshop_terminal_mode()'),false);assert.equal(await one('select public.has_hotel_access($1)',[hotel]),true);assert.equal(await one('select count(*)::int from public.existing_sensitive'),1);assert.equal(await one('select count(*)::int from public.technical_book_templates'),1)
 await login(admin);assert.equal(await one('select public.has_hotel_access($1)',[hotel]),true);assert.equal(await one('select public.workshop_terminal_mode()'),false)
 await db.exec("reset role; update public.roles set active=false where code='TERMINAL_TALLER'")
 await login(terminal);assert.equal(await one('select public.workshop_terminal_access($1)',[hotel]),false);assert.equal(await one('select public.has_hotel_access($1)',[hotel]),false);assert.equal(await one('select count(*)::int from public.workshop_board_entries'),0)
 await db.exec('reset role; set role anon')
 await assert.rejects(db.query('select public.workshop_terminal_today($1)',[hotel]),/permission denied/)
 console.log('PASS: terminal-only access, same hotel, current shifts with medical reason masked, no general data, no writes, no access after disable, existing technician/admin access preserved.')
}finally{await db.close()}
