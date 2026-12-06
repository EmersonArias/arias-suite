import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
const db=new PGlite()
const hotel='10000000-0000-0000-0000-000000000001',other='10000000-0000-0000-0000-000000000002',terminal='20000000-0000-0000-0000-000000000001',normal='20000000-0000-0000-0000-000000000002',worker='30000000-0000-0000-0000-000000000001',foreignWorker='30000000-0000-0000-0000-000000000002',message='40000000-0000-0000-0000-000000000001'
try {
 await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to authenticated; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('app.uid',true),'')::uuid$$; create schema workshop_terminal_private; grant usage on schema workshop_terminal_private to authenticated;
 create function workshop_terminal_private.allowed(hotel uuid) returns boolean language sql stable as $$select auth.uid()='${terminal}'::uuid and hotel='${hotel}'::uuid$$;
 create table public.workshop_board_entries(id uuid,hotel_id uuid); alter table public.workshop_board_entries enable row level security; grant select,insert,update on public.workshop_board_entries to authenticated; create policy workshop_board_create on public.workshop_board_entries for insert with check(true);create policy workshop_board_update on public.workshop_board_entries for update using(true);create policy workshop_board_terminal_read on public.workshop_board_entries for select using(true);
 create table public.staff_operators(id uuid primary key,hotel_id uuid,display_name text,active boolean);create table public.staff_schedule_entries(hotel_id uuid,operator_id uuid,work_date date,state text,start_time time,end_time time,justification text);
 create table public.maintenance_room_led_tracking(hotel_id uuid,room_code text,status text,completed_at date,notes text);create table public.maintenance_room_fancoil_tracking(like public.maintenance_room_led_tracking);
 create table public.technical_book_records(hotel_id uuid,book_id text,created_at timestamptz,version int,payload jsonb);
 create table public.workshop_log_entries(id uuid primary key,hotel_id uuid,title text,body text,recipient_id uuid,priority text,created_by uuid default auth.uid(),created_at timestamptz default now());alter table public.workshop_log_entries enable row level security;grant select,insert on public.workshop_log_entries to authenticated;create policy message_read on public.workshop_log_entries for select using(workshop_terminal_private.allowed(hotel_id));`)
 await db.exec(await fs.readFile('supabase/migrations/20261206181244_workshop_terminal_local_messages.sql','utf8'))
 await db.query("insert into public.staff_operators values($1,$3,'Operario',true),($2,$4,'Otro hotel',true)",[worker,foreignWorker,hotel,other])
 await db.query("insert into public.maintenance_room_led_tracking values($1,'905','DONE',current_date,'Privado'),($2,'999','DONE',current_date,'Otro')",[hotel,other])
 await db.query("insert into public.staff_schedule_entries values($1,$2,current_date,'MEDICAL_LEAVE',null,null,'Motivo privado')",[hotel,worker])
 await db.query("insert into public.technical_book_records values($1,'piscina',now(),1,'{\"private\":true}')",[hotel])
 async function login(id){await db.exec('reset role');await db.query("select set_config('app.uid',$1,false)",[id]);await db.exec('set role authenticated')}
 const one=async(s,args=[])=>Object.values((await db.query(s,args)).rows[0])[0]
 await login(terminal)
 assert.equal(await one('select public.workshop_terminal_send_message($1,$2,$3,$4)',[hotel,message,'Prueba',worker]),message)
 assert.equal(await one('select public.workshop_terminal_send_message($1,$2,$3,$4)',[hotel,message,'Prueba',worker]),message)
 assert.equal(await one('select count(*)::int from public.workshop_log_entries'),1)
 await assert.rejects(db.query('select public.workshop_terminal_send_message($1,$2,$3,$4)',[hotel,message,'Duplicado distinto',worker]))
 await assert.rejects(db.query('select public.workshop_terminal_send_message($1,gen_random_uuid(),$2,$3)',[other,'Prueba',foreignWorker]))
 await assert.rejects(db.query('select public.workshop_terminal_send_message($1,gen_random_uuid(),$2,$3)',[hotel,'Prueba',foreignWorker]))
 await assert.rejects(db.query("insert into public.workshop_board_entries values(gen_random_uuid(),$1)",[hotel]))
 assert.deepEqual((await one("select public.workshop_terminal_read_module($1,'LED',current_date)",[hotel])).map(x=>x.room),['905'])
 assert.equal((await one("select public.workshop_terminal_read_module($1,'SCHEDULE',current_date)",[hotel]))[0].status,'No disponible')
 assert.ok(!JSON.stringify(await one("select public.workshop_terminal_read_module($1,'RECORDS',current_date)",[hotel])).includes('private'))
 await assert.rejects(db.query("select public.workshop_terminal_read_module($1,'LED',current_date)",[other]))
 await assert.rejects(db.query("select public.workshop_terminal_read_module($1,'UNKNOWN',current_date)",[hotel]))
 assert.ok(await one('select public.workshop_terminal_mark_seen($1,$2)',[hotel,message]))
 await assert.rejects(db.query('select public.workshop_terminal_mark_seen($1,$2)',[other,message]))
 await login(normal);await assert.rejects(db.query("select public.workshop_terminal_read_module($1,'LED',current_date)",[hotel]))
 await db.exec('reset role;set role anon');await assert.rejects(db.query("select public.workshop_terminal_read_module($1,'LED',current_date)",[hotel]))
 console.log('PASS: messages idempotent, hotel and recipient isolation, local board cloud writes denied, operational read-only data, receipt, anonymous and non-terminal rejection.')
}finally{await db.close()}
