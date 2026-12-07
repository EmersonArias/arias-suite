import {PGlite} from '@electric-sql/pglite'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
const hotel='10000000-0000-4000-8000-000000000001', otherHotel='10000000-0000-4000-8000-000000000002', user='10000000-0000-4000-8000-000000000003', reader='10000000-0000-4000-8000-000000000004'
const op='10000000-0000-4000-8000-000000000005', otherOp='10000000-0000-4000-8000-000000000006'
const c1='10000000-0000-4000-8000-000000000007', c2='10000000-0000-4000-8000-000000000008', foreign='10000000-0000-4000-8000-000000000009', future='10000000-0000-4000-8000-000000000010'
const day='2026-05-26', historicDay='2026-05-27', fullDay='2026-05-28'
const migration=n=>fs.readFileSync('supabase/migrations/'+n+'.sql','utf8')
test('partial recovery RPC uses original schema, RLS and sync trigger: insert, edit, remove, guards, full-day regression',async()=>{
 const db=new PGlite()
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;
    create table public.hotels(id uuid primary key);create table public.profiles(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function public.is_platform_admin() returns boolean language sql stable as $$select false$$;
    create function public.has_hotel_permission(h uuid,p text) returns boolean language sql stable as $$select auth.uid()='${user}'::uuid and h='${hotel}'::uuid$$;
    grant usage on schema auth to authenticated,anon;
    insert into hotels values('${hotel}'),('${otherHotel}');insert into profiles values('${user}'),('${reader}');`)
  for(const name of ['20261114060000_085_staff_schedule','20261114114500_086_staff_calendar_holidays','20261114170000_086_staff_vacation_confirmation','20261114210000_087_staff_vacation_origin_year','20261124090000_staff_holidays_overtime_links','20261124091500_staff_prevent_duplicate_rest','20261124094500_staff_multi_source_comp_rest','20261207130339_staff_partial_compensatory_shift'])await db.exec(migration(name))
  await db.exec(`insert into staff_operators(id,hotel_id,display_name) values('${op}','${hotel}','Operario A'),('${otherOp}','${otherHotel}','Operario B');
   insert into staff_schedule_entries(hotel_id,operator_id,work_date,state,start_time,end_time,planned_minutes) values
   ('${hotel}','${op}','${day}','SHIFT','10:00','18:00',480),('${hotel}','${op}','${historicDay}','SHIFT','10:00','18:00',480),('${hotel}','${op}','${fullDay}','SHIFT','10:00','18:00',480);
   insert into staff_overtime_ledger(id,hotel_id,operator_id,entry_date,entry_type,minutes,reason) values
   ('${c1}','${hotel}','${op}','2025-12-13','EARNED',360,'Crédito 2025'),('${c2}','${hotel}','${op}','2026-04-02','EARNED',360,'Crédito 2026'),('${foreign}','${otherHotel}','${otherOp}','2026-04-02','EARNED',480,'Otro operario'),('${future}','${hotel}','${op}','2026-06-01','EARNED',120,'Crédito futuro');
   insert into staff_overtime_ledger(hotel_id,operator_id,entry_date,entry_type,minutes,reason,compensates_entry_id,source_kind) values ('${hotel}','${op}','${historicDay}','REST_TAKEN',60,'Histórico importado','${c2}','EXCEL_2026');`)
  const row=async(d=day)=>(await db.query('select id,state,planned_minutes,comp_rest_minutes,actual_minutes,actual_confirmed,start_time::text,end_time::text,updated_at::text from staff_schedule_entries where operator_id=$1 and work_date=$2',[op,d])).rows[0]
  const movements=async(id)=>(await db.query('select minutes,compensates_entry_id from staff_overtime_ledger where linked_schedule_entry_id=$1 order by compensates_entry_id',[id])).rows
  const rpc=(alloc,d=day,stamp)=>db.query('select staff_schedule_partial_recovery($1,$2,$3,$4,$5::jsonb)',[hotel,op,d,stamp,JSON.stringify(alloc)])
  const first=await row()
  await db.exec('set role anon')
  await assert.rejects(rpc([{sourceId:c1,minutes:120}],day,first.updated_at),/permission denied/)
  await db.exec('reset role;set role authenticated')
  await db.exec(`set request.jwt.claim.sub='${reader}'`)
  await assert.rejects(rpc([{sourceId:c1,minutes:120}],day,first.updated_at),/permiso/)
  await db.exec(`set request.jwt.claim.sub='${user}'`)
  await assert.rejects(rpc([{sourceId:foreign,minutes:120}],day,first.updated_at),/Origen/)
  await assert.rejects(rpc([{sourceId:future,minutes:60}],day,first.updated_at),/Origen/)
  await assert.rejects(rpc([{sourceId:c1,minutes:361}],day,first.updated_at),/Saldo insuficiente/)
  await assert.rejects(rpc([{sourceId:c1,minutes:240},{sourceId:c1,minutes:60}],day,first.updated_at),/repitas/)
  await assert.rejects(rpc([{sourceId:c1,minutes:240},{sourceId:c2,minutes:240}],day,first.updated_at),/toda la jornada/)
  assert.equal((await row()).comp_rest_minutes,null)
  await rpc([{sourceId:c1,minutes:60},{sourceId:c2,minutes:60}],day,first.updated_at)
  let r=await row()
  assert.equal(r.state,'SHIFT');assert.equal(r.planned_minutes,480);assert.equal(r.comp_rest_minutes,120);assert.equal(r.actual_minutes,null);assert.equal(r.actual_confirmed,false);assert.equal(r.start_time,'10:00:00');assert.equal(r.end_time,'18:00:00')
  assert.deepEqual(await movements(r.id),[{minutes:60,compensates_entry_id:c1},{minutes:60,compensates_entry_id:c2}])
  await assert.rejects(rpc([{sourceId:c1,minutes:90}],day,first.updated_at),/ha cambiado/)
  await assert.rejects(db.query('update staff_schedule_entries set comp_rest_minutes=null where id=$1',[r.id]),/recuperación parcial/)
  await assert.rejects(db.query("update staff_schedule_entries set state='REST' where id=$1",[r.id]),/recuperación parcial/)
  await assert.rejects(db.query('delete from staff_schedule_entries where id=$1',[r.id]),/recuperación parcial/)
  await rpc([{sourceId:c1,minutes:90}],day,r.updated_at)
  r=await row();assert.equal(r.comp_rest_minutes,90);assert.deepEqual(await movements(r.id),[{minutes:90,compensates_entry_id:c1}])
  await rpc([],day,r.updated_at)
  r=await row();assert.equal(r.comp_rest_minutes,null);assert.deepEqual(await movements(r.id),[])
  const h=await row(historicDay)
  await assert.rejects(rpc([{sourceId:c1,minutes:60}],historicDay,h.updated_at),/histórica/)
  assert.equal((await db.query("select sum(minutes)::integer total from staff_overtime_ledger where entry_type='REST_TAKEN'")).rows[0].total,60)
  await db.query('select staff_schedule_compensatory_day($1,$2,$3,$4::jsonb)',[hotel,op,fullDay,JSON.stringify([{sourceId:c1,minutes:240},{sourceId:c2,minutes:240}])])
  assert.equal((await row(fullDay)).state,'COMP_REST')
  assert.equal((await db.query("select sum(minutes)::integer total from staff_overtime_ledger where entry_type='REST_TAKEN'")).rows[0].total,540)
 }finally{await db.close()}
})