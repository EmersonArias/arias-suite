import { recoveryStatus } from './staffOvertimeDetails'
import { auditCompensatoryRest } from './staffOvertimeAudit'
import { loadPdfLibraries } from '../../shared/components/reports/loadPdfLibraries'
import { previewPdf } from '../../shared/components/reports/pdfPreview'
import type { StaffDay, StaffOperator, StaffOvertime } from './staffModel'
import { vacationStage } from './staffModel'

function display(iso: string) {
  const parts = iso.split('-')
  return parts.length===3 ? parts[2]+'/'+parts[1]+'/'+parts[0] : iso
}
function time(minutes:number) {return (minutes/60).toLocaleString('es-ES',{maximumFractionDigits:2})+' h'}
function consumption(entry:StaffOvertime,ledger:StaffOvertime[]){
  const used=ledger.filter(e=>e.entry_type==='REST_TAKEN'&&e.compensates_entry_id===entry.id)
  return {minutes:used.reduce((n,e)=>n+e.minutes,0),dates:[...new Set(used.map(e=>e.entry_date))].sort()}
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
      const entries=options.overtime.filter(e=>e.operator_id===person.id)
        .sort((a,b)=>a.entry_date.localeCompare(b.entry_date))
      const addTable=(label:string,columns:string[],rows:string[][],widths:number[])=>{
        if(y>248){doc.addPage();printHeader(person.display_name);y=39}
        doc.setFont('helvetica','bold');doc.setFontSize(12);doc.setTextColor(28,64,87)
        doc.text(label,14,y);doc.setFont('helvetica','normal');doc.setTextColor(0,0,0)
        const firstPage=doc.getCurrentPageInfo().pageNumber
        autoTable(doc,{head:[columns],body:rows.length?rows:[['Sin registros',...columns.slice(1).map(()=>'')]],
          startY:y+3,theme:'grid',styles:{fontSize:8.5,cellPadding:1.6,overflow:'linebreak',valign:'middle'},
          headStyles:{fillColor:[28,64,87]},margin:{top:43,left:14,right:14,bottom:16},
          willDrawPage:()=>{if(doc.getCurrentPageInfo().pageNumber!==firstPage){
            printHeader(person.display_name);doc.setFont('helvetica','bold');doc.setFontSize(11)
            doc.text(label+' (continuación)',14,39);doc.setFont('helvetica','normal')
          }},
          rowPageBreak:'avoid',showHead:'everyPage',
          columnStyles:Object.fromEntries(widths.map((w,i)=>[i,{cellWidth:w}])),
        })
        y=lastY()+9
      }
      const generated=entries.filter(e=>e.entry_type==='EARNED'||e.entry_type==='ADJUSTMENT_PLUS')
      addTable('Horas generadas',['Fecha','Horas','Motivo','Estado'],generated.map(e=>{
        const used=consumption(e,entries).minutes
        const state=used===0?'Pendiente':used>=e.minutes?'Asignado':'Parcial · '+time(used)
        return [display(e.entry_date),time(e.minutes),(e.entry_type==='ADJUSTMENT_PLUS'?'Ajuste positivo: ':'')+e.reason,state]
      }),[27,19,104,32])
      const recovered=entries.filter(e=>e.entry_type==='REST_TAKEN')
      addTable('Horas recuperadas',['Fecha','Horas','Motivo','Estado'],recovered.map(e=>
        [display(e.entry_date),time(e.minutes),e.reason,recoveryStatus(e.entry_date)]
      ),[27,19,104,32])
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
        }),[42,38,102])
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