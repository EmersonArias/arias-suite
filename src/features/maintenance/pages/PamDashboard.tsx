import { Component, useEffect, useMemo, useState, type ReactNode, type ErrorInfo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarDays, ClipboardList, FileText, Building2, Wrench, RefreshCw, ChevronRight, AlertCircle, Search } from 'lucide-react'
import BrandLogo from '../../../shared/components/branding/BrandLogo'
import { BackButton, HomeButton } from '../../../shared/components/navigation/NavigationButtons'
import { useHotelDay } from '../../../shared/maintenance/useHotelDay'
import { hotelDay } from '../../../shared/maintenance/preventiveSchedule'
import { loadPdfLibraries } from '../../../shared/components/reports/loadPdfLibraries'
import { previewPdf } from '../../../shared/components/reports/pdfPreview'
import { bookDefinitions } from '../../technicalbooks/bookDefinitions'

export type Plan = { id: string; apparatus_registry_id: string | null; code: string; name: string; maintenance_type: string; external_company: string | null; provider_id: string | null; periodicity_value: number | null; periodicity_unit: string | null; next_due_date: string | null; start_date: string | null; booking_required: boolean; schedule_notes: string | null }
export type Asset = { id: string; source_id: number | null; code: string; name: string; plant: string | null; location: string | null; maintenance: string | null }
export type Job = { id: string; maintenance_plan_id: string; scheduled_date: string | null; plan_year: number; month_number: number; week_slot: number; status: string }
export type Execution = { id: string; maintenance_plan_id: string; scheduled_date: string | null; executed_at: string | null; result: string }
export type Binding = { id?: string; plan_id: string; book_id: string }
export type SourceLink = { id: string; maintenance_plan_id: string; mark_code: string; plan_year: number }
export type Provider = { id: string; trade_name: string | null; legal_name: string | null }
export type Dataset = { plans: Plan[]; assets: Asset[]; jobs: Job[]; executions: Execution[]; bindings: Binding[]; links: SourceLink[]; providers: Provider[] }
const empty: Dataset = { plans: [], assets: [], jobs: [], executions: [], bindings: [], links: [], providers: [] }
const months = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const frequencies = ['Diario','Semanal','Quincenal','Mensual','Bimensual','Trimestral','Semestral','Anual','Según necesidad','Otra / sin definir']
const actionLabels: Record<string,string> = { F:'Ficha de revisión', EXT:'Mantenimiento externo', RG:'Revisión general', L:'Limpieza', LF:'Limpieza de filtros', E:'Engrase', CP:'Control de presiones', DE:'Dosificación de enzimas' }
const fieldClass = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900'
const btn = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40'
const validResults = new Set(['COMPLETED','COMPLETED_WITH_ISSUES','NOT_CONFORM'])
const dateText = (date: string | null | undefined) => date ? date.slice(0,10).split('-').reverse().join('/') : '—'
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es')
const cleanName = (s: string) => s.replace(/^_+/, '').replace(/^R-SSTT-\d+-\d+\s*/i, '').trim()
function frequency(p: Plan) {
  const v=p.periodicity_value, u=p.periodicity_unit
  if (u==='DAY' && v===1) return 'Diario'
  if (u==='WEEK' && v===1) return 'Semanal'
  if (u==='WEEK' && v===2) return 'Quincenal'
  if (u==='MONTH') return ({1:'Mensual',2:'Bimensual',3:'Trimestral',6:'Semestral'} as Record<number,string>)[v || 0] || 'Otra / sin definir'
  if (u==='YEAR' && v===1) return 'Anual'
  if (u==='VARIABLE') return 'Según necesidad'
  return 'Otra / sin definir'
}
function periodDetail(p: Plan) {
  const f = frequency(p)
  if (f !== 'Otra / sin definir') return f
  const unit = ({DAY:'días',WEEK:'semanas',MONTH:'meses',YEAR:'años'} as Record<string,string>)[p.periodicity_unit || '']
  return p.periodicity_value && unit ? 'Cada '+p.periodicity_value+' '+unit : 'Sin definir'
}
function bookTitle(id: string) { const b=bookDefinitions.find(x=>x.id===id); return b ? b.code+' · '+b.title : id==='pool'?'Piscina exterior':id==='spa'?'Piscina SPA':id }
function bookHref(id: string) { return id==='pool'?'/pools':id==='spa'?'/spa':'/registros-tecnicos/libros/'+encodeURIComponent(id) }
function status(p: Plan, today: string, last?: Execution) {
  if(last?.executed_at && hotelDay(new Date(last.executed_at))===today) return last.result==='COMPLETED'?'Realizada hoy':last.result==='COMPLETED_WITH_ISSUES'?'Con incidencias hoy':'No conforme hoy'
  if(!p.next_due_date) return 'Sin fecha confirmada'
  return p.next_due_date<today?'Vencida':p.next_due_date===today?'Toca hoy':'Programada'
}
function badge(s:string) { return s==='Vencida'||s==='No conforme hoy'?'bg-rose-100 text-rose-800':s==='Toca hoy'||s==='Con incidencias hoy'?'bg-amber-100 text-amber-900':s==='Realizada hoy'?'bg-emerald-100 text-emerald-800':s==='Programada'?'bg-sky-100 text-sky-800':'bg-slate-100 text-slate-700' }
function indexBy<T>(rows:T[], key:(r:T)=>string) { const map=new Map<string,T[]>(); for(const row of rows){const k=key(row);const a=map.get(k)||[];a.push(row);map.set(k,a)}return map }
export class PamErrorBoundary extends Component<{ children: ReactNode }, { message: string; attempt: number }> {
  state = { message: '', attempt: 0 }
  static getDerivedStateFromError(error: unknown) {
    return { message: error instanceof Error ? error.message : 'Error inesperado de visualización' }
  }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('PAM: error de visualización', error, info.componentStack) }
  render() {
    if (this.state.message) return <section role="alert" className="m-4 rounded-2xl border border-amber-200 bg-white p-5 text-slate-900">
      <h1 className="text-xl font-bold">No se ha podido mostrar el PAM</h1>
      <p className="mt-2 text-sm">Tus registros no se han modificado. Puedes reintentar o consultar la matriz original.</p>
      <p className="mt-2 break-words rounded-lg bg-slate-100 p-3 font-mono text-xs">{this.state.message}</p>
      <div className="mt-4 flex flex-wrap gap-3"><button type="button" className={btn} onClick={()=>this.setState(s=>({message:'',attempt:s.attempt+1}))}>Reintentar</button><Link className={btn} to="/registros-tecnicos/libros/plan-anual?vista=origen">Matriz original</Link><Link className={btn} to="/maintenance">Volver a mantenimiento</Link></div>
    </section>
    return <div key={this.state.attempt}>{this.props.children}</div>
  }
}
type DashboardProps = { hotel: {id:string;name:string}|null; loadDataset:(hotelId:string)=>Promise<Dataset>; embedded?:boolean; preview?:boolean }
export function PamDashboard({ hotel, loadDataset, embedded=false, preview=false }: DashboardProps) {
  const navigate=useNavigate(), today=useHotelDay()
  const [data,setData]=useState<Dataset>(empty), [loading,setLoading]=useState(true), [error,setError]=useState(''), [attempt,setAttempt]=useState(0)
  const [search,setSearch]=useState(''), [freq,setFreq]=useState('ALL'), [kind,setKind]=useState('ALL'), [companyFilter,setCompanyFilter]=useState('ALL'), [stateFilter,setStateFilter]=useState('ALL')
  const [month,setMonth]=useState(0), [year,setYear]=useState(Number(today.slice(0,4))), [view,setView]=useState<'overview'|'list'|'calendar'>('overview'), [exporting,setExporting]=useState(false)
  const [expanded,setExpanded]=useState<string|null>(null)
  const [report,setReport]=useState<'summary'|'detail'|'calendar'>('summary')
  const [page,setPage]=useState(1)
  const pageSize=30
  useEffect(()=>{
    let active=true;setLoading(true);setError('');setData(empty)
    if(!hotel?.id){setLoading(false);setError('Selecciona un hotel de trabajo.');return}
    loadDataset(hotel.id).then(result=>{if(active){setData(result);const years=[...new Set(result.jobs.map(j=>j.plan_year))];const current=Number(today.slice(0,4));setYear(years.includes(current)||!years.length?current:Math.max(...years));setMonth(0)}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'No se pudo cargar el PAM.')}).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[hotel?.id,attempt,loadDataset])
  const years=useMemo(()=>[...new Set([Number(today.slice(0,4)),...data.jobs.map(j=>j.plan_year)])].sort((a,b)=>b-a),[data.jobs,today])
  const rows=useMemo(()=>{
    const assets=new Map(data.assets.map(a=>[a.id,a])), providers=new Map(data.providers.map(p=>[p.id,p]))
    const jobs=indexBy(data.jobs.filter(j=>j.plan_year===year),j=>j.maintenance_plan_id), links=indexBy(data.links,l=>l.maintenance_plan_id), bindings=indexBy(data.bindings,b=>b.plan_id), executions=indexBy(data.executions,e=>e.maintenance_plan_id)
    return data.plans.map(p=>{
      const asset=assets.get(p.apparatus_registry_id||''), provider=providers.get(p.provider_id||'')
      const external=p.maintenance_type==='EXTERNAL'
      const listed=asset?.maintenance?.trim()||''
      const explicit=provider?.trade_name?.trim()||provider?.legal_name?.trim()||p.external_company?.trim()||''
      const inventoryCompany=listed&&!/^SB\s*HOTELS?$|^SSTT$/i.test(listed)?listed:''
      const company=external?explicit||inventoryCompany||'Empresa por confirmar':'SSTT · Hotel'
      const companySource=external?(explicit?'Proveedor del plan':inventoryCompany?'Según inventario · confirmar contrato':'Sin empresa asignada'):'Mantenimiento interno'
      const books=[...new Set((bindings.get(p.id)||[]).map(b=>b.book_id))]
      const planLinks=links.get(p.id)||[], codes=[...new Set((planLinks.filter(l=>l.plan_year===year).length?planLinks.filter(l=>l.plan_year===year):planLinks).map(l=>l.mark_code))]
      const actions=codes.length?codes.map(c=>actionLabels[c]||c).join(' · '):books.length?'Ficha de revisión':external?'Mantenimiento externo':'Trabajo sin clasificar'
      const needsSheet=codes.includes('F')||books.length>0
      const planJobs=(jobs.get(p.id)||[]).sort((a,b)=>(a.scheduled_date ?? '9999-12-31').localeCompare(b.scheduled_date ?? '9999-12-31'))
      const latest=(executions.get(p.id)||[]).filter(e=>e.executed_at&&validResults.has(e.result)).sort((a,b)=>(b.executed_at||'').localeCompare(a.executed_at||''))[0]
      const sourceUpcoming=planJobs.find(j=>j.status==='PENDING'&&j.scheduled_date!==null&&j.scheduled_date>=today)?.scheduled_date||null
      const sourcePast=planJobs.filter(j=>j.status==='PENDING'&&j.scheduled_date!==null&&j.scheduled_date<today).at(-1)?.scheduled_date||null
      return {p,asset,external,company,companySource,books,actions,needsSheet,planJobs,latest,sourceUpcoming,sourcePast,state:status(p,today,latest),freq:frequency(p),period:periodDetail(p),name:cleanName(p.name),location:[asset?.plant,asset?.location].filter(Boolean).join(' · ')||'Ubicación sin indicar'}
    })
  },[data,year,today])
  const companies=[...new Set(rows.filter(r=>r.external).map(r=>r.company))].sort((a,b)=>a.localeCompare(b,'es'))
  const count=(predicate:(r:typeof rows[number])=>boolean)=>rows.filter(predicate).length
  const due=count(r=>['Vencida','Toca hoy'].includes(r.state)), unconfirmed=count(r=>!r.p.next_due_date), externalCount=count(r=>r.external), sheetCount=count(r=>r.needsSheet)
  const matching=rows.filter(r=>(freq==='ALL'||r.freq===freq)&&(kind==='ALL'||(kind==='EXT'?r.external:kind==='INT'?!r.external:kind==='F'?r.needsSheet:!r.needsSheet))&&(companyFilter==='ALL'||r.company===companyFilter)&&(stateFilter==='ALL'||(stateFilter==='DAILY_OPEN'?r.freq==='Diario'&&r.state!=='Realizada hoy':stateFilter==='DUE'?['Toca hoy','Vencida'].includes(r.state):stateFilter==='NO_DATE'?!r.p.next_due_date:r.state===stateFilter))&&(!month||r.planJobs.some(j=>j.month_number===month)||r.p.next_due_date?.startsWith(String(year)+'-'+String(month).padStart(2,'0')))&&normalize([r.p.code,r.name,r.asset?.name,r.asset?.code,r.asset?.source_id,r.location,r.company,r.actions,r.period,...r.books.map(bookTitle)].join(' ')).includes(normalize(search.trim())))
    .sort((a,b)=>{const rank=(s:string)=>({'Vencida':0,'Toca hoy':1,'Sin fecha confirmada':2,'Con incidencias hoy':3,'No conforme hoy':3,'Programada':4,'Realizada hoy':5} as Record<string,number>)[s]??6;return rank(a.state)-rank(b.state)||(a.p.next_due_date||'9999').localeCompare(b.p.next_due_date||'9999')||frequencies.indexOf(a.freq)-frequencies.indexOf(b.freq)||a.name.localeCompare(b.name,'es')||(a.asset?.name||'').localeCompare(b.asset?.name||'','es')})
  useEffect(()=>{setPage(1);setExpanded(null)},[freq,kind,companyFilter,stateFilter,month,year,search,view])
  const totalPages=Math.max(1,Math.ceil(matching.length/pageSize))
  const currentPage=Math.min(page,totalPages)
  const displayed=matching.slice((currentPage-1)*pageSize,currentPage*pageSize)
  const filteredJobs=matching.flatMap(r=>r.planJobs.filter(j=>!month||j.month_number===month))
  const clear=()=>{setSearch('');setFreq('ALL');setKind('ALL');setCompanyFilter('ALL');setStateFilter('ALL');setMonth(0)}
  const openPeriod=(period:string)=>{clear();setFreq(period);if(period==='Diario')setStateFilter('DAILY_OPEN');setView('list');setReport('summary')}
  const overview=()=>{clear();setView('overview');setReport('summary')}
  const summaries=frequencies.map(f=>{const group=matching.filter(r=>r.freq===f);return {f,total:group.length,internal:group.filter(r=>!r.external).length,external:group.filter(r=>r.external).length,sheet:group.filter(r=>r.needsSheet).length,due:group.filter(r=>['Vencida','Toca hoy'].includes(r.state)).length,unconfirmed:group.filter(r=>!r.p.next_due_date).length,done:group.filter(r=>r.state==='Realizada hoy').length,group}})
  const groupedWorks=new Map<string,{period:string;action:string;company:string;source:string;total:number;sheet:number}>()
  for(const r of matching){const key=JSON.stringify([r.freq,r.actions,r.company,r.companySource]);const item=groupedWorks.get(key)||{period:r.freq,action:r.actions,company:r.company,source:r.companySource,total:0,sheet:0};item.total++;if(r.needsSheet)item.sheet++;groupedWorks.set(key,item)}
  async function exportPdf(){
    setExporting(true)
    try{
      const {jsPDF,autoTable}=await loadPdfLibraries()
      const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'})
      const title=(preview?'MUESTRA · ':'')+'R-SSTT-01-01 · PAM '+year+' · '+(report==='summary'?'Resumen':report==='calendar'?'Calendario resumido':'Detalle de trabajos')
      doc.setFontSize(15);doc.text(title,12,13)
      doc.setFontSize(9);doc.text((hotel?.name||'')+' · '+(month?months[month-1]:'Año completo')+' · '+(freq==='ALL'?'Todas las periodicidades':freq)+' · '+matching.length+' planes · '+dateText(today),12,20)
      doc.text('Previsión importada y fecha operativa son datos distintos. No acredita trabajos realizados.',12,25)
      if(report==='summary'){
        autoTable(doc,{startY:30,margin:{left:10,right:10,top:12,bottom:13},theme:'grid',styles:{fontSize:9,cellPadding:2},headStyles:{fillColor:[23,62,89]},head:[['Periodicidad','Planes','Internos','Externos','Con ficha','Vencidos / hoy','Sin fecha operativa']],body:summaries.filter(s=>s.total>0).map(s=>[s.f,s.total,s.internal,s.external,s.sheet,s.due,s.unconfirmed]),foot:[['TOTAL',matching.length,matching.filter(r=>!r.external).length,matching.filter(r=>r.external).length,matching.filter(r=>r.needsSheet).length,matching.filter(r=>['Vencida','Toca hoy'].includes(r.state)).length,matching.filter(r=>!r.p.next_due_date).length]],footStyles:{fillColor:[23,62,89]}})
        const y=(doc as typeof doc & {lastAutoTable?:{finalY:number}}).lastAutoTable?.finalY||100
        if(y>170){doc.addPage()}
        autoTable(doc,{startY:y>170?18:y+8,margin:{left:10,right:10,top:12,bottom:13},theme:'grid',styles:{fontSize:8,cellPadding:1.7},headStyles:{fillColor:[23,62,89]},head:[['Periodicidad','Actuación','Responsable / empresa','Planes','Con ficha']],body:[...groupedWorks.values()].map(g=>[g.period,g.action,g.company+'\n'+g.source,g.total,g.sheet])})
      }else if(report==='calendar'){
        autoTable(doc,{startY:30,margin:{left:10,right:10,top:12,bottom:13},theme:'grid',styles:{fontSize:8,cellPadding:2},headStyles:{fillColor:[23,62,89]},head:[['Periodicidad','Planes',...months.map(m=>m.slice(0,3))]],body:summaries.filter(s=>s.total>0).map(s=>[s.f,s.total,...months.map((_,i)=>s.group.filter(r=>r.planJobs.some(j=>j.month_number===i+1)).length)] )})
        doc.setFontSize(9);doc.text('Cada celda cuenta planes con previsión en el mes, no revisiones realizadas.',12,26)
      }else autoTable(doc,{startY:30,margin:{left:10,right:10,top:12,bottom:13},theme:'grid',styles:{fontSize:7,cellPadding:1.6,overflow:'linebreak'},headStyles:{fillColor:[23,62,89]},showHead:'everyPage',
        head:[['Trabajo / equipo','Ubicación','Periodicidad','Actuación / ficha','Responsable','Fecha operativa','Previsión PAM','Estado']],
        body:matching.map(r=>[r.name+'\n'+(r.asset?.code||'')+' '+(r.asset?.name||''),r.location,r.period,r.actions+'\n'+r.books.map(bookTitle).join(', ')+(r.needsSheet&&!r.books.length?' · Ficha sin vincular':''),r.company+'\n'+r.companySource,dateText(r.p.next_due_date),dateText(r.sourceUpcoming||r.sourcePast),r.state])})
      const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFontSize(8);doc.text('Arias Suite · '+i+' / '+n,12,202)}
      previewPdf(doc,(preview?'MUESTRA-':'')+'PAM-'+year+'-'+(report==='summary'?'resumen':report==='calendar'?'calendario':'detalle')+'.pdf')
    }catch(e){setError(e instanceof Error?e.message:'No se pudo generar el PDF.')}finally{setExporting(false)}
  }
  return <div className={embedded?'text-slate-900':'min-h-screen bg-slate-100 p-3 text-slate-900 sm:p-5'}><div className="mx-auto max-w-[1500px]">
    {!embedded&&<header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-3"><BrandLogo onActivate={()=>navigate('/')} className="h-10 w-auto"/><div><p className="text-xs font-semibold tracking-wide text-sky-800">R-SSTT-01-01 · PAM</p><h1 className="text-xl font-bold sm:text-2xl">Plan anual de mantenimiento</h1><p className="text-xs text-slate-500">{hotel?.name}</p></div></div><div className="flex gap-2"><BackButton onBack={()=>navigate('/maintenance')}/><HomeButton onHome={()=>navigate('/')}/></div></header>}
    {preview&&<aside role="status" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><strong>ENTORNO DE PRUEBAS · DATOS FICTICIOS</strong> · Sin conexión al hotel. Los PDF son muestras y no acreditan revisiones.</aside>}
    <section className="mb-4 rounded-2xl bg-slate-900 p-4 text-white sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-sky-200">Panel operativo</p><h2 className="mt-1 text-xl font-bold">¿Qué mantenimiento toca?</h2><p className="mt-1 text-sm text-slate-300">Periodicidad, responsables, fichas y fechas de cada equipo.</p></div><span className="rounded-lg bg-white/10 px-3 py-2 text-sm">{dateText(today)}</span></div>
      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-5">{[
        {label:'Planes activos',value:rows.length,filter:()=>overview(),icon:ClipboardList},
        {label:'Con fecha vencida / hoy',value:due,filter:()=>{clear();setStateFilter('DUE');setView('list')},icon:CalendarDays},
        {label:'Sin fecha confirmada',value:unconfirmed,filter:()=>{clear();setStateFilter('NO_DATE');setView('list')},icon:AlertCircle},
        {label:'Empresa externa',value:externalCount,filter:()=>{clear();setKind('EXT');setView('list')},icon:Building2},
        {label:'Requieren ficha',value:sheetCount,filter:()=>{clear();setKind('F');setView('list')},icon:FileText}
      ].map(({label,value,filter,icon:Icon})=><button type="button" key={label} onClick={filter} disabled={loading} className="rounded-xl border border-white/15 bg-white/10 p-3 text-left hover:bg-white/20 disabled:opacity-50"><Icon size={18} className="text-sky-200"/><strong className="mt-2 block text-2xl tabular-nums">{loading?'—':value}</strong><span className="text-xs text-slate-200">{label}</span></button>)}</div>
    </section>
    {!loading&&unconfirmed>0&&<aside className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950"><AlertCircle className="mt-0.5 shrink-0" size={18}/><div><strong>{unconfirmed} planes sin próxima fecha operativa confirmada.</strong> El calendario importado se conserva como previsión; no equivale a una cita confirmada ni habilita una revisión. Abre «Gestionar plan» para definir la fecha cuando corresponda.</div></aside>}
    <section aria-label="Periodicidades" className="mb-4 rounded-2xl border bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-lg font-bold">Trabajos por periodicidad</h2><p className="text-sm text-slate-500">Selecciona una tarjeta para consultar todos los equipos de ese periodo.</p></div>{view!=='overview'&&<button type="button" className={btn} onClick={overview}>Volver al resumen</button>}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">{frequencies.map(f=>{const group=rows.filter(r=>r.freq===f);const unresolved=group.filter(r=>!r.p.next_due_date).length;const dueCount=group.filter(r=>['Vencida','Toca hoy'].includes(r.state)).length;const noDaily=group.filter(r=>r.state!=='Realizada hoy').length;return <button key={f} type="button" disabled={loading} aria-pressed={freq===f&&view==='list'} onClick={()=>openPeriod(f)} className={'min-h-32 rounded-xl border p-3 text-left transition hover:border-sky-600 '+(freq===f&&view==='list'?'border-sky-700 bg-sky-50 ring-2 ring-sky-200':'border-slate-200 bg-white')}><span className="flex items-center justify-between gap-2 text-sm font-bold text-slate-800">{f}<CalendarDays size={18} className="text-sky-700"/></span><strong className="mt-2 block text-3xl tabular-nums text-sky-900">{loading?'—':group.length}</strong><span className="block text-xs text-slate-600">Planes activos</span>{group.length>0&&<div className="mt-2 space-y-0.5 text-xs"><p>{group.filter(r=>r.needsSheet).length} con ficha · {group.filter(r=>r.external).length} externos</p>{f==='Diario'?<p className="font-semibold text-amber-900">{noDaily} sin ejecución conforme hoy en PAM</p>:<p className="font-semibold text-amber-900">{dueCount} con vencimiento · {unresolved} sin fecha</p>}</div>}</button>})}</div>
    </section>
    <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap gap-2"><button type="button" onClick={overview} aria-pressed={view==='overview'} className={btn+(view==='overview'?' border-sky-700 bg-sky-50 text-sky-900':'')}>Resumen</button><button type="button" onClick={()=>setView('list')} aria-pressed={view==='list'} className={btn+(view==='list'?' border-sky-700 bg-sky-50 text-sky-900':'')}><ClipboardList size={17}/>Trabajos</button><button type="button" onClick={()=>setView('calendar')} aria-pressed={view==='calendar'} className={btn+(view==='calendar'?' border-sky-700 bg-sky-50 text-sky-900':'')}><CalendarDays size={17}/>Calendario anual</button></div><div className="flex flex-wrap gap-2"><button className={btn} onClick={()=>setAttempt(a=>a+1)} disabled={loading}><RefreshCw size={17}/>Actualizar</button><select aria-label="Formato de informe PDF" className={btn} value={report} onChange={e=>setReport(e.target.value as typeof report)}><option value="summary">PDF · Resumen</option><option value="detail">PDF · Detalle por equipo</option><option value="calendar">PDF · Calendario resumido</option></select><button className={btn} disabled={loading||exporting||!matching.length} onClick={()=>void exportPdf()}><FileText size={17}/>{exporting?'Generando…':'Previsualizar PDF'}</button></div></div>
      <label className="mt-4 block text-xs font-semibold text-slate-600">Buscar trabajo, equipo, código, ubicación o empresa<div className="relative"><Search className="absolute left-3 top-4 text-slate-400" size={17}/><input className={fieldClass+' pl-10'} type="search" value={search} onChange={e=>{setSearch(e.target.value);if(e.target.value.trim())setView('list')}} placeholder="Ej. bombas, KONE, planta 16, RA-0035"/></div></label>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <label className="text-xs font-semibold text-slate-600">Periodicidad<select className={fieldClass} value={freq} onChange={e=>{setFreq(e.target.value);setView('list')}}><option value="ALL">Todas</option>{frequencies.map(f=><option key={f}>{f}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-600">Tipo de trabajo<select className={fieldClass} value={kind} onChange={e=>setKind(e.target.value)}><option value="ALL">Todos</option><option value="INT">Interno · SSTT</option><option value="EXT">Empresa externa</option><option value="F">Requiere ficha</option><option value="NO_F">Sin ficha indicada</option></select></label>
        <label className="text-xs font-semibold text-slate-600">Empresa<select className={fieldClass} value={companyFilter} onChange={e=>setCompanyFilter(e.target.value)}><option value="ALL">Todas</option><option>SSTT · Hotel</option>{companies.map(c=><option key={c}>{c}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-600">Estado operativo<select className={fieldClass} value={stateFilter} onChange={e=>setStateFilter(e.target.value)}><option value="ALL">Todos</option><option value="DUE">Vencida o toca hoy</option><option value="DAILY_OPEN">Diarios sin ejecución conforme hoy</option><option value="NO_DATE">Sin fecha confirmada</option>{['Vencida','Toca hoy','Programada','Realizada hoy','Con incidencias hoy','No conforme hoy'].map(s=><option key={s}>{s}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-600">Año de previsión<select className={fieldClass} value={year} onChange={e=>setYear(Number(e.target.value))}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
        <label className="text-xs font-semibold text-slate-600">Mes previsto<select className={fieldClass} value={month} onChange={e=>setMonth(Number(e.target.value))}><option value={0}>Todo el año</option>{months.map((m,i)=><option key={m} value={i+1}>{m}</option>)}</select></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm"><span><strong>{matching.length}</strong> planes en la selección · <strong>{filteredJobs.length}</strong> previsiones importadas del periodo</span><button type="button" onClick={clear} className="font-semibold text-sky-800 underline">Limpiar filtros</button></div>
      <p className="mt-1 text-xs text-slate-500">Los contadores de previsión son marcas importadas del PAM, no visitas confirmadas ni todas las tareas diarias reales.</p>
    </section>
    {error&&<p role="alert" className="mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
    {loading?<p role="status" className="rounded-xl bg-white p-6 text-slate-600">Cargando planes, equipos y calendario…</p>:view==='overview'?<section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Resumen de la selección</h2><p className="mt-1 text-xs text-slate-500">Sin desplegar los equipos. Las fechas sin confirmar no equivalen a trabajos vencidos.</p><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-100"><tr>{['Periodicidad','Planes','Internos','Externos','Con ficha','Sin fecha'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{summaries.filter(s=>s.total>0).map(s=><tr key={s.f} className="border-t"><th className="p-2"><button type="button" onClick={()=>openPeriod(s.f)} className="font-semibold text-sky-800 underline">{s.f}</button></th>{[s.total,s.internal,s.external,s.sheet,s.unconfirmed].map((n,i)=><td key={i} className="p-2 tabular-nums">{n}</td>)}</tr>)}</tbody></table></div></section>:!matching.length?<p className="rounded-xl border bg-white p-6 text-slate-600">No hay planes que coincidan con estos filtros.</p>:view==='list'?<section className="space-y-2" aria-label="Trabajos del PAM"><div className="rounded-xl border bg-white p-4"><h2 className="text-lg font-bold">{freq==='ALL'?'Todos los trabajos':'Trabajos · '+freq} · {matching.length}</h2>{freq==='Diario'&&<p className="mt-1 text-xs text-slate-600">Por defecto, se muestran los diarios sin ejecución conforme registrada hoy en PAM. Para consultar también los realizados, selecciona «Todos» en Estado operativo. Las fichas no vinculadas deben comprobarse por separado.</p>}</div>
      <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1.15fr)_minmax(0,1.2fr)] gap-3 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-500 lg:grid"><span>Trabajo y equipo</span><span>Periodicidad / ubicación</span><span>Actuación / ficha</span><span>Responsable</span><span>Fecha / estado</span></div>
      {displayed.map(r=><article key={r.p.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1.15fr)_minmax(0,1.2fr)]">
        <div className="min-w-0"><span className="text-[11px] font-semibold text-sky-800">{r.asset?.code||'Equipo sin vincular'}{r.asset?.source_id!=null?' · ID '+r.asset.source_id:''}</span><h3 className="mt-1 text-sm font-bold text-slate-900">{r.name}</h3><p className="mt-1 text-sm text-slate-600">{r.asset?.name||'Activo pendiente de identificar'}</p></div>
        <div><span className="text-[11px] font-semibold text-slate-500 lg:hidden">Periodicidad / ubicación</span><p className="font-semibold">{r.period}</p><p className="mt-1 text-xs text-slate-600">{r.location}</p></div>
        <div><span className="text-[11px] font-semibold text-slate-500 lg:hidden">Actuación</span><p className="flex items-start gap-1 text-sm font-semibold">{r.needsSheet?<FileText size={16} className="shrink-0 text-sky-700"/>:<Wrench size={16} className="shrink-0 text-slate-500"/>}{r.actions}</p>{r.books.map(b=><Link key={b} to={bookHref(b)} className="mt-1 block text-xs font-semibold text-sky-800 underline">{bookTitle(b)} · Abrir libro</Link>)}{r.needsSheet&&!r.books.length&&<p className="mt-1 text-xs text-amber-800">Ficha prevista · sin libro vinculado</p>}{r.external&&<p className="mt-1 text-xs text-slate-500">Comprobar parte de servicio</p>}</div>
        <div><span className="text-[11px] font-semibold text-slate-500 lg:hidden">Responsable</span><p className={'flex items-start gap-1 text-sm font-bold '+(r.external?'text-violet-800':'text-slate-800')}>{r.external?<Building2 size={16} className="shrink-0"/>:<Wrench size={16} className="shrink-0"/>}{r.company}</p><p className="mt-1 text-xs text-slate-500">{r.companySource}</p>{r.p.booking_required&&<p className="text-xs text-violet-800">Requiere concertar visita</p>}</div>
        <div><span className={'inline-flex rounded-full px-2 py-1 text-xs font-bold '+badge(r.state)}>{r.state}</span><p className="mt-1 text-sm font-semibold">{r.p.next_due_date?'Próxima: '+dateText(r.p.next_due_date):'Fecha operativa: sin definir'}</p><p className="mt-1 text-xs text-slate-500">{r.sourceUpcoming?'Próxima previsión: '+dateText(r.sourceUpcoming):r.sourcePast?'Última previsión pendiente: '+dateText(r.sourcePast):'Sin marcas pendientes en '+year}</p>{r.latest&&<p className="text-xs text-slate-500">Último registro: {dateText(hotelDay(new Date(r.latest.executed_at!)))}</p>}</div>
      </div><div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"><span className="text-xs text-slate-500">{r.p.code} · {r.planJobs.length} previsiones en {year}</span><div className="flex flex-wrap items-center gap-3"><button className="text-xs font-semibold text-sky-800" type="button" aria-expanded={expanded===r.p.id} onClick={()=>setExpanded(expanded===r.p.id?null:r.p.id)}>{expanded===r.p.id?'Ocultar fechas':'Ver fechas previstas'}</button>{r.asset&&<Link className="inline-flex items-center gap-1 text-sm font-semibold text-sky-800" to={'/maintenance/pam/'+r.asset.id+'?planId='+encodeURIComponent(r.p.id)}>Gestionar plan <ChevronRight size={16}/></Link>}</div></div>
      {expanded===r.p.id&&<div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs"><strong>Previsión importada {year}</strong><div className="mt-2 flex flex-wrap gap-2">{r.planJobs.length?r.planJobs.map(j=><span key={j.id} className="rounded-md border bg-white px-2 py-1">{j.scheduled_date?dateText(j.scheduled_date):'Fecha sin concretar · '+months[j.month_number-1]+' / semana '+j.week_slot} · {j.status==='PENDING'?'Pendiente en calendario':j.status==='COMPLETED'?'Completada en calendario':j.status}</span>):<span>Sin fechas importadas.</span>}</div>{r.p.schedule_notes&&<p className="mt-2">Notas: {r.p.schedule_notes}</p>}</div>}
      </article>)}</section>:<section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="p-4"><h2 className="font-bold">Calendario de previsiones · {year}</h2><p className="mt-1 text-xs text-slate-600">Cada celda indica cuántas marcas de planificación se importaron ese mes. No acredita ejecución. Selecciona un mes para filtrar los trabajos.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[1000px] border-collapse text-xs"><thead className="bg-slate-100"><tr><th className="sticky left-0 z-10 min-w-56 bg-slate-100 p-3 text-left">Trabajo / equipo</th><th className="p-2 text-left">Periodo</th>{months.map((m,i)=><th key={m} className="p-2"><button type="button" onClick={()=>{setMonth(month===i+1?0:i+1);setView('list')}} className="font-bold text-sky-900 underline">{m.slice(0,3)}</button></th>)}</tr></thead><tbody>{displayed.map(r=><tr key={r.p.id} className="border-t"><th className="sticky left-0 bg-white p-3 text-left font-semibold">{r.name}<span className="mt-1 block font-normal text-slate-500">{r.asset?.code} · {r.asset?.name}</span></th><td className="p-2">{r.period}</td>{months.map((m,i)=>{const jobs=r.planJobs.filter(j=>j.month_number===i+1);return <td key={m} className="p-1 text-center">{jobs.length?<button type="button" title={jobs.map(j=>j.scheduled_date?dateText(j.scheduled_date):'Fecha sin concretar · semana '+j.week_slot).join(', ')} onClick={()=>{setMonth(i+1);setView('list');setSearch(r.p.code)}} className="min-w-9 rounded-md bg-sky-100 px-2 py-2 font-semibold text-sky-900">{jobs.length}</button>:<span className="text-slate-300">—</span>}</td>})}</tr>)}</tbody></table></div></section>}
    {!loading&&view!=='overview'&&matching.length>pageSize&&<div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3 text-sm"><span>{(currentPage-1)*pageSize+1}–{Math.min(currentPage*pageSize,matching.length)} de {matching.length} planes · Página {currentPage} de {totalPages}</span><div className="flex gap-2"><button type="button" className={btn} disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>Anterior</button><button type="button" className={btn} disabled={currentPage>=totalPages} onClick={()=>setPage(currentPage+1)}>Siguiente</button></div></div>}
    <nav className="mt-4 flex flex-wrap gap-4 text-sm font-semibold text-sky-800"><Link to="/registros-tecnicos/libros/plan-anual?vista=origen">Consultar matriz original del PAM</Link><Link to="/registros-tecnicos">Registros técnicos</Link><Link to="/apparatusregistry">Inventario de equipos</Link><Link to="/providers">Proveedores</Link></nav>
  </div></div>
}
