import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const dir=process.env.PGLITE_TEST_DIR
if(!dir)throw Error('Use an isolated PGlite test environment')
const {PGlite}=await import(pathToFileURL(path.join(dir,'node_modules','@electric-sql','pglite','dist','index.js')).href)
const db=new PGlite()
const hotel='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002',admin='20000000-0000-0000-0000-000000000001',worker='20000000-0000-0000-0000-000000000002',staff='30000000-0000-0000-0000-000000000001',otherStaff='30000000-0000-0000-0000-000000000002'
try{
 await db.exec("create role anon; create role authenticated; create schema auth; create table public.hotels(id uuid primary key); create table public.staff_operators(id uuid primary key,hotel_id uuid references public.hotels(id),active boolean not null); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$; create function public.has_hotel_permission(h uuid,p text) returns boolean language sql stable as $$ select h::text=current_setting('app.hotel',true) and p in ('maintenance.view','maintenance.create','maintenance.update') $$; create function public.is_platform_admin() returns boolean language sql stable as $$ select current_setting('app.admin',true)='1' $$; grant usage on schema auth to authenticated; grant execute on all functions in schema auth to authenticated; grant select on public.staff_operators to authenticated;")
 await db.query('insert into public.hotels values($1),($2)',[hotel,other])
 await db.query('insert into public.staff_operators values($1,$2,true),($3,$4,true)',[staff,hotel,otherStaff,other])
 await db.exec(await fs.readFile('supabase/migrations/20261206160015_workshop_board_cloud.sql','utf8'))
 async function login(id,active,isAdmin){await db.exec('reset role');await db.query("select set_config('app.uid',$1,false),set_config('app.hotel',$2,false),set_config('app.admin',$3,false)",[id,active,isAdmin?'1':'0']);await db.exec('set role authenticated')}
 const insert=(h,a,title='Technical test')=>db.query('insert into public.workshop_board_entries(hotel_id,title,assignee_id) values($1,$2,$3) returning id,created_by,updated_by,done,updated_at,completed_at',[h,title,a])
 await login(admin,hotel,true)
 const {id,created_by,updated_by,done,updated_at,completed_at}=(await insert(hotel,staff)).rows[0]
 assert.equal(created_by,admin);assert.equal(updated_by,admin);assert.equal(done,false);assert.equal(completed_at,null)
 await assert.rejects(insert(hotel,otherStaff),/Operario no disponible/)
 await assert.rejects(insert(other,null),/row-level security/)
 await assert.rejects(insert(hotel,null,'test@example.invalid'),/correo/)
 const result=await db.query('update public.workshop_board_entries set done=true where id=$1 and updated_at=$2 returning done,completed_at,updated_at',[id,updated_at])
 assert.equal(result.rows[0].done,true);assert.ok(result.rows[0].completed_at)
 assert.equal((await db.query('update public.workshop_board_entries set done=false where id=$1 and updated_at=$2 returning id',[id,updated_at])).rows.length,0)
 const reopened=(await db.query('update public.workshop_board_entries set done=false where id=$1 returning done,completed_at',[id])).rows[0]
 assert.equal(reopened.done,false);assert.equal(reopened.completed_at,null)
 await assert.rejects(db.exec("delete from public.workshop_board_entries"),/permission denied/)
 await assert.rejects(db.query('update public.workshop_board_entries set hotel_id=$1',[other]),/permission denied/)
 await login(worker,hotel,false)
 assert.equal((await db.query('select count(*)::int as n from public.workshop_board_entries')).rows[0].n,0)
 await assert.rejects(insert(hotel,null),/row-level security/)
 await login(admin,other,true)
 assert.equal((await db.query('select count(*)::int as n from public.workshop_board_entries')).rows[0].n,0)
 await db.exec('reset role; set role anon')
 await assert.rejects(db.exec('select * from public.workshop_board_entries'),/permission denied/)
 console.log('PASS: hotel isolation, admin-only access, attribution, cross-hotel assignment, completion and reopening, optimistic concurrency, no deletion, email guard, anonymous denial.')
}finally{await db.close()}
