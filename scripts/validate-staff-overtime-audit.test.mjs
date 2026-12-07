import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
registerHooks({resolve(specifier,context,nextResolve){
 if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:')&&!/\.[a-z]+$/i.test(specifier)){
   const candidate=new URL(specifier+'.ts',context.parentURL)
   if(existsSync(fileURLToPath(candidate)))return nextResolve(candidate.href,context)
 }
 return nextResolve(specifier,context)
}})
const {auditCompensatoryRest,partialRecoveryByDay}=await import('../src/features/staff/staffOvertimeAudit.ts')
const op='emerson'
const day=(id,work_date)=>({id,work_date,operator_id:op,state:'COMP_REST'})
const earned=(id,entry_date,minutes=480)=>({id,entry_date,minutes,operator_id:op,entry_type:'EARNED'})
const rest=(id,entry_date,source,schedule,minutes=480)=>({id,entry_date,minutes,operator_id:op,entry_type:'REST_TAKEN',compensates_entry_id:source,linked_schedule_entry_id:schedule})
const days=[day('d25','2025-12-18'),day('d26','2026-02-04')]
const ledger=[earned('e25','2025-12-14'),rest('r25','2025-12-18','e25','d25'),earned('e26','2026-01-10'),rest('r26','2026-02-04','e26','d26')]
test('historical recovery is not a discrepancy in 2026; carry-over remains intact',()=>{
 const a=auditCompensatoryRest(days,ledger,op,2026)
 assert.equal(a.issues.length,0); assert.equal(a.compensated,960); assert.equal(a.generated,960); assert.equal(a.restDays.length,1)
})
test('historical recovery outside loaded schedule window is ignored',()=>assert.equal(auditCompensatoryRest(days.slice(1),ledger,op,2026).issues.length,0))
test('prior-year earned hours can be recovered in current year',()=>assert.equal(auditCompensatoryRest(days,[earned('e25','2025-12-14'),rest('r26','2026-02-04','e25','d26')],op,2026).issues.length,0))
test('current-year missing origin, missing day and date mismatch remain detectable',()=>{
 const bad=[rest('missing-source','2026-02-04','no','d26'),rest('missing-day','2026-02-04','e26','no'),rest('date-mismatch','2026-02-05','e26','d26'),rest('cross-year-mismatch','2025-12-18','e25','d26')]
 assert.deepEqual(auditCompensatoryRest(days,[...ledger,...bad],op,2026).issues.map(e=>e.id),bad.map(e=>e.id))
})
test('same historical discrepancy is visible when auditing its own year',()=>assert.equal(auditCompensatoryRest([],ledger.slice(0,2),op,2025).issues.length,1))

test('Antonio partial recovery preserves eight-hour shift and does not create another debit',()=>{
 const shift={id:'a-day',hotel_id:'hotel',operator_id:op,work_date:'2026-05-26',state:'SHIFT',start_time:'10:00',end_time:'18:00',planned_minutes:480}
 const source={...earned('a-credit','2026-04-02',120),hotel_id:'hotel'}
 const movement={...rest('a-rest','2026-05-26','a-credit',null,120),hotel_id:'hotel'}
 const movements=[source,movement]
 const a=auditCompensatoryRest([shift],movements,op,2026)
 assert.equal(a.restDays.length,1);assert.equal(a.restDays[0].state,'SHIFT');assert.equal(a.partialByDay.get(shift.id)[0].minutes,120)
 assert.equal(a.movementsByDay.get(shift.id)[0].id,'a-rest');assert.equal(a.compensated,120);assert.equal(a.generated,120);assert.equal(a.issues.length,0);assert.equal(a.unlinked.length,0)
 assert.equal(partialRecoveryByDay([shift],movements).size,1)
 for(const invalid of [{...movement,minutes:480},{...movement,compensates_entry_id:'missing'},{...movement,hotel_id:'another'},{...movement,linked_schedule_entry_id:'elsewhere'}]){
   assert.equal(partialRecoveryByDay([shift],[source,invalid]).size,0)
 }
 assert.equal(partialRecoveryByDay([shift,{...shift,id:'duplicate'}],movements).size,0)
})

test('new linked partial recovery is counted exactly once and invalid links remain discrepancies',()=>{
 const shift={id:'s',hotel_id:'h',operator_id:op,work_date:'2026-05-26',state:'SHIFT',start_time:'10:00',end_time:'18:00',planned_minutes:480,comp_rest_minutes:120}
 const e1={...earned('e1','2025-12-13',60),hotel_id:'h'},e2={...earned('e2','2026-04-02',120),hotel_id:'h'}
 const r1={...rest('r1','2026-05-26','e1','s',60),hotel_id:'h'},r2={...rest('r2','2026-05-26','e2','s',60),hotel_id:'h'}
 const a=auditCompensatoryRest([shift],[e1,e2,r1,r2],op,2026)
 assert.equal(a.partialByDay.get('s').length,2);assert.equal(a.restDays.length,1);assert.equal(a.compensated,120);assert.equal(a.issues.length,0)
 const wrong=auditCompensatoryRest([{...shift,comp_rest_minutes:60}],[e1,e2,r1,r2],op,2026)
 assert.equal(wrong.partialByDay.size,0);assert.equal(wrong.issues.length,2)
})