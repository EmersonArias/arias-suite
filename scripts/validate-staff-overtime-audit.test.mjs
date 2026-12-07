import test from 'node:test'
import assert from 'node:assert/strict'
import { auditCompensatoryRest } from '../src/features/staff/staffOvertimeAudit.ts'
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