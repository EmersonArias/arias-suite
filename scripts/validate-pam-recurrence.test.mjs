import test from 'node:test'
import assert from 'node:assert/strict'
import { pamCycle } from '../src/shared/maintenance/pamRecurrence.ts'
const plan=(unit,value,extra={})=>({periodicity_unit:unit,periodicity_value:value,start_date:'2026-01-01',next_due_date:null,...extra})
const marks=(months,year=2026)=>months.map(month_number=>({plan_year:year,month_number,scheduled_date:null}))
const today='2026-12-16'
test('daily current cycle, never inferred completed',()=>{const r=pamCycle(plan('DAY',1),[],[],today);assert.equal(r.state,'Pendiente hoy');assert.equal(r.window,today)})
test('daily prior execution cannot close today',()=>assert.equal(pamCycle(plan('DAY',1),[],[{scheduled_date:'2026-12-15',executed_at:'2026-12-16T09:00:00Z',result:'COMPLETED'}],today).state,'Pendiente hoy'))
test('semiannual Jan/Jul, next January',()=>{const r=pamCycle(plan('MONTH',6),marks([1,7]),[],today);assert.equal(r.window,'2026-07');assert.equal(r.next,'2027-01');assert.equal(r.precision,'month')})
test('quarterly Jan/Apr/Jul/Oct',()=>assert.equal(pamCycle(plan('MONTH',3),marks([1,4,7,10]),[],today).next,'2027-01'))
test('annual May retains original month',()=>assert.equal(pamCycle(plan('YEAR',1),marks([5]),[],today).next,'2027-05'))
test('future conflicting mark is not silently overridden',()=>assert.equal(pamCycle(plan('MONTH',6),[...marks([1,7]),...marks([4],2027)],[],today).precision,'none'))
test('missing marks or weekly anchor not invented',()=>{assert.equal(pamCycle(plan('MONTH',6),[],[],today).precision,'none');assert.equal(pamCycle(plan('WEEK',1),[],[],today).precision,'none')})
test('explicit due date preserved',()=>assert.equal(pamCycle(plan('MONTH',6,{next_due_date:'2027-01-15'}),marks([1,7]),[],today).next,'2027-01-15'))
test('execution from same cycle only; no conform preserves result',()=>{const r=pamCycle(plan('MONTH',6),marks([1,7]),[{scheduled_date:'2026-07-08',executed_at:'2026-12-15T10:00:00Z',result:'NOT_CONFORM'}],today);assert.equal(r.state,'Registrada no conforme');assert.equal(r.next,'2027-01')})
test('draft or future execution not counted',()=>assert.equal(pamCycle(plan('DAY',1),[],[{scheduled_date:today,executed_at:'2026-12-17T10:00:00Z',result:'COMPLETED'}],today).state,'Pendiente hoy'))
