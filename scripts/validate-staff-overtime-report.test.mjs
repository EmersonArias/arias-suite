import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
registerHooks({resolve(specifier,context,nextResolve){
 if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:')&&!/\.[a-z]+$/i.test(specifier)){
   const candidate=new URL(specifier+'.ts',context.parentURL)
   if(existsSync(fileURLToPath(candidate)))return nextResolve(candidate.href,context)
 }
 return nextResolve(specifier,context)
}})
const {buildStaffSectionPdf,overtimeReportTotals,annualOvertimeStatement}=await import('../src/features/staff/staffSectionPdf.ts')
const op='emerson'
const credit=(id,entry_date,minutes,reason)=>({id,entry_date,minutes,reason,operator_id:op,entry_type:'EARNED'})
const rest=(id,entry_date,minutes,source,schedule)=>({id,entry_date,minutes,reason:'Recuperación vinculada al cuadrante',operator_id:op,entry_type:'REST_TAKEN',compensates_entry_id:source,linked_schedule_entry_id:schedule})
const overtime=[credit('e1','2025-12-13',150,'19:30–22:00; motivo sin especificar'),credit('e2','2025-12-14',480,'08:00–16:00; motivo sin especificar'),credit('e3','2026-01-10',480,'08:00–16:00; motivo sin especificar'),credit('e4','2026-04-02',240,'16:00–20:00; motivo sin especificar'),credit('e5','2026-06-13',480,'09:00–17:00; motivo sin especificar'),credit('e6','2026-07-25',480,'08:00–16:00; motivo sin especificar'),credit('e7','2026-08-08',600,'09:00–19:00 · Reemplazo por baja de Miguel'),credit('e8','2026-08-09',600,'09:00–19:00 · Reemplazo por baja de Miguel'),credit('e9','2026-08-27',30,'23:30–00:00; urgencia, hotel sin luz'),credit('e10','2026-08-28',180,'00:00–03:00; urgencia, hotel sin luz'),credit('e11','2026-11-02',90,'22:30–00:00 · Urgencia: reventón de tubos, planta -1'),credit('e12','2026-11-03',210,'00:00–03:30 · Urgencia: reventón de tubos, planta -1'),rest('r1','2025-12-18',480,'e2','d1'),rest('r2','2026-02-04',480,'e3','d2'),rest('r3','2026-09-25',480,'e5','d3'),rest('r4','2026-11-26',180,'e10','d4'),rest('r5','2026-11-26',90,'e11','d4'),rest('r6','2026-11-26',210,'e12','d4'),rest('r7','2026-11-27',480,'e6','d5'),rest('r8','2026-12-09',480,'e8','d6')]
const days=['2025-12-18','2026-02-04','2026-09-25','2026-11-26','2026-11-27','2026-12-09'].map((work_date,i)=>({id:'d'+(i+1),work_date,operator_id:op,state:'COMP_REST'}))
const opts={section:'EXTRAS',hotelName:'Hotel SB Diagonal Zero',year:2026,operators:[{id:op,display_name:'Emerson'}],days,overtime,operatorId:op}
const content=doc=>doc.internal.pages.flat().join('\n')
test('actual PDF separates generated, recovered and schedule recovery tables',async()=>{
 const doc=await buildStaffSectionPdf(opts);const txt=content(doc)
 for(const label of ['Operario: Emerson','Horas generadas','Horas recuperadas','Recuperaciones registradas en el cuadrante','Horas generadas el','13/12/2025','09/12/2026'])assert.ok(txt.includes(label),label)
 assert.ok(!txt.includes('18/12/2025'));assert.ok(!txt.includes('14/12/2025'));assert.ok(!txt.includes('(Trabajador)'));assert.ok(!txt.includes('(Tipo)'));assert.ok(!txt.includes('Origen horas'));assert.ok(!txt.includes('Avisos:'))
 if(process.env.ARIAS_TEST_PDF)writeFileSync(process.env.ARIAS_TEST_PDF,Buffer.from(doc.output('arraybuffer')))
})
test('all operators get separate headers and no omitted paid or adjustment rows',async()=>{
 const doc=await buildStaffSectionPdf({...opts,operatorId:'ALL',operators:[...opts.operators,{id:'other',display_name:'Otro'}],overtime:[...overtime,{id:'paid',operator_id:op,entry_type:'PAID',entry_date:'2026-05-01',minutes:60,reason:'Abono de prueba'}]})
 const txt=content(doc);assert.ok(txt.includes('Operario: Otro'));assert.ok(txt.includes('Abonos y otros ajustes'));assert.ok(txt.includes('Abono de prueba'))
})
test('other section keeps original table and title',async()=>{
 const doc=await buildStaffSectionPdf({...opts,section:'BAJAS',days:[]});const txt=content(doc);assert.ok(txt.includes('Bajas'));assert.ok(txt.includes('Trabajador'));assert.ok(!txt.includes('Horas generadas'))
})

test('Emerson totals include historical hours and distinguish planned recovery from actual',()=>{
 const actual=overtimeReportTotals(overtime,days,op,2026,'2026-12-07')
 assert.deepEqual(actual,{generated:4020,generatedPrevious:630,generatedCurrent:3390,assigned:2880,unassigned:1140,recovered:2400,recoveredPrevious:480,recoveredCurrent:1920,scheduled:480,pending:1620,available:1140,calendarRecovered:1920,calendarScheduled:480,calendarFromPrevious:0,calendarFromCurrent:1920,calendarUnknownOrigin:0,openingBalance:150,pendingPrevious:150,pendingCurrent:1470,pendingUnknownOrigin:0})
 const next=overtimeReportTotals(overtime,days,op,2026,'2026-12-09')
 assert.equal(next.recovered,2880);assert.equal(next.pending,1140);assert.equal(next.calendarRecovered,2400);assert.equal(next.scheduled,0);assert.equal(next.pendingPrevious,150);assert.equal(next.pendingCurrent,990)
})
test('actual payments, deductions and future credits are not double counted',()=>{
 const additional=[{id:'p',operator_id:op,entry_type:'PAID',entry_date:'2026-12-01',minutes:60,compensates_entry_id:'e7'},{id:'a',operator_id:op,entry_type:'ADJUSTMENT_MINUS',entry_date:'2026-12-01',minutes:30},{id:'f',operator_id:op,entry_type:'EARNED',entry_date:'2026-12-31',minutes:120},{id:'next-year',operator_id:op,entry_type:'EARNED',entry_date:'2027-01-01',minutes:600}]
 const actual=overtimeReportTotals([...overtime,...additional],days,op,2026,'2026-12-07')
 assert.equal(actual.generated,4140);assert.equal(actual.assigned,2940);assert.equal(actual.pending,1530);assert.equal(actual.available,1170);assert.equal(actual.pendingPrevious,150);assert.equal(actual.pendingCurrent,1410);assert.equal(actual.pendingUnknownOrigin,-30)
})
test('PDF has distinctly labeled totals under each table',async()=>{
 const doc=await buildStaffSectionPdf(opts);const txt=content(doc)
 for(const label of ['Arrastre de 2025','Generadas en 2026','Total a compensar','Total horas asignadas','Horas pendientes de','asignar','Total horas recuperadas','Horas programadas','Recuperadas de 2025','Recuperadas de 2026','Arrastre al inicio de 2026 por'])assert.ok(txt.includes(label),label)
 assert.equal(doc.getNumberOfPages(),1)
})

test('historical and current totals use dates, not the year that the recovered hours originated in',()=>{
 const rows=[credit('old','2024-12-01',120,'Test'),credit('prior','2025-12-01',480,'Test'),credit('current','2026-01-01',600,'Test'),rest('r','2026-01-02',240,'prior','d')]
 const totals=overtimeReportTotals(rows,[{id:'d',operator_id:op,work_date:'2026-01-02',state:'COMP_REST'}],op,2026,'2026-12-07')
 assert.equal(totals.generatedPrevious,600)
 assert.equal(totals.generatedCurrent,600)
 assert.equal(totals.recoveredPrevious,0)
 assert.equal(totals.recoveredCurrent,240)
 assert.equal(totals.calendarRecovered,240);assert.equal(totals.calendarFromPrevious,240);assert.equal(totals.calendarFromCurrent,0);assert.equal(totals.openingBalance,600);assert.equal(totals.pendingPrevious,360);assert.equal(totals.pendingCurrent,600)
})
test('unlinked current recovery remains in ledger totals and difference is disclosed',async()=>{
 const rows=[...overtime,rest('unlinked','2026-10-01',60,'e7',null)]
 const totals=overtimeReportTotals(rows,days,op,2026,'2026-12-07')
 assert.equal(totals.recoveredCurrent,1980);assert.equal(totals.calendarRecovered,1920)
 const doc=await buildStaffSectionPdf({...opts,overtime:rows})
 assert.ok(content(doc).includes('Diferencia con el cuadrante'))
})

test('actual 2026 recoveries distinguish prior credits, current credits, unknown origins and future plans',()=>{
 const rows=[...overtime,rest('carry','2026-12-01',90,'e1','carry-day'),rest('unknown','2026-12-02',30,'missing','unknown-day'),rest('future','2026-12-20',60,'e1','future-day')]
 const allDays=[...days,...[['carry-day','2026-12-01'],['unknown-day','2026-12-02'],['future-day','2026-12-20']].map(([id,work_date])=>({id,work_date,operator_id:op,state:'COMP_REST'}))]
 const t=overtimeReportTotals(rows,allDays,op,2026,'2026-12-07')
 assert.equal(t.calendarFromPrevious,90);assert.equal(t.calendarFromCurrent,1920);assert.equal(t.calendarUnknownOrigin,30)
 assert.equal(t.calendarRecovered,2040);assert.equal(t.calendarScheduled,540);assert.equal(t.pendingPrevious,60);assert.equal(t.pendingCurrent,1470);assert.equal(t.pendingUnknownOrigin,-30);assert.equal(t.pending,t.pendingPrevious+t.pendingCurrent+t.pendingUnknownOrigin)
})

test('annual statement excludes closed historical movements and reconciles the opening balance',()=>{
 const a=annualOvertimeStatement(overtime,days,op,2026,'2026-12-07')
 assert.deepEqual([...a.carryByYear],[['2025',150]])
 assert.deepEqual(a.carryRows.map(r=>[r.source.id,r.minutes]),[['e1',150]])
 assert.equal(a.openingBalance,150);assert.equal(a.openingUnattributed,0);assert.equal(a.generated,3390);assert.equal(a.total,3540)
 assert.equal(a.recovered,1920);assert.equal(a.recoveredPrior,0);assert.equal(a.recoveredCurrent,1920);assert.equal(a.scheduled,480)
 assert.equal(a.assigned,2400);assert.equal(a.pending,1620);assert.equal(a.unassigned,1140)
 assert.equal(a.rest.some(r=>r.entry_date.startsWith('2025')),false)
 const future=annualOvertimeStatement(overtime,days,op,2026,'2026-12-09')
 assert.equal(future.recovered,2400);assert.equal(future.pending,1140);assert.equal(future.scheduled,0)
})
test('carryover preserves all original years and partial historical recoveries',()=>{
 const rows=[credit('a','2023-12-01',180,'old'),credit('b','2024-12-01',300,'old'),credit('c','2025-12-01',600,'old'),credit('d','2026-01-01',480,'new'),rest('r1','2024-02-01',60,'a','d1'),rest('r2','2025-02-01',300,'b','d2'),rest('r3','2026-02-01',120,'c','d3'),rest('r4','2026-12-09',60,'a','d4')]
 const a=annualOvertimeStatement(rows,[],op,2026,'2026-12-07')
 assert.deepEqual([...a.carryByYear],[['2023',120],['2025',600]])
 assert.equal(a.openingBalance,720);assert.equal(a.total,1200);assert.equal(a.recoveredPrior,120);assert.equal(a.recoveredCurrent,0);assert.equal(a.pending,1080);assert.equal(a.unassigned,1020)
})
test('unlinked historical debit is disclosed, never silently allocated to a year',()=>{
 const rows=[credit('a','2025-12-01',480,'old'),rest('r1','2025-12-05',120,null,null)]
 const a=annualOvertimeStatement(rows,[],op,2026,'2026-12-07')
 assert.equal(a.openingBalance,360);assert.equal(a.openingUnattributed,-120);assert.equal(a.total,360);assert.equal(a.pending,360)
 assert.equal(a.carryRows[0].minutes,480)
})

test('Antonio partial recovery appears in calendar PDF totals without double debit',async()=>{
 const source={...credit('a-credit','2026-04-02',120,'23:30-01:30'),hotel_id:'h'}
 const movement={...rest('a-rest','2026-05-26',120,'a-credit',null),hotel_id:'h'}
 const shift={id:'a-day',hotel_id:'h',operator_id:op,work_date:'2026-05-26',state:'SHIFT',start_time:'10:00',end_time:'18:00',planned_minutes:480}
 const rows=[source,movement]
 const a=annualOvertimeStatement(rows,[shift],op,2026,'2026-12-07')
 assert.equal(a.generated,120);assert.equal(a.recovered,120);assert.equal(a.pending,0);assert.equal(a.unassigned,0)
 assert.equal(a.totals.calendarRecovered,120);assert.equal(a.totals.calendarFromCurrent,120)
 const doc=await buildStaffSectionPdf({...opts,operators:[{id:op,display_name:'Antonio'}],days:[shift],overtime:rows})
 const txt=content(doc)
 assert.ok(txt.includes('26/05/2026'));assert.ok(txt.includes('Parcial'));assert.ok(!txt.includes('Diferencia con el cuadrante'))
 if(process.env.ARIAS_ANTONIO_TEST_PDF)writeFileSync(process.env.ARIAS_ANTONIO_TEST_PDF,Buffer.from(doc.output('arraybuffer')))
})

test('new linked partial recovery splits its hours by origin year in annual PDF totals',async()=>{
 const source1={...credit('previous','2025-12-13',150,'Arrastre'),hotel_id:'h'}
 const source2={...credit('current','2026-04-02',180,'Generadas'),hotel_id:'h'}
 const shift={id:'shift',hotel_id:'h',operator_id:op,work_date:'2026-05-26',state:'SHIFT',start_time:'10:00',end_time:'18:00',planned_minutes:480,comp_rest_minutes:120}
 const rows=[source1,source2,{...rest('r1','2026-05-26',60,'previous','shift'),hotel_id:'h'},{...rest('r2','2026-05-26',60,'current','shift'),hotel_id:'h'}]
 const a=annualOvertimeStatement(rows,[shift],op,2026,'2026-12-07')
 assert.equal(a.total,330);assert.equal(a.recovered,120);assert.equal(a.pending,210);assert.equal(a.totals.calendarRecovered,120);assert.equal(a.totals.calendarFromPrevious,60);assert.equal(a.totals.calendarFromCurrent,60)
 const doc=await buildStaffSectionPdf({...opts,days:[shift],overtime:rows})
 assert.ok(content(doc).includes('Parcial'));assert.ok(!content(doc).includes('Diferencia con el cuadrante'))
})

const {annualStaffRow,annualHeaders,annualCells,annualNotes,annualWorkingTime,sectorAnnualMinutes,workingTimeCells,buildAnnualStaffPdf}=await import('../src/features/staff/staffAnnualPdf.ts')
test('annual summary and individual report share the same exercise, not lifetime turnover',async()=>{
 const row=annualStaffRow(opts.operators[0],days,overtime,2026,'2026-12-07')
 assert.deepEqual([row.carry,row.earned,row.totalToCompensate,row.recovered,row.scheduled,row.paid,row.pending,row.unassigned],[150,3390,3540,1920,480,0,1620,1140])
 const headers=annualHeaders(2026),cells=annualCells(row)
 assert.equal(headers.length,cells.length);assert.equal(headers.some(h=>/semana/i.test(h)),false)
 assert.deepEqual(cells.slice(7),['2,5 h','56,5 h','59 h','32 h','8 h','0 h','27 h','19 h'])
 const doc=await buildAnnualStaffPdf({year:2026,hotelName:opts.hotelName,rows:[row]})
 const txt=content(doc)
 for(const label of ['Arrastre','compensar','56,5 h','59 h','32 h','27 h','19 h'])assert.ok(txt.includes(label),label)
 assert.ok(!txt.includes('F. semana'));assert.equal(doc.getNumberOfPages(),1)
 if(process.env.ARIAS_ANNUAL_TEST_PDF){
  const sample=[{...row,operator:{id:'a',display_name:'Antonio'},planned:106080,shifts:221,vacation:35,vacationPrevious:5,carry:0,earned:120,totalToCompensate:120,recovered:120,scheduled:0,pending:0,unassigned:0},{...row,operator:{id:'d',display_name:'Diego'},planned:96480,shifts:201,vacation:20,vacationOutside:10,sick:42,carry:480,earned:0,totalToCompensate:480,recovered:480,scheduled:0,pending:0,unassigned:0},{...row,planned:106560,shifts:222,vacation:30},{...row,operator:{id:'m',display_name:'Miguel'},planned:70560,shifts:147,vacation:24,sick:26,sickUnknown:14,unjustifiedAbsences:5,carry:0,earned:0,totalToCompensate:0,recovered:0,scheduled:0,pending:0,unassigned:0}]
  for(const r of sample){const partial=r.operator.display_name==='Antonio'?120:0;const net=r.planned-partial;r.workingTime={...r.workingTime,reference:1783*60,planned:r.planned,partialMinutes:partial,net,confirmedMinutes:0,confirmedShifts:0,shifts:r.shifts,difference:r.operator.display_name==='Miguel'?null:net-1783*60,reasons:['Alta contractual sin confirmar','Fichajes incompletos',...(r.sick?[r.sick+' días de baja por conciliar']:[])]}}
  const full=await buildAnnualStaffPdf({year:2026,hotelName:opts.hotelName,rows:sample});assert.equal(full.getNumberOfPages(),1);writeFileSync(process.env.ARIAS_ANNUAL_TEST_PDF,Buffer.from(full.output('arraybuffer')))
 }
})
test('annual summary counts calendar dates and distinguishes absence evidence and vacation origins',()=>{
 const mk=(work_date,state,extra={})=>({id:work_date,operator_id:op,work_date,state,...extra})
 const ds=[mk('2026-01-03','SHIFT',{start_time:'09:00',end_time:'19:00',planned_minutes:600}),mk('2026-01-04','SHIFT',{start_time:'10:00',end_time:'18:00',planned_minutes:480,comp_rest_minutes:120}),mk('2026-01-05','VACATION_PREVIOUS',{vacation_origin_year:2025}),mk('2026-01-06','VACATION',{vacation_origin_year:2026}),mk('2027-01-01','VACATION_PREVIOUS',{vacation_origin_year:2026}),mk('2026-02-01','MEDICAL_LEAVE',{justification:'DOCUMENTED'}),mk('2026-02-02','MEDICAL_LEAVE',{justification:'UNKNOWN'}),mk('2026-02-03','MEDICAL_LEAVE',{justification:'UNJUSTIFIED'}),mk('2026-02-04','UNJUSTIFIED_ABSENCE')]
 const r=annualStaffRow(opts.operators[0],ds,[],2026,'2026-12-07')
 assert.deepEqual([r.planned,r.shifts,r.vacation,r.vacationPrevious,r.vacationOutside,r.sick,r.sickUnknown,r.sickUnjustified,r.unjustifiedAbsences],[960,2,2,1,1,3,1,1,1])
 assert.ok(annualNotes([r],2026).some(n=>n.includes('baja por revisar')))
})
test('annual summary separates recovered carryover from current generation and payments',()=>{
 const rows=[credit('old','2025-01-01',480,'Anterior'),rest('old-rest','2025-02-01',120,'old',null),rest('current-rest','2026-01-01',240,'old',null),{...credit('payment','2026-02-01',60,'Pago'),entry_type:'PAID',compensates_entry_id:'old'}]
 const r=annualStaffRow(opts.operators[0],[],rows,2026,'2026-12-07')
 assert.deepEqual([r.carry,r.earned,r.totalToCompensate,r.recovered,r.scheduled,r.paid,r.pending,r.unassigned],[360,0,360,240,0,60,60,60])
})

test('sector annual reference is bounded by the published convention and not a debt',()=>{
 assert.equal(sectorAnnualMinutes(2025),1791*60)
 for(const y of [2026,2027,2028])assert.equal(sectorAnnualMinutes(y),1783*60)
 assert.equal(sectorAnnualMinutes(2029),null);assert.equal(sectorAnnualMinutes(2024),null)
 const person={id:op,display_name:'Emerson',weekly_target_minutes:2400,join_date:null}
 const days=Array.from({length:365},(_,i)=>({id:String(i),operator_id:op,hotel_id:'h',work_date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),state:i<222?'SHIFT':'REST',start_time:'10:00',end_time:'18:00',planned_minutes:480,actual_confirmed:false,actual_minutes:null}))
 const w=annualWorkingTime(person,days,[],2026)
 assert.equal(w.net,1776*60);assert.equal(w.difference,-7*60)
 assert.ok(w.reasons.includes('Alta contractual sin confirmar'));assert.equal(w.confirmedShifts,0)
 const incomplete=annualWorkingTime(person,days.slice(74),[],2026)
 assert.equal(incomplete.difference,null)
 assert.equal(annualWorkingTime({...person,weekly_target_minutes:1200},days,[],2026).difference,null)
 const r=annualStaffRow(person,days,[],2026,'2026-12-07')
 assert.equal(workingTimeCells(r).at(-1),'Por conciliar')
})
test('partial recovery is deducted from net planned work only, not from original shift',()=>{
 const person={id:op,display_name:'Antonio',weekly_target_minutes:2400}
 const shift={id:'s',hotel_id:'h',operator_id:op,work_date:'2026-05-26',state:'SHIFT',start_time:'10:00',end_time:'18:00',planned_minutes:480,comp_rest_minutes:120}
 const rows=[{...credit('a','2026-04-02',120,'Test'),hotel_id:'h'},{...rest('r','2026-05-26',120,'a','s'),hotel_id:'h'}]
 const w=annualWorkingTime(person,[shift],rows,2026)
 assert.equal(w.planned,480);assert.equal(w.partialMinutes,120);assert.equal(w.net,360);assert.equal(w.difference,null)
 const confirmed=annualWorkingTime(person,[{...shift,actual_confirmed:true,actual_minutes:360}],rows,2026)
 assert.equal(confirmed.confirmedMinutes,360);assert.equal(confirmed.confirmedShifts,1)
})
test('vacation statement groups contiguous dates across years, and does not subtract earlier entitlements',async()=>{
 const {vacationStatement}=await import('../src/features/staff/staffVacationStatement.ts')
 const make=(work_date,origin,taken)=>({work_date,operator_id:op,state:Number(work_date.slice(0,4))===origin?'VACATION':'VACATION_PREVIOUS',vacation_origin_year:origin,vacation_taken_confirmed:taken})
 const days=[make('2026-01-01',2025,true),make('2026-05-01',2026,true),make('2026-05-02',2026,true),make('2026-05-03',2026,false),make('2026-12-31',2026,false),make('2027-01-01',2026,false),make('2027-03-01',2026,false)]
 const balance={operator_id:op,year:2026,entitlement_days:10,adjustment_days:0,carryover_days:1}
 const s=vacationStatement(days,balance,op,2026,'2026-12-10')
 assert.deepEqual([s.assigned,s.taken,s.pending,s.scheduled,s.unplanned,s.unverified,s.priorTaken],[10,2,8,3,4,1,1])
 assert.deepEqual(s.byYear,{'2026':1,'2027':2})
 assert.ok(s.periods.some(p=>p.start==='2026-12-31'&&p.end==='2027-01-01'&&p.count===2))
 const doc=await buildStaffSectionPdf({...opts,section:'VACACIONES',days,vacations:[balance],asOf:'2026-12-10'})
 const txt=content(doc)
 for(const label of ['Vacaciones 2026','Desde','Hasta','31/12/2026','01/01/2027','01/03/2027','Programadas','Por confirmar','Sin programar'])assert.ok(txt.includes(label),label)
 assert.ok(!txt.includes('(Trabajador)'))
 assert.ok(!txt.includes('(Año de origen)'))
 assert.ok(txt.includes('vacaciones de 2025'))
 assert.equal(vacationStatement(days,undefined,op,2026,'2026-12-10').pending,null)
})
