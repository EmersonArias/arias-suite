import { Component, useEffect, useMemo, useState, type ReactNode, type ErrorInfo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarDays, ClipboardList, FileText, Building2, Wrench, RefreshCw, ChevronRight, Search } from 'lucide-react'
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
const cleanName = (s: string | null | undefined) => (s||'Sin denominación').replace(/^_+/, '').replace(/^R-SSTT-\d+-\d+\s*/i, '').trim()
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
type DashboardProps = { hotel: {id:string;name:string}|null; loadDataset:(hotelId:string,frequency?:string)=>Promise<Dataset>; embedded?:boolean; preview?:boolean }
export function PamDashboard({ hotel, loadDataset, embedded=false, preview=false }: DashboardProps) {
  const navigate=useNavigate(), today=useHotelDay()
  const [data,setData]=useState<Dataset>(empty), [loading,setLoading]=useState(true), [error,setError]=useState(''), [attempt,setAttempt]=useState(0)
  const [search,setSearch]=useState(''), [freq,setFreq]=useState('Diario'), [kind,setKind]=useState('ALL'), [companyFilter,setCompanyFilter]=useState('ALL'), [stateFilter,setStateFilter]=useState('ALL')
  const [month,setMonth]=useState(0), [year,setYear]=useState(Number(today.slice(0,4))), [view,setView]=useState<'overview'|'list'|'calendar'>('list'), [exporting,setExporting]=useState(false)
  const [expanded,setExpanded]=useState<string|null>(null)
  const [openGroup,setOpenGroup]=useState<string|null>(null)
  const [loadedFreq,setLoadedFreq]=useState('')
  const [report,setReport]=useState<'summary'|'detail'|'calendar'>('summary')
  const [page,setPage]=useState(1)
  const pageSize=30
  useEffect(()=>{
    let active=true;setLoading(true);setError('');setData(empty)
    if(!hotel?.id){setLoading(false);setError('Selecciona un hotel de trabajo.');return}
    loadDataset(hotel.id,freq).then(result=>{if(active){setLoadedFreq(freq);setData(result);const years=[...new Set(result.jobs.map(j=>j.plan_year))];const current=Number(today.slice(0,4));setYear(years.includes(current)||!years.length?current:Math.max(...years));setMonth(0)}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'No se pudo cargar el PAM.')}).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[hotel?.id,attempt,loadDataset,freq])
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
  const matching=rows.filter(r=>(freq==='ALL'||r.freq===freq)&&(kind==='ALL'||(kind==='EXT'?r.external:kind==='INT'?!r.external:kind==='F'?r.needsSheet:!r.needsSheet))&&(companyFilter==='ALL'||r.company===companyFilter)&&(stateFilter==='ALL'||(stateFilter==='DAILY_OPEN'?r.freq==='Diario'&&r.state!=='Realizada hoy':stateFilter==='DUE'?['Toca hoy','Vencida'].includes(r.state):stateFilter==='NO_DATE'?!r.p.next_due_date:r.state===stateFilter))&&(!month||r.planJobs.some(j=>j.month_number===month)||r.p.next_due_date?.startsWith(String(year)+'-'+String(month).padStart(2,'0')))&&normalize([r.p.code,r.name,r.asset?.name,r.asset?.code,r.asset?.source_id,r.location,r.company,r.actions,r.period,...r.books.map(bookTitle)].join(' ')).includes(normalize(search.trim())))
    .sort((a,b)=>{const rank=(s:string)=>({'Vencida':0,'Toca hoy':1,'Sin fecha confirmada':2,'Con incidencias hoy':3,'No conforme hoy':3,'Programada':4,'Realizada hoy':5} as Record<string,number>)[s]??6;return rank(a.state)-rank(b.state)||(a.p.next_due_date||'9999').localeCompare(b.p.next_due_date||'9999')||frequencies.indexOf(a.freq)-frequencies.indexOf(b.freq)||a.name.localeCompare(b.name,'es')||(a.asset?.name||'').localeCompare(b.asset?.name||'','es')})
  useEffect(()=>{setPage(1);setExpanded(null);setOpenGroup(null)},[freq,kind,companyFilter,stateFilter,month,year,search,view])
  const groups=new Map<string,typeof matching>()
  for(const r of matching){const key=r.name;const items=groups.get(key)||[];items.push(r);groups.set(key,items)}
  const groupRows=openGroup?groups.get(openGroup)||[]:[]
  const visibleCount=view==='calendar'?matching.length:groupRows.length
  const totalPages=Math.max(1,Math.ceil(visibleCount/pageSize))
  const currentPage=Math.min(page,totalPages)
  const displayed= view==='calendar'?matching.slice((currentPage-1)*pageSize,currentPage*pageSize):groupRows.slice((currentPage-1)*pageSize,currentPage*pageSize)
  const filteredJobs=matching.flatMap(r=>r.planJobs.filter(j=>!month||j.month_number===month))
  const clear=()=>{setSearch('');setKind('ALL');setCompanyFilter('ALL');setStateFilter('ALL');setMonth(0)}
  const openPeriod=(period:string)=>{clear();setFreq(period);setOpenGroup(null);setPage(1);setView('list');setReport('summary')}
  const overview=()=>{openPeriod('ALL');setView('overview')}
  const summaries=frequencies.map(f=>{const group=matching.filter(r=>r.freq===f);return {f,total:group.length,internal:group.filter(r=>!r.external).length,external:group.filter(r=>r.external).length,sheet:group.filter(r=>r.needsSheet).length,due:group.filter(r=>['Vencida','Toca hoy'].includes(r.state)).length,unconfirmed:group.filter(r=>!r.p.next_due_date).length,done:group.filter(r=>r.state==='Realizada hoy').length,group}})
  const groupedWorks=new Map<string,{period:string;name:string;action:string;company:string;source:string;total:number;sheet:number;months:Set<number>}>()
  for(const r of matching){const key=JSON.stringify([r.freq,r.name,r.actions,r.company,r.companySource]);const item=groupedWorks.get(key)||{period:r.freq,name:r.name,action:r.actions,company:r.company,source:r.companySource,total:0,sheet:0,months:new Set<number>()};item.total++;if(r.needsSheet)item.sheet++;for(const j of r.planJobs)item.months.add(j.month_number);groupedWorks.set(key,item)}
  const controlFreq=({Diario:'D',Semanal:'S',Mensual:'M','Según necesidad':'V'} as Record<string,string>)[freq]
  const bookControls=bookDefinitions.flatMap(b=>b.fields.filter(f=>f.frequency&&(freq==='ALL'||f.frequency===controlFreq)).map(f=>({book:b,field:f})))
  const ready=!loading&&loadedFreq===freq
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
        autoTable(doc,{startY:30,margin:{left:10,right:10,top:12,bottom:13},theme:'grid',styles:{fontSize:8,cellPadding:2},headStyles:{fillColor:[23,62,89]},head:[['Instalación / trabajo','Actuación','Cuándo','Responsable','Planes']],body:[...groupedWorks.values()].map(g=>[g.name,g.action,g.period+([...g.months].length?' · '+[...g.months].sort((a,b)=>a-b).map(m=>months[m-1]?.slice(0,3)||'').join(', '):''),g.company+(g.source==='Según inventario · confirmar contrato'?' (confirmar)':''),g.total])})
        if(bookControls.length){const y=(doc as typeof doc & {lastAutoTable?:{finalY:number}}).lastAutoTable?.finalY||40;if(y>170)doc.addPage();autoTable(doc,{startY:y>170?18:y+8,margin:{left:10,right:10,top:12,bottom:13},theme:'grid',styles:{fontSize:8,cellPadding:2},headStyles:{fillColor:[23,62,89]},head:[['Controles definidos en libros (no son planes adicionales)','Frecuencia','Ficha']],body:bookControls.map(({book,field})=>[field.label,({D:'Diaria',S:'Semanal',M:'Mensual',V:'Según necesidad'} as Record<string,string>)[field.frequency||'']||field.frequency||'Por confirmar',book.code+' · '+book.title])})}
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
    <section aria-label="Periodicidad del PAM" className="mb-4 rounded-2xl border bg-white p-3 shadow-sm">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Revisiones por periodicidad">{frequencies.map(f=><button key={f} type="button" role="tab" aria-selected={freq===f} onClick={()=>openPeriod(f)} className={'rounded-lg border px-4 py-2 text-sm font-bold '+(freq===f?'border-sky-800 bg-sky-800 text-white':'border-slate-200 bg-white text-slate-700 hover:bg-sky-50')}>{({Diario:'Diarias',Semanal:'Semanales',Quincenal:'Quincenales',Mensual:'Mensuales',Bimensual:'Bimestrales',Trimestral:'Trimestrales',Semestral:'Semestrales',Anual:'Anuales'} as Record<string,string>)[f]||f}</button>)}<button type="button" role="tab" aria-selected={freq==='ALL'} className={btn} onClick={overview}>Resumen anual</button></div>
      <p className="mt-2 text-xs text-slate-500">Se consultan los planes de la pestaña seleccionada. El resumen anual se carga solo al solicitarlo.</p>
    </section>
    <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>setView('overview')} aria-pressed={view==='overview'} className={btn+(view==='overview'?' border-sky-700 bg-sky-50 text-sky-900':'')}>Resumen</button><button type="button" onClick={()=>setView('list')} aria-pressed={view==='list'} className={btn+(view==='list'?' border-sky-700 bg-sky-50 text-sky-900':'')}><ClipboardList size={17}/>Trabajos</button><button type="button" onClick={()=>setView('calendar')} aria-pressed={view==='calendar'} className={btn+(view==='calendar'?' border-sky-700 bg-sky-50 text-sky-900':'')}><CalendarDays size={17}/>Calendario anual</button></div><div className="flex flex-wrap gap-2"><button className={btn} onClick={()=>setAttempt(a=>a+1)} disabled={loading}><RefreshCw size={17}/>Actualizar</button><select aria-label="Formato de informe PDF" className={btn} value={report} onChange={e=>setReport(e.target.value as typeof report)}><option value="summary">PDF · Resumen</option><option value="detail">PDF · Detalle por equipo</option><option value="calendar">PDF · Calendario resumido</option></select><button className={btn} disabled={!ready||exporting||(!matching.length&&!bookControls.length)} onClick={()=>void exportPdf()}><FileText size={17}/>{exporting?'Generando…':'Previsualizar PDF'}</button></div></div>
      <label className="mt-4 block text-xs font-semibold text-slate-600">Buscar trabajo, equipo, código, ubicación o empresa<div className="relative"><Search className="absolute left-3 top-4 text-slate-400" size={17}/><input className={fieldClass+' pl-10'} type="search" value={search} onChange={e=>{setSearch(e.target.value);if(e.target.value.trim())setView('list')}} placeholder="Ej. bombas, KONE, planta 16, RA-0035"/></div></label>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        <label className="text-xs font-semibold text-slate-600">Periodicidad<select className={fieldClass} value={freq} onChange={e=>openPeriod(e.target.value)}><option value="ALL">Todas</option>{frequencies.map(f=><option key={f}>{f}</option>)}</select></label>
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
    {!ready&&!error?<p role="status" className="rounded-xl bg-white p-6 text-slate-600">Cargando planes, equipos y calendario…</p>:view==='overview'?<section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Resumen de la selección</h2><p className="mt-1 text-xs text-slate-500">Sin desplegar los equipos. Las fechas sin confirmar no equivalen a trabajos vencidos.</p><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-100"><tr>{['Periodicidad','Planes','Internos','Externos','Con ficha','Sin fecha'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{summaries.filter(s=>s.total>0).map(s=><tr key={s.f} className="border-t"><th className="p-2"><button type="button" onClick={()=>openPeriod(s.f)} className="font-semibold text-sky-800 underline">{s.f}</button></th>{[s.total,s.internal,s.external,s.sheet,s.unconfirmed].map((n,i)=><td key={i} className="p-2 tabular-nums">{n}</td>)}</tr>)}</tbody></table></div></section> :!ready?null:!matching.length?<p className="rounded-xl border bg-white p-6 text-slate-600">No hay planes de esta frecuencia en el PAM. Consulta los controles de los libros indicados abajo; las frecuencias pendientes deben verificarse.</p>:view==='list'?<section className="space-y-2" aria-label="Trabajos del PAM"><div className="rounded-xl border bg-white p-4"><h2 className="text-lg font-bold">{freq==='ALL'?'Todos los trabajos':'Trabajos · '+freq} · {matching.length}</h2>{freq==='Diario'&&<p className="mt-1 text-xs text-slate-600">Selecciona una instalación para desplegar sus equipos. Puedes filtrar los diarios sin ejecución conforme registrada hoy. Las fichas tienen su propio historial.</p>}</div>
      <div className="space-y-2">{[...groups.entries()].map(([name,items])=><button type="button" key={name} aria-expanded={openGroup===name} className={'flex w-full items-center justify-between gap-3 rounded-xl border bg-white p-4 text-left '+(openGroup===name?'border-sky-600':'border-slate-200')} onClick={()=>{setOpenGroup(openGroup===name?null:name);setPage(1);setExpanded(null)}}><span><strong>{name}</strong><span className="block text-xs text-slate-600">{items.length} planes · {items[0]?.actions} · {items.some(r=>r.external)?'Consultar empresa':'SSTT'}</span></span><ChevronRight size={20} className={openGroup===name?'rotate-90':''}/></button>)}</div>
      {openGroup&&<h3 className="px-2 pt-3 font-bold">{openGroup} · Equipos</h3>}
      {displayed.map(r=><article key={r.p.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,1.15fr)_minmax(0,1.2fr)]">
        <div className="min-w-0"><span className="text-[11px] font-semibold text-sky-800">{r.asset?.code||'Equipo sin vincular'}{r.asset?.source_id!=null?' · ID '+r.asset.source_id:''}</span><h3 className="mt-1 text-sm font-bold text-slate-900">{r.name}</h3><p className="mt-1 text-sm text-slate-600">{r.asset?.name||'Activo pendiente de identificar'}</p></div>
        <div><span className="text-[11px] font-semibold text-slate-500 lg:hidden">Periodicidad / ubicación</span><p className="font-semibold">{r.period}</p><p className="mt-1 text-xs text-slate-600">{r.location}</p></div>
        <div><span className="text-[11px] font-semibold text-slate-500 lg:hidden">Actuación</span><p className="flex items-start gap-1 text-sm font-semibold">{r.needsSheet?<FileText size={16} className="shrink-0 text-sky-700"/>:<Wrench size={16} className="shrink-0 text-slate-500"/>}{r.actions}</p>{r.books.map(b=><Link key={b} to={bookHref(b)} className="mt-1 block text-xs font-semibold text-sky-800 underline">{bookTitle(b)} · Abrir libro</Link>)}{r.needsSheet&&!r.books.length&&<p className="mt-1 text-xs text-amber-800">Ficha prevista · sin libro vinculado</p>}{r.external&&<p className="mt-1 text-xs text-slate-500">Comprobar parte de servicio</p>}</div>
        <div><span className="text-[11px] font-semibold text-slate-500 lg:hidden">Responsable</span><p className={'flex items-start gap-1 text-sm font-bold '+(r.external?'text-violet-800':'text-slate-800')}>{r.external?<Building2 size={16} className="shrink-0"/>:<Wrench size={16} className="shrink-0"/>}{r.company}</p><p className="mt-1 text-xs text-slate-500">{r.companySource}</p>{r.p.booking_required&&<p className="text-xs text-violet-800">Requiere concertar visita</p>}</div>
        <div><span className={'inline-flex rounded-full px-2 py-1 text-xs font-bold '+badge(r.state)}>{r.state}</span><p className="mt-1 text-sm font-semibold">{r.p.next_due_date?'Próxima: '+dateText(r.p.next_due_date):'Fecha operativa: sin definir'}</p><p className="mt-1 text-xs text-slate-500">{r.sourceUpcoming?'Próxima previsión: '+dateText(r.sourceUpcoming):r.sourcePast?'Última previsión pendiente: '+dateText(r.sourcePast):'Sin marcas pendientes en '+year}</p>{r.latest&&<p className="text-xs text-slate-500">Último registro: {dateText(hotelDay(new Date(r.latest.executed_at!)))}</p>}</div>
      </div><div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"><span className="text-xs text-slate-500">{r.p.code} · {r.planJobs.length} previsiones en {year}</span><div className="flex flex-wrap items-center gap-3"><button className="text-xs font-semibold text-sky-800" type="button" aria-expanded={expanded===r.p.id} onClick={()=>setExpanded(expanded===r.p.id?null:r.p.id)}>{expanded===r.p.id?'Ocultar fechas':'Ver fechas previstas'}</button>{r.asset&&<Link className="inline-flex items-center gap-1 text-sm font-semibold text-sky-800" to={'/maintenance/pam/'+r.asset.id+'?planId='+encodeURIComponent(r.p.id)}>Gestionar plan <ChevronRight size={16}/></Link>}</div></div>
      {expanded===r.p.id&&<div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs"><strong>Previsión importada {year}</strong><div className="mt-2 flex flex-wrap gap-2">{r.planJobs.length?r.planJobs.map(j=><span key={j.id} className="rounded-md border bg-white px-2 py-1">{j.scheduled_date?dateText(j.scheduled_date):'Fecha sin concretar · '+months[j.month_number-1]+' / semana '+j.week_slot} · {j.status==='PENDING'?'Pendiente en calendario':j.status==='COMPLETED'?'Completada en calendario':j.status}</span>):<span>Sin fechas importadas.</span>}</div>{r.p.schedule_notes&&<p className="mt-2">Notas: {r.p.schedule_notes}</p>}</div>}
      </article>)}</section>:<section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="p-4"><h2 className="font-bold">Calendario de previsiones · {year}</h2><p className="mt-1 text-xs text-slate-600">Cada celda indica cuántas marcas de planificación se importaron ese mes. No acredita ejecución. Selecciona un mes para filtrar los trabajos.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[1000px] border-collapse text-xs"><thead className="bg-slate-100"><tr><th className="sticky left-0 z-10 min-w-56 bg-slate-100 p-3 text-left">Trabajo / equipo</th><th className="p-2 text-left">Periodo</th>{months.map((m,i)=><th key={m} className="p-2"><button type="button" onClick={()=>{setMonth(month===i+1?0:i+1);setView('list')}} className="font-bold text-sky-900 underline">{m.slice(0,3)}</button></th>)}</tr></thead><tbody>{displayed.map(r=><tr key={r.p.id} className="border-t"><th className="sticky left-0 bg-white p-3 text-left font-semibold">{r.name}<span className="mt-1 block font-normal text-slate-500">{r.asset?.code} · {r.asset?.name}</span></th><td className="p-2">{r.period}</td>{months.map((m,i)=>{const jobs=r.planJobs.filter(j=>j.month_number===i+1);return <td key={m} className="p-1 text-center">{jobs.length?<button type="button" title={jobs.map(j=>j.scheduled_date?dateText(j.scheduled_date):'Fecha sin concretar · semana '+j.week_slot).join(', ')} onClick={()=>{setMonth(i+1);setView('list');setSearch(r.p.code)}} className="min-w-9 rounded-md bg-sky-100 px-2 py-2 font-semibold text-sky-900">{jobs.length}</button>:<span className="text-slate-300">—</span>}</td>})}</tr>)}</tbody></table></div></section>}
    {ready&&view!=='overview'&&visibleCount>pageSize&&<div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3 text-sm"><span>{(currentPage-1)*pageSize+1}–{Math.min(currentPage*pageSize,visibleCount)} de {visibleCount} planes · Página {currentPage} de {totalPages}</span><div className="flex gap-2"><button type="button" className={btn} disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>Anterior</button><button type="button" className={btn} disabled={currentPage>=totalPages} onClick={()=>setPage(currentPage+1)}>Siguiente</button></div></div>}
    {ready&&bookControls.length>0&&<section className="mt-4 rounded-xl border bg-white p-4"><h2 className="font-bold">Controles de libros técnicos</h2><p className="text-xs text-slate-500">Frecuencias explícitas en las fichas. Se muestran aparte para no duplicar planes ni atribuir ejecuciones sin verificar.</p>{[...new Set(bookControls.map(x=>x.book.id))].map(id=>{const items=bookControls.filter(x=>x.book.id===id);return <details key={id} className="mt-2 rounded-lg border p-3"><summary className="cursor-pointer font-semibold">{items[0].book.title} · {items.length} controles</summary><ul className="mt-2 space-y-1 text-sm">{items.map(({field})=><li key={field.id}>{field.label} {freq==='ALL'?' · '+field.frequency:''}</li>)}</ul><Link className="mt-2 inline-block font-semibold text-sky-800 underline" to={bookHref(id)}>Abrir ficha de revisión</Link></details>})}</section>}
    {ready&&(freq==='Diario'||freq==='ALL')&&<section className="mt-4 rounded-xl border bg-white p-4"><h2 className="font-bold">Controles de piscina y SPA</h2><div className="mt-2 flex flex-wrap gap-4"><Link className="text-sky-800 underline" to="/pools">Piscina exterior</Link><Link className="text-sky-800 underline" to="/spa">Piscina SPA</Link></div></section>}
    <nav className="mt-4 flex flex-wrap gap-4 text-sm font-semibold text-sky-800"><Link to="/registros-tecnicos/libros/plan-anual?vista=origen">Consultar matriz original del PAM</Link><Link to="/registros-tecnicos">Registros técnicos</Link><Link to="/apparatusregistry">Inventario de equipos</Link><Link to="/providers">Proveedores</Link></nav>
  </div></div>
}
