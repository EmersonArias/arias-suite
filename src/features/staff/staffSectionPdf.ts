import { recoveryStatus } from './staffOvertimeDetails'
import { auditCompensatoryRest } from './staffOvertimeAudit'
import { loadPdfLibraries } from '../../shared/components/reports/loadPdfLibraries'
import { previewPdf } from '../../shared/components/reports/pdfPreview'
import type { StaffDay, StaffOperator, StaffOvertime } from './staffModel'
import { vacationStage } from './staffModel'
import { hotelDay } from '../../shared/maintenance/preventiveSchedule'

function display(iso: string) {
  const parts = iso.split('-')
  return parts.length===3 ? parts[2]+'/'+parts[1]+'/'+parts[0] : iso
}
function time(minutes:number) {return (minutes/60).toLocaleString('es-ES',{maximumFractionDigits:2})+' h'}
function consumption(entry:StaffOvertime,ledger:StaffOvertime[]){
  const used=ledger.filter(e=>['REST_TAKEN','PAID','ADJUSTMENT_MINUS'].includes(e.entry_type)&&e.compensates_entry_id===entry.id)
  return {minutes:used.reduce((n,e)=>n+e.minutes,0),dates:[...new Set(used.map(e=>e.entry_date))].sort()}
}

export function overtimeReportTotals(entries:StaffOvertime[],days:StaffDay[],operatorId:string,year:number,today=hotelDay()){
  const own=entries.filter(e=>e.operator_id===operatorId&&e.entry_date<=year+'-12-31')
  const credit=own.filter(e=>e.entry_type==='EARNED'||e.entry_type==='ADJUSTMENT_PLUS')
  const rest=own.filter(e=>e.entry_type==='REST_TAKEN')
  const sum=(rows:StaffOvertime[])=>rows.reduce((n,e)=>n+e.minutes,0)
  const yearStart=year+'-01-01'
  const generatedPrevious=sum(credit.filter(e=>e.entry_date<yearStart))
  const generatedCurrent=sum(credit.filter(e=>e.entry_date>=yearStart))
  const generated=generatedPrevious+generatedCurrent
  const assigned=credit.reduce((n,e)=>n+Math.min(e.minutes,Math.max(0,consumption(e,own).minutes)),0)
  const recoveredPrevious=sum(rest.filter(e=>e.entry_date<yearStart&&e.entry_date<=today))
  const recoveredCurrent=sum(rest.filter(e=>e.entry_date>=yearStart&&e.entry_date<=today))
  const recovered=recoveredPrevious+recoveredCurrent
  const scheduled=sum(rest.filter(e=>e.entry_date>today))
  const settled=own.filter(e=>e.entry_type==='PAID'||e.entry_type==='ADJUSTMENT_MINUS')
  const pending=sum(credit.filter(e=>e.entry_date<=today))-recovered-sum(settled.filter(e=>e.entry_date<=today))
  const available=generated-recovered-scheduled-sum(settled)
  const audit=auditCompensatoryRest(days,own,operatorId,year)
  const calendarMinutes=(scheduled:boolean)=>audit.restDays
    .filter(d=>(d.work_date>today)===scheduled)
    .reduce((n,d)=>n+sum(audit.movementsByDay.get(d.id)??[]),0)
  const calendarRecovered=calendarMinutes(false)
  const calendarScheduled=calendarMinutes(true)
  // Classify actual recoveries by the date of the linked credit, not by the recovery year.
  const creditById=new Map(credit.map(e=>[e.id,e]))
  // An actual debit belongs to the year of its linked credit, not its own date.
  let pendingPrevious=sum(credit.filter(e=>e.entry_date<yearStart&&e.entry_date<=today))
  let pendingCurrent=sum(credit.filter(e=>e.entry_date>=yearStart&&e.entry_date<=today))
  let pendingUnknownOrigin=0
  for(const debit of [...rest,...settled].filter(e=>e.entry_date<=today)){
    const source=creditById.get(debit.compensates_entry_id??'')
    if(!source||source.entry_date>debit.entry_date)pendingUnknownOrigin-=debit.minutes
    else if(source.entry_date<yearStart)pendingPrevious-=debit.minutes
    else pendingCurrent-=debit.minutes
  }
  const openingBalance=sum(credit.filter(e=>e.entry_date<yearStart))-
    sum([...rest,...settled].filter(e=>e.entry_date<yearStart))
  const actualCalendar=audit.restDays.filter(d=>d.work_date<=today)
    .flatMap(d=>(audit.movementsByDay.get(d.id)??[]).map(e=>({e,day:d.work_date})))
  let calendarFromPrevious=0,calendarFromCurrent=0,calendarUnknownOrigin=0
  for(const {e,day} of actualCalendar){
    const origin=creditById.get(e.compensates_entry_id??'')
    if(!origin||e.entry_date!==day||origin.entry_date>day)calendarUnknownOrigin+=e.minutes
    else if(origin.entry_date<yearStart)calendarFromPrevious+=e.minutes
    else calendarFromCurrent+=e.minutes
  }
  return {generated,generatedPrevious,generatedCurrent,assigned,unassigned:generated-assigned,recovered,recoveredPrevious,recoveredCurrent,scheduled,pending,available,calendarRecovered,calendarScheduled,calendarFromPrevious,calendarFromCurrent,calendarUnknownOrigin,openingBalance,pendingPrevious,pendingCurrent,pendingUnknownOrigin}
}
export async function buildStaffSectionPdf(options:{
  section:'EXTRAS'|'VACACIONES'|'BAJAS',
  hotelName:string,year:number,operators:StaffOperator[],days:StaffDay[],
  overtime:StaffOvertime[],operatorId:string,operatorIds?:string[],statusFilter?:string
}) {
  const { jsPDF, autoTable } = await loadPdfLibraries()
  const doc=new jsPDF({unit:'mm',format:'a4',compress:true})
  const heading=options.section==='EXTRAS'?'Horas extras':options.section==='VACACIONES'?'Vacaciones':'Bajas y ausencias'
  const people=options.operators.filter(p=>options.operatorIds!==undefined
    ?options.operatorIds.includes(p.id)
    :options.operatorId==='ALL'||p.id===options.operatorId)
  const names=new Map(options.operators.map(p=>[p.id,p.display_name]))
  const title=heading+' · '+options.year
  if(options.section==='EXTRAS'){
    const printHeader=(operator:string)=>{
      doc.setTextColor(28,64,87);doc.setFont('helvetica','bold')
      doc.setFontSize(11);doc.text('Operario: '+operator,14,15)
      doc.setFontSize(18);doc.text(title,14,24)
      doc.setFont('helvetica','normal');doc.setFontSize(9)
      doc.setTextColor(75,85,99)
      doc.text(options.hotelName+' · Emitido '+new Date().toLocaleDateString('es-ES'),14,31)
      doc.setTextColor(0,0,0)
    }
    const lastY=()=> (doc as typeof doc & {lastAutoTable?:{finalY:number}}).lastAutoTable?.finalY??35
    for(const [index,person] of people.entries()){
      if(index>0)doc.addPage()
      printHeader(person.display_name)
      let y=39
      const entries=options.overtime.filter(e=>e.operator_id===person.id&&e.entry_date<=options.year+'-12-31')
        .sort((a,b)=>a.entry_date.localeCompare(b.entry_date))
      const totals=overtimeReportTotals(entries,options.days,person.id,options.year)
      const priorLabel=(types:string[])=>{
        const years=[...new Set(entries.filter(e=>e.entry_date<options.year+'-01-01'&&types.includes(e.entry_type)).map(e=>e.entry_date.slice(0,4)))]
        return years.length===1?years[0]:'años anteriores'
      }
      const generatedPriorLabel=priorLabel(['EARNED','ADJUSTMENT_PLUS'])
      const addSummary=(items:[string,number][],label:string)=>{
        const w=182/items.length, padding=2
        doc.setFont('helvetica','normal');doc.setFontSize(7.5)
        const labels=items.map(([caption])=>doc.splitTextToSize(caption,w-2*padding) as string[])
        const lines=Math.max(...labels.map(x=>x.length))
        const h=10+Math.max(0,lines-1)*3.1
        if(y+2+h>279){doc.addPage();printHeader(person.display_name);y=39
          doc.setFont('helvetica','bold');doc.setFontSize(11);doc.setTextColor(28,64,87)
          doc.text(label+' - Totales',14,y);y+=3
        }
        const top=y+2
        doc.setFillColor(232,240,245);doc.setDrawColor(169,190,204)
        doc.setLineWidth(0.25);doc.rect(14,top,182,h,'FD')
        items.forEach(([,minutes],i)=>{
          const x=14+i*w
          if(i>0)doc.line(x,top,x,top+h)
          doc.setTextColor(28,64,87);doc.setFont('helvetica','normal');doc.setFontSize(7.5)
          doc.text(labels[i],x+padding,top+3.4,{lineHeightFactor:1.15})
          doc.setFont('helvetica','bold');doc.setFontSize(10)
          doc.text(time(minutes),x+padding,top+h-2)
        })
        doc.setFont('helvetica','normal');doc.setTextColor(0,0,0)
        y=top+h+7
      }
      const addTable=(label:string,columns:string[],rows:string[][],widths:number[],summary?:[string,number][])=>{
        if(y>248){doc.addPage();printHeader(person.display_name);y=39}
        doc.setFont('helvetica','bold');doc.setFontSize(12);doc.setTextColor(28,64,87)
        doc.text(label,14,y);doc.setFont('helvetica','normal');doc.setTextColor(0,0,0)
        const firstPage=doc.getCurrentPageInfo().pageNumber
        autoTable(doc,{head:[columns],body:rows.length?rows:[['Sin registros',...columns.slice(1).map(()=>'')]],
          startY:y+3,theme:'grid',styles:{fontSize:8.5,cellPadding:1.15,overflow:'linebreak',valign:'middle'},
          headStyles:{fillColor:[28,64,87]},margin:{top:43,left:14,right:14,bottom:16},
          willDrawPage:()=>{if(doc.getCurrentPageInfo().pageNumber!==firstPage){
            printHeader(person.display_name);doc.setFont('helvetica','bold');doc.setFontSize(11)
            doc.text(label+' (continuación)',14,39);doc.setFont('helvetica','normal')
          }},
          rowPageBreak:'avoid',showHead:'everyPage',
          columnStyles:Object.fromEntries(widths.map((w,i)=>[i,{cellWidth:w}])),
        })
        y=lastY()
        if(summary)addSummary(summary,label)
        else y+=9
      }
      const generated=entries.filter(e=>e.entry_type==='EARNED'||e.entry_type==='ADJUSTMENT_PLUS')
      addTable('Horas generadas',['Fecha','Horas','Motivo','Estado'],generated.map(e=>{
        const used=consumption(e,entries).minutes
        const state=used===0?'Pendiente':used>=e.minutes?'Asignado':'Parcial · '+time(used)
        return [display(e.entry_date),time(e.minutes),(e.entry_type==='ADJUSTMENT_PLUS'?'Ajuste positivo: ':'')+e.reason,state]
      }),[27,19,104,32],[
        ['Generadas en '+generatedPriorLabel,totals.generatedPrevious],['Generadas en '+options.year,totals.generatedCurrent],['Total horas generadas',totals.generated],['Total horas asignadas',totals.assigned],['Horas pendientes de asignar',totals.unassigned],
      ])
      const recovered=entries.filter(e=>e.entry_type==='REST_TAKEN')
      addTable('Horas recuperadas',['Fecha','Horas','Motivo','Estado'],recovered.map(e=>
        [display(e.entry_date),time(e.minutes),e.reason,recoveryStatus(e.entry_date)]
      ),[27,19,104,32],[
        ['Total horas recuperadas acumuladas',totals.recovered],['Horas programadas',totals.scheduled],['Horas pendientes de disfrutar',totals.pending],
      ])
      const audit=auditCompensatoryRest(options.days,entries,person.id,options.year)
      addTable('Recuperaciones registradas en el cuadrante · '+options.year,
        ['Día disfrutado','Horas recuperadas','Horas generadas el'],
        [...audit.restDays].sort((a,b)=>a.work_date.localeCompare(b.work_date)).map(day=>{
          const applied=audit.movementsByDay.get(day.id)??[]
          return [
            display(day.work_date)+(recoveryStatus(day.work_date)==='Programada'?' (Programado)':''),
            applied.length?time(applied.reduce((sum,e)=>sum+e.minutes,0)):'Por comprobar',
            applied.length?applied.map(e=>{
              const origin=audit.earnedById.get(e.compensates_entry_id??'')
              return origin?display(origin.entry_date)+' ('+time(e.minutes)+')':'Origen sin localizar'
            }).join(' + '):'Sin origen identificado',
          ]
        }),[42,38,102],[
          ['Recuperadas de '+generatedPriorLabel+' en '+options.year,totals.calendarFromPrevious],['Recuperadas de '+options.year+' en '+options.year,totals.calendarFromCurrent],['Total horas recuperadas '+options.year,totals.calendarRecovered],['Horas programadas '+options.year,totals.calendarScheduled],['Horas pendientes de disfrutar',totals.pending],
        ])
      if(y>274){doc.addPage();printHeader(person.display_name);y=39}
      doc.setFont('helvetica','bold');doc.setFontSize(8.5);doc.setTextColor(28,64,87)
      doc.text('Saldo al iniciar '+options.year+': '+time(totals.openingBalance)+
        '  |  Pendientes de '+generatedPriorLabel+': '+time(totals.pendingPrevious)+
        '  |  Pendientes de '+options.year+': '+time(totals.pendingCurrent),14,y-2)
      y+=4
      doc.setFont('helvetica','normal');doc.setFontSize(7.5);doc.setTextColor(75,85,99)
      doc.text('El saldo pendiente es acumulado e incluye las horas programadas que aún no se han disfrutado.',14,y-2)
      if(totals.pendingUnknownOrigin){
        y+=4
        if(y>274){doc.addPage();printHeader(person.display_name);y=39}
        doc.setFontSize(7.5);doc.setTextColor(140,55,30)
        doc.text('Ajuste del saldo sin origen vinculado: '+time(totals.pendingUnknownOrigin)+'.',14,y-2)
      }
      if(totals.calendarUnknownOrigin){
        y+=4
        if(y>274){doc.addPage();printHeader(person.display_name);y=39}
        doc.setFontSize(7.5);doc.setTextColor(140,55,30)
        doc.text('Horas recuperadas con origen sin verificar: '+time(totals.calendarUnknownOrigin)+'.',14,y-2)
      }
      if(totals.calendarRecovered!==totals.recoveredCurrent){
        y+=4
        if(y>274){doc.addPage();printHeader(person.display_name);y=39}
        doc.setFontSize(7.5);doc.setTextColor(140,55,30)
        doc.text('Recuperadas en el registro de '+options.year+': '+time(totals.recoveredCurrent)+
          '. Diferencia con el cuadrante: '+time(totals.recoveredCurrent-totals.calendarRecovered)+'.',14,y-2)
      }
      doc.setTextColor(0,0,0);y+=5
      const other=entries.filter(e=>!['EARNED','ADJUSTMENT_PLUS','REST_TAKEN'].includes(e.entry_type))
      if(other.length)addTable('Abonos y otros ajustes',['Fecha','Horas','Motivo','Estado'],other.map(e=>[
        display(e.entry_date),time(e.minutes),e.reason,e.entry_type==='PAID'?'Abonado':e.entry_type==='ADJUSTMENT_MINUS'?'Ajuste negativo':e.entry_type
      ]),[27,19,104,32])
      if(audit.issues.length||audit.unlinked.length){
        if(y>270){doc.addPage();printHeader(person.display_name);y=39}
        doc.setFontSize(8);doc.setTextColor(140,55,30)
        doc.text('Avisos: '+audit.issues.length+' discrepancias; '+audit.unlinked.length+' días sin vínculo.',14,y)
      }
    }
    if(!people.length){printHeader('Sin operarios seleccionados')}
    const pages=doc.getNumberOfPages()
    for(let i=1;i<=pages;i++){
      doc.setPage(i);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(75,85,99)
      doc.text('Arias Suite · Informe interno',14,290)
      doc.text(i+' / '+pages,196,290,{align:'right'})
    }
    return doc
  }
  doc.setFontSize(16);doc.text(title,14,18)
  doc.setFontSize(9);doc.text(options.hotelName+' · Emitido '+new Date().toLocaleDateString('es-ES'),14,25)
  let head:string[]=[]
  let body:string[][]=[]
  {
    head=['Trabajador','Fecha','Estado','Detalle']
    body=options.days.filter(d=>d.work_date.startsWith(String(options.year))&&
       people.some(p=>p.id===d.operator_id)&&
       (options.section==='VACACIONES'?['VACATION','VACATION_PREVIOUS'].includes(d.state):
         ['MEDICAL_LEAVE','UNJUSTIFIED_ABSENCE','PERSONAL_DAY','PERMISSION'].includes(d.state)))
      .filter(d=>options.section!=='VACACIONES'||!options.statusFilter||options.statusFilter==='ALL'||vacationStage(d)===options.statusFilter)
      .sort((a,b)=>a.work_date.localeCompare(b.work_date)).map(d=>[
        names.get(d.operator_id)||'—',display(d.work_date),
        options.section==='VACACIONES'?(d.state==='VACATION_PREVIOUS'?'Vac. año anterior':'Vacaciones'):
          ({MEDICAL_LEAVE:'Baja',UNJUSTIFIED_ABSENCE:'Falta no justificada',PERSONAL_DAY:'Asuntos propios',PERMISSION:d.source_code||'Permiso'} as Record<string,string>)[d.state]||d.state,
        options.section==='VACACIONES'?vacationStage(d)==='TAKEN'?'Disfrutadas':vacationStage(d)==='UPCOMING'?'Pendientes':'Por confirmar':
          ({DOCUMENTED:'Documentada',PENDING:'Pendiente',UNJUSTIFIED:'No justificada',UNKNOWN:'Sin verificar'} as Record<string,string>)[d.state==='UNJUSTIFIED_ABSENCE'?'UNJUSTIFIED':d.justification]||'Sin verificar'
      ])
  }
  autoTable(doc,{head:[head],body:body.length?body:[['Sin registros para el período',...head.slice(1).map(()=>'')]],
    startY:30,theme:'grid',styles:{fontSize:8,cellPadding:1.8,overflow:'linebreak'},
    headStyles:{fillColor:[28,64,87]},margin:{left:11,right:11,bottom:16},
    didDrawPage:()=>{doc.setFontSize(8);doc.text('Arias Suite · Informe interno',12,290)}
  })
  return doc
}

export async function staffSectionPdf(options:Parameters<typeof buildStaffSectionPdf>[0]) {
  const doc=await buildStaffSectionPdf(options)
  previewPdf(doc,'arias_suite_'+options.section.toLowerCase()+'_'+options.year+'.pdf')
}