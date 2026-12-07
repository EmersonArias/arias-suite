import { loadPdfLibraries } from '../../shared/components/reports/loadPdfLibraries'
import { previewPdf } from '../../shared/components/reports/pdfPreview'
import { hours,isVacationState,plannedMinutes,vacationOriginYear,type StaffDay,type StaffOperator,type StaffOvertime } from './staffModel'
import { annualOvertimeStatement } from './staffSectionPdf'
import { hotelDay } from '../../shared/maintenance/preventiveSchedule'

export function annualStaffRow(operator:StaffOperator,days:StaffDay[],overtime:StaffOvertime[],year:number,today=hotelDay()){
 const own=days.filter(d=>d.operator_id===operator.id&&d.work_date.startsWith(String(year)))
 const shifts=own.filter(d=>d.state==='SHIFT')
 const vacation=own.filter(d=>isVacationState(d.state))
 const sick=own.filter(d=>d.state==='MEDICAL_LEAVE')
 const annual=annualOvertimeStatement(overtime,days,operator.id,year,today)
 const paid=annual.currentDebits.filter(e=>e.entry_type==='PAID').reduce((n,e)=>n+e.minutes,0)
 return {
  operator,planned:shifts.reduce((n,d)=>n+plannedMinutes(d),0),shifts:shifts.length,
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
 return doc
}
export async function exportAnnualStaffPdf(input:{year:number;hotelName:string;rows:AnnualRow[]}){
 previewPdf(await buildAnnualStaffPdf(input),'arias_suite_resumen_anual_'+input.year+'.pdf')
}