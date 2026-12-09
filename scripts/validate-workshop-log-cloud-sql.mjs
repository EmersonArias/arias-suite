import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const {PGlite}=await import(pathToFileURL(path.join(process.env.PGLITE_TEST_DIR,'node_modules','@electric-sql','pglite','dist','index.js')).href)
const db=new PGlite()
const hotel='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002',admin='20000000-0000-0000-0000-000000000001',staff='30000000-0000-0000-0000-000000000001',otherStaff='30000000-0000-0000-0000-000000000002'
try{
 await db.exec("create role anon; create role authenticated; create schema auth; create table public.hotels(id uuid primary key); create table public.staff_operators(id uuid primary key,hotel_id uuid references public.hotels(id),active boolean not null); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$; create function public.has_hotel_permission(h uuid,p text) returns boolean language sql stable as $$ select h::text=current_setting('app.hotel',true) $$; create function public.is_platform_admin() returns boolean language sql stable as $$ select current_setting('app.admin',true)='1' $$; grant usage on schema auth to authenticated; grant execute on all functions in schema auth to authenticated; grant select on public.staff_operators to authenticated;")
 await db.query('insert into public.hotels values($1),($2)',[hotel,other])
 await db.query('insert into public.staff_operators values($1,$2,true),($3,$4,true)',[staff,hotel,otherStaff,other])
 await db.exec(await fs.readFile('supabase/migrations/20261206162428_workshop_log_cloud.sql','utf8'))
 async function login(h,isAdmin){await db.exec('reset role');await db.query("select set_config('app.uid',$1,false),set_config('app.hotel',$2,false),set_config('app.admin',$3,false)",[admin,h,isAdmin?'1':'0']);await db.exec('set role authenticated')}
 const insert=(h,a,title='Test')=>db.query('insert into public.workshop_log_entries(hotel_id,title,recipient_id) values($1,$2,$3) returning id,created_by',[h,title,a])
 await login(hotel,true)
 assert.equal((await insert(hotel,staff)).rows[0].created_by,admin)
 await assert.rejects(insert(hotel,otherStaff),/Operario no disponible/)
 await assert.rejects(insert(other,null),/row-level security/)
 await assert.rejects(insert(hotel,null,'test@example.invalid'),/correo/)
 await assert.rejects(db.exec("delete from public.workshop_log_entries"),/permission denied/)
 await assert.rejects(db.exec("update public.workshop_log_entries set title='x'"),/permission denied/)
 await login(other,true)
 assert.equal((await db.query('select count(*)::int as n from public.workshop_log_entries')).rows[0].n,0)
 await login(hotel,false)
 assert.equal((await db.query('select count(*)::int as n from public.workshop_log_entries')).rows[0].n,0)
 await db.exec('reset role; set role anon')
 await assert.rejects(db.exec('select * from public.workshop_log_entries'),/permission denied/)
 console.log('PASS: log insert, attribution, recipient scope, hotel separation, admin-only, immutable history, no anonymous reads.')
}finally{await db.close()}
