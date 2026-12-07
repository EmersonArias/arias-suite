import { loadPdfLibraries } from '../../shared/components/reports/loadPdfLibraries'
import { previewPdf } from '../../shared/components/reports/pdfPreview'
import { hours,isVacationState,plannedMinutes,vacationOriginYear,type StaffDay,type StaffOperator,type StaffOvertime } from './staffModel'
import { partialRecoveryByDay } from './staffOvertimeAudit'
import { annualOvertimeStatement } from './staffSectionPdf'
import { hotelDay } from '../../shared/maintenance/preventiveSchedule'

// Resolución EMT/774/2026, DOGC 23-03-2026, art. 28 A: máximo de trabajo efectivo.
export function sectorAnnualMinutes(year:number):number|null{
 return year===2025?1791*60:year>=2026&&year<=2028?1783*60:null
}
export function annualWorkingTime(operator:StaffOperator,days:StaffDay[],overtime:StaffOvertime[],year:number){
 const own=days.filter(d=>d.operator_id===operator.id&&d.work_date.startsWith(String(year)))
 const shifts=own.filter(d=>d.state==='SHIFT')
 const planned=shifts.reduce((n,d)=>n+plannedMinutes(d),0)
 const partial=partialRecoveryByDay(own,overtime)
 const partialMinutes=shifts.reduce((n,d)=>n+(partial.get(d.id)??[]).reduce((a,e)=>a+e.minutes,0),0)
 const net=planned-partialMinutes
 const reference=sectorAnnualMinutes(year)
 const totalDays=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/86400000
 const completeCalendar=new Set(own.map(d=>d.work_date)).size===totalDays
 const confirmed=shifts.filter(d=>d.actual_confirmed&&d.actual_minutes!=null)
 const confirmedMinutes=confirmed.reduce((n,d)=>n+(d.actual_minutes??0),0)
 const absences=own.filter(d=>['MEDICAL_LEAVE','PERMISSION','PERSONAL_DAY','UNJUSTIFIED_ABSENCE','OTHER','UNASSIGNED'].includes(d.state)).length
 const comparable=reference!==null&&operator.weekly_target_minutes===2400&&completeCalendar&&!(operator.join_date&&operator.join_date>year+'-01-01')
 const difference=comparable?net-reference!:null
 const reasons:string[]=[]
 if(reference===null)reasons.push('Convenio del año por verificar')
 if(operator.weekly_target_minutes!==2400)reasons.push('Jornada contractual por revisar')
 if(!completeCalendar)reasons.push('Cuadrante incompleto')
 if(!operator.join_date)reasons.push('Alta contractual sin confirmar')
 else if(operator.join_date>year+'-01-01')reasons.push('Alta durante el ejercicio')
 if(absences)reasons.push(absences+' días de incidencias/ausencias por conciliar')
 if(confirmed.length!==shifts.length||!shifts.length)reasons.push('Fichajes incompletos')
 return {reference,planned,partialMinutes,net,confirmedMinutes,confirmedShifts:confirmed.length,shifts:shifts.length,difference,reasons}
}
export const workingTimeHeaders=['Operario','Máximo convenio (40 h/sem.)','Turnos previstos (h)','Recup. parcial','Trabajo previsto neto','Trabajo confirmado (parcial)','Diferencia orientativa','Saldo contractual']
export function workingTimeCells(row:AnnualRow){
 const w=row.workingTime
 return [row.operator.display_name,w.reference===null?'Por verificar':hours(w.reference),hours(w.planned),hours(w.partialMinutes),hours(w.net),w.confirmedShifts?hours(w.confirmedMinutes)+' ('+w.confirmedShifts+'/'+w.shifts+' turnos)':'Sin confirmar',w.difference===null?'No comparable':(w.difference>0?'+':'')+hours(w.difference),'Por conciliar']
}
export function annualStaffRow(operator:StaffOperator,days:StaffDay[],overtime:StaffOvertime[],year:number,today=hotelDay()){
 const own=days.filter(d=>d.operator_id===operator.id&&d.work_date.startsWith(String(year)))
 const shifts=own.filter(d=>d.state==='SHIFT')
 const vacation=own.filter(d=>isVacationState(d.state))
 const sick=own.filter(d=>d.state==='MEDICAL_LEAVE')
 const annual=annualOvertimeStatement(overtime,days,operator.id,year,today)
 const paid=annual.currentDebits.filter(e=>e.entry_type==='PAID').reduce((n,e)=>n+e.minutes,0)
 return {
  operator,workingTime:annualWorkingTime(operator,days,overtime,year),planned:shifts.reduce((n,d)=>n+plannedMinutes(d),0),shifts:shifts.length,
  vacation:vacation.length,vacationPrevious:vacation.filter(d=>{const origin=vacationOriginYear(d);return origin!==null&&origin<year}).length,
  vacationUnknown:vacation.filter(d=>vacationOriginYear(d)===null).length,
  vacationOutside:days.filter(d=>d.operator_id===operator.id&&isVacationState(d.state)&&!d.work_date.startsWith(String(year))&&vacationOriginYear(d)===year).length,
  sick:sick.length,sickUnjustified:sick.filter(d=>d.justification==='UNJUSTIFIED').length,
  sickUnknown:sick.filter(d=>['UNKNOWN','PENDING'].includes(d.justification)).length,
  unjustifiedAbsences:own.filter(d=>d.state==='UNJUSTIFIED_ABSENCE').length,
  carry:annual.openingBalance,earned:annual.generated,totalToCompensate:annual.total,
  recovered:annual.recovered,scheduled:annual.scheduled,paid,adjustedMinus:annual.settled-paid,
  pending:annual.pending,unassigned:annual.unassigned,
 }
}
export type AnnualRow=ReturnType<typeof annualStaffRow>
export const annualHeaders=(year:number)=>[
 'Operario','Horas previstas','Turnos','Vacaciones en '+year,'Bajas','Bajas médicas sin justificar','Faltas no justificadas',
 'Arrastre anterior','H. extra generadas '+year,'Total a compensar','Disfrutadas','Programadas','Pagadas','Pend. disfrutar','Pend. asignar',
]
export function annualCells(row:AnnualRow){
 return [row.operator.display_name,hours(row.planned),String(row.shifts),
  String(row.vacation)+' d'+(row.vacationPrevious?' ('+row.vacationPrevious+' anteriores)':''),
  row.sick+' d',row.sickUnjustified+' d',row.unjustifiedAbsences+' d',
  ...[row.carry,row.earned,row.totalToCompensate,row.recovered,row.scheduled,row.paid,row.pending,row.unassigned].map(hours)]
}
export function annualNotes(rows:AnnualRow[],year:number){
 const result=[
  'Horas previstas: duración de los turnos del cuadrante, no fichajes. Vacaciones: días previstos dentro de '+year+'.',
  'Pendientes de disfrutar = total a compensar menos disfrutes, pagos y ajustes negativos. Incluyen las programadas.',
  'Pendientes de asignar = pendientes de disfrutar menos las horas programadas.',
 ]
 for(const r of rows){
  const notes:string[]=[]
  if(r.vacationOutside)notes.push(r.vacationOutside+' días de vacaciones del ejercicio previstos fuera del año mostrado (período consultado)')
  if(r.vacationUnknown)notes.push(r.vacationUnknown+' días de vacaciones sin origen confirmado')
  if(r.sickUnknown)notes.push(r.sickUnknown+' días de baja por revisar (no clasificados como injustificados)')
  if(r.adjustedMinus)notes.push('ajustes negativos: '+hours(r.adjustedMinus))
  if(notes.length)result.push(r.operator.display_name+': '+notes.join('; ')+'.')
 }
 return result
}
export function workingTimeNotes(rows:AnnualRow[],year:number){
 return [
  sectorAnnualMinutes(year)===null?'Jornada máxima del ejercicio '+year+': pendiente de verificar convenio.':'Convenio de hostelería y turismo de Cataluña, Resolución EMT/774/2026, art. 28 A. Jornada máxima '+year+': '+hours(sectorAnnualMinutes(year))+'. No es deuda automática.',
  'Trabajo previsto neto = turnos previstos menos recuperaciones parciales. No incluye horas extras ni acredita trabajo efectivo.',
  'Diferencia orientativa = trabajo previsto neto menos máximo sectorial. No es saldo exigible; faltan datos contractuales, fichajes y horas computables de ausencias.',
  ...rows.filter(r=>r.workingTime.reasons.length).map(r=>r.operator.display_name+': '+r.workingTime.reasons.join('; ')+'.'),
 ]
}
export async function buildAnnualStaffPdf(input:{year:number;hotelName:string;rows:AnnualRow[]}){
 const {jsPDF,autoTable}=await loadPdfLibraries()
 const doc=new jsPDF({unit:'mm',format:'a4',orientation:'landscape',compress:true})
 doc.setProperties({title:'Resumen anual de personal · '+input.year,subject:'Cuadrante y saldos de horas extras del ejercicio'})
 doc.setFontSize(16);doc.text('Planificador · Resumen anual '+input.year,12,16)
 doc.setFontSize(9);doc.text(input.hotelName+' · Emitido '+new Date().toLocaleDateString('es-ES'),12,22)
 const head=annualHeaders(input.year),body=input.rows.map(annualCells)
 autoTable(doc,{
  startY:28,theme:'grid',margin:{left:9,right:9,bottom:18},head:[head],
  body:body.length?body:[head.map((_,i)=>i===0?'Sin registros':'')],
  styles:{fontSize:7.5,cellPadding:1.6,overflow:'linebreak'},
  headStyles:{fillColor:[26,63,84]},
  columnStyles:{0:{cellWidth:21},1:{cellWidth:19},2:{cellWidth:13},3:{cellWidth:23},4:{cellWidth:13},5:{cellWidth:23},6:{cellWidth:21},7:{cellWidth:17},8:{cellWidth:20},9:{cellWidth:17},10:{cellWidth:20},11:{cellWidth:21},12:{cellWidth:15},13:{cellWidth:18},14:{cellWidth:18}},
  didDrawPage:()=>{doc.setFontSize(8);doc.text('Arias Suite · Documento interno',10,197)},
 })
 let y=((doc as typeof doc&{lastAutoTable?:{finalY:number}}).lastAutoTable?.finalY??175)+6
 doc.setFontSize(8)
 for(const note of annualNotes(input.rows,input.year)){
  const lines=doc.splitTextToSize(note,277) as string[]
  if(y+lines.length*3.5>188){doc.addPage();doc.setFontSize(8);doc.text('Arias Suite · Documento interno',10,197);y=15}
  doc.text(lines,10,y);y+=lines.length*3.5+1.5
 }
 if(y>140){doc.addPage();y=15}
 doc.setFontSize(11);doc.setFont('helvetica','bold');doc.text('Control de jornada anual',10,y+3);doc.setFont('helvetica','normal')
 autoTable(doc,{startY:y+7,theme:'grid',margin:{left:9,right:9,bottom:18},head:[workingTimeHeaders],body:input.rows.map(workingTimeCells),styles:{fontSize:8,cellPadding:1.6,overflow:'linebreak'},headStyles:{fillColor:[26,63,84]},didDrawPage:()=>{doc.setFontSize(8);doc.text('Arias Suite · Documento interno',10,197)}})
 y=((doc as typeof doc&{lastAutoTable?:{finalY:number}}).lastAutoTable?.finalY??175)+6
 doc.setFontSize(8)
 for(const note of workingTimeNotes(input.rows,input.year)){
  const lines=doc.splitTextToSize(note,277) as string[]
  if(y+lines.length*3.5>188){doc.addPage();doc.setFontSize(8);doc.text('Arias Suite · Documento interno',10,197);y=15}
  doc.text(lines,10,y);y+=lines.length*3.5+1.5
 }
 return doc
}
export async function exportAnnualStaffPdf(input:{year:number;hotelName:string;rows:AnnualRow[]}){
 previewPdf(await buildAnnualStaffPdf(input),'arias_suite_resumen_anual_'+input.year+'.pdf')
}