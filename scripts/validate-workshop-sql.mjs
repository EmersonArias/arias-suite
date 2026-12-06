import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const require = createRequire(resolve(process.env.PGLITE_TEST_DIR || '.', 'package.json'))
const { PGlite } = await import(pathToFileURL(require.resolve('@electric-sql/pglite')).href)
const db = new PGlite()
const u1='10000000-0000-4000-8000-000000000001',u2='10000000-0000-4000-8000-000000000002',u3='10000000-0000-4000-8000-000000000003'
const h1='20000000-0000-4000-8000-000000000001',h2='20000000-0000-4000-8000-000000000002'
const req='30000000-0000-4000-8000-000000000001'
async function identity(id){await db.exec('reset role');await db.query("select set_config('test.uid',$1,false)",[id]);await db.exec('set role authenticated')}
async function rows(sql,params=[]){return (await db.query(sql,params)).rows}
async function deny(sql,params=[]){await assert.rejects(db.query(sql,params))}
try{
 await db.exec(`
 create role anon; create role authenticated;
 create schema auth; grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create table public.hotels(id uuid primary key);
 create table public.staff_operators(id uuid primary key,hotel_id uuid,display_name text,linked_user_id uuid,active boolean);
 create table public.maintenance_material_requests(id uuid primary key,hotel_id uuid,status text);
 create function public.has_hotel_permission(target_hotel_id uuid,permission_code text) returns boolean language sql stable as $$
 select case when auth.uid()='${u1}' then target_hotel_id='${h1}' when auth.uid()='${u2}' then target_hotel_id='${h1}' and permission_code<>'maintenance.configure' when auth.uid()='${u3}' then target_hotel_id='${h2}' else false end $$;
 grant select on public.maintenance_material_requests to authenticated;
 alter table public.maintenance_material_requests enable row level security;
 create policy req_read on public.maintenance_material_requests to authenticated using (public.has_hotel_permission(hotel_id,'maintenance.view'));
 insert into auth.users values('${u1}'),('${u2}'),('${u3}');
 insert into public.hotels values('${h1}'),('${h2}');
 insert into public.staff_operators values(gen_random_uuid(),'${h1}','Antonio','${u2}',true),(gen_random_uuid(),'${h2}','Otro hotel','${u3}',true);
 insert into public.maintenance_material_requests values('${req}','${h1}','CONFIRMED');
 `)
 await db.exec(await readFile(new URL('../supabase/migrations/20261206130000_workshop_notes_delivery.sql',import.meta.url),'utf8'))
 await identity(u1)
 assert.equal((await rows('select * from public.workshop_roster($1)',[h1])).length,1)
 assert.equal((await rows('select * from public.workshop_roster($1)',[h2])).length,0)
 const event=(await rows("insert into public.workshop_notes(hotel_id,title,kind) values($1,'Corte de agua','SCHEDULED') returning id",[h1]))[0].id
 const task=(await rows("insert into public.workshop_notes(hotel_id,title,kind,depends_on_id) values($1,'Llaves 1405','CONDITIONAL',$2) returning id,status",[h1,event]))[0]
 assert.equal(task.status,'WAITING')
 const recurring=(await rows("insert into public.workshop_notes(hotel_id,title,kind,due_at,repeat_days) values($1,'Inspección','SCHEDULED','2026-12-14 08:00+00',7) returning id",[h1]))[0].id
 await rows("insert into public.workshop_notes(hotel_id,title,kind,private) values($1,'Privado','REMINDER',true)",[h1])
 await deny("insert into public.workshop_notes(hotel_id,title,kind) values($1,'Otro hotel','REMINDER')",[h2])
 await rows("insert into public.workshop_settings(hotel_id,enabled_modules) values($1,array['board','tickets'])",[h1])
 await rows("insert into public.workshop_delivery_tracking(request_id,state) values($1,'ORDERED')",[req])
 await identity(u2)
 assert.equal((await rows("select id from public.workshop_notes where title='Privado'")).length,0)
 await deny("update public.workshop_notes set created_by=$1 where id=$2",[u2,event])
 await rows("update public.workshop_notes set status='DONE' where id=$1",[event])
 assert.equal((await rows("select status from public.workshop_notes where id=$1",[task.id]))[0].status,'OPEN')
 await rows("update public.workshop_notes set status='DONE' where id=$1",[recurring])
 assert.equal((await rows("select id from public.workshop_notes where previous_note_id=$1",[recurring])).length,1)
 await rows("update public.workshop_notes set status='OPEN' where id=$1",[recurring])
 await rows("update public.workshop_notes set status='DONE' where id=$1",[recurring])
 assert.equal((await rows("select id from public.workshop_notes where previous_note_id=$1",[recurring])).length,1)
 assert.equal((await rows("select actor_id from public.workshop_note_events where note_id=$1 and action='DONE'",[event]))[0].actor_id,u2)
 assert.equal((await rows("update public.workshop_settings set enabled_modules=array['board'] where hotel_id=$1 returning hotel_id",[h1])).length,0)
 await rows("update public.workshop_delivery_tracking set state='RECEIVED' where request_id=$1",[req])
 assert.equal((await rows("select state,updated_by from public.workshop_delivery_tracking where request_id=$1",[req]))[0].updated_by,u2)
 await identity(u3)
 assert.equal((await rows("select id from public.workshop_notes")).length,0)
 assert.equal((await rows("select request_id from public.workshop_delivery_tracking")).length,0)
 assert.equal((await rows("select note_id from public.workshop_note_events")).length,0)
 console.log('PASS: migration, hotel isolation, private notes, assignment roster, linked condition, recurrence deduplication, audit, admin settings and delivery state')
}finally{await db.close()}
