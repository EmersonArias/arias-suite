import fs from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const dir=process.env.PGLITE_TEST_DIR
if(!dir)throw Error('PGLITE_TEST_DIR required; this test is isolated and must never target production')
const {PGlite}=await import(pathToFileURL(path.join(dir,'node_modules','@electric-sql','pglite','dist','index.js')).href)
const db=new PGlite()
const hotel='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002',admin='20000000-0000-0000-0000-000000000001',worker='20000000-0000-0000-0000-000000000002'
try{
 await db.exec("create role anon; create role authenticated; create schema auth; create table public.hotels(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$; create function public.has_hotel_access(h uuid) returns boolean language sql stable as $$ select h::text=current_setting('app.hotel',true) $$; create function public.is_platform_admin() returns boolean language sql stable as $$ select current_setting('app.admin',true)='1' $$; create function public.has_hotel_permission(h uuid,p text) returns boolean language sql stable as $$ select public.has_hotel_access(h) and p='maintenance.view' $$; grant usage on schema auth to authenticated; grant execute on all functions in schema auth to authenticated;")
 await db.query('insert into public.hotels values($1),($2)',[hotel,other])
 await db.exec(await fs.readFile('supabase/migrations/20261206145830_corporate_ticket_history.sql','utf8'))
 async function login(id,active,isAdmin){await db.exec('reset role');await db.query("select set_config('app.uid',$1,false),set_config('app.hotel',$2,false),set_config('app.admin',$3,false)",[id,active,isAdmin?'1':'0']);await db.exec('set role authenticated')}
 const record=(reference,status='Pendiente')=>({reference,center:'Centro de prueba aislado',category:'',subcategory:'0101',location:'',department:'Pisos',description:'',status,priority:'',date:'2020-01-01',changed:'',resolved:''})
 const imp=(h,at,scope,rows)=>db.query('select public.corporate_import_report($1,$2,$3,$4::jsonb)',[h,at,scope,JSON.stringify(rows)])
 await login(admin,hotel,true)
 await assert.rejects(imp(hotel,'2020-01-02T10:00:00Z','PARTIAL',[record('TEST-1')]),/no autorizada/i)
 assert.equal((await db.query('select count(*)::int as n from public.corporate_tickets')).rows[0].n,0)
 await db.exec('reset role')
 await db.query('insert into corporate_ticket_private.authorized_hotels(hotel_id,approval_reference,source_center) values($1,$2,$3)',[hotel,'isolated automated test only','Centro de prueba aislado'])
 await login(admin,hotel,true)
 await assert.rejects(imp(other,'2020-01-02T10:00:00Z','PARTIAL',[record('TEST-1')]),/no autorizada/i)
 await assert.rejects(imp(hotel,'2020-01-02T10:00:00Z','PARTIAL',[{...record('TEST-1'),center:'Otro centro'}]),/centro autorizado/)
 await imp(hotel,'2020-01-02T10:00:00Z','PARTIAL',[record('TEST-1'),record('TEST-2')])
 await imp(hotel,'2020-01-03T10:00:00Z','PARTIAL',[record('TEST-1','En curso')])
 assert.equal((await db.query("select lifecycle from public.corporate_tickets where reference='TEST-2'")).rows[0].lifecycle,'OPEN')
 await imp(hotel,'2020-01-04T10:00:00Z','ALL_OPEN',[record('TEST-1','En curso')])
 assert.equal((await db.query("select lifecycle from public.corporate_tickets where reference='TEST-2'")).rows[0].lifecycle,'MISSING_REVIEW')
 await db.query('select public.corporate_confirm_missing($1,$2::text[])',[hotel,['TEST-2']])
 assert.equal((await db.query("select lifecycle from public.corporate_tickets where reference='TEST-2'")).rows[0].lifecycle,'CLOSED_CONFIRMED')
 await imp(hotel,'2020-01-05T10:00:00Z','PARTIAL',[record('TEST-2')])
 assert.equal((await db.query("select lifecycle from public.corporate_tickets where reference='TEST-2'")).rows[0].lifecycle,'OPEN')
 await assert.rejects(imp(hotel,'2020-01-06T10:00:00Z','PARTIAL',[{...record('TEST-3'),email:'example@example.invalid'}]),/Columnas no autorizadas/)
 assert.equal((await db.query('select count(*)::int as n from public.corporate_tickets')).rows[0].n,2)
 await assert.rejects(imp(hotel,'2020-01-06T10:00:00Z','PARTIAL',[{...record('TEST-3'),description:'example@example.invalid'}]),/correos electrónicos/)
 await assert.rejects(imp(hotel,'2020-01-04T10:00:00Z','PARTIAL',[record('TEST-3')]),/no es posterior/)
 await assert.rejects(db.exec("delete from public.corporate_tickets"),/permission denied/)
 await login(worker,hotel,false)
 assert.equal((await db.query('select count(*)::int as n from public.corporate_tickets')).rows[0].n,2)
 await assert.rejects(imp(hotel,'2020-01-06T10:00:00Z','PARTIAL',[record('TEST-3')]),/no autorizada/)
 await login(admin,other,true)
 assert.equal((await db.query('select count(*)::int as n from public.corporate_tickets')).rows[0].n,0)
 await db.exec('reset role')
 assert.equal((await db.query("select count(*)::int as n from public.corporate_ticket_events where reference_key='TEST-2'")).rows[0].n,4)
 console.log('PASS: activation gate, separation by hotel, permissions, partial/full imports, closing, reappearance, history, exclusion of emails and rollback.')
}finally{await db.close()}
