import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type ErrorInfo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarDays, FileText, RefreshCw, ChevronRight } from 'lucide-react'
import BrandLogo from '../../../shared/components/branding/BrandLogo'
import { BackButton, HomeButton } from '../../../shared/components/navigation/NavigationButtons'
import { useHotelDay } from '../../../shared/maintenance/useHotelDay'
import { pamCycle } from '../../../shared/maintenance/pamRecurrence'
import { loadPdfLibraries } from '../../../shared/components/reports/loadPdfLibraries'
import { previewPdf } from '../../../shared/components/reports/pdfPreview'
import { bookDefinitions } from '../../technicalbooks/bookDefinitions'
import { waterBook, waterShifts, waterShiftStatus } from '../../waterquality/waterBooks'
import type { WaterSampleSummary } from '../../waterquality/waterBooks'

export type Plan = { id: string; apparatus_registry_id: string | null; code: string; name: string; maintenance_type: string; external_company: string | null; provider_id: string | null; periodicity_value: number | null; periodicity_unit: string | null; next_due_date: string | null; start_date: string | null; booking_required: boolean; schedule_notes: string | null }
export type Asset = { id: string; source_id: number | null; code: string; name: string; plant: string | null; location: string | null; maintenance: string | null }
export type Job = { id: string; maintenance_plan_id: string; scheduled_date: string | null; plan_year: number; month_number: number; week_slot: number; status: string }
export type Execution = { id: string; maintenance_plan_id: string; scheduled_date: string | null; executed_at: string | null; result: string }
export type Binding = { id?: string; plan_id: string; book_id: string }
export type SourceLink = { id: string; maintenance_plan_id: string; mark_code: string; plan_year: number }
export type Provider = { id: string; trade_name: string | null; legal_name: string | null }
export type Dataset = { plans: Plan[]; assets: Asset[]; jobs: Job[]; executions: Execution[]; bindings: Binding[]; links: SourceLink[]; providers: Provider[]; water?: { records: WaterSampleSummary[]; error: string } }
const empty: Dataset = { plans: [], assets: [], jobs: [], executions: [], bindings: [], links: [], providers: [] }
const frequencies = ['Diario','Semanal','Quincenal','Mensual','Bimensual','Trimestral','Semestral','Anual','Según necesidad','Otra / sin definir']
const actionLabels: Record<string,string> = { F:'Ficha de revisión', EXT:'Mantenimiento externo', RG:'Revisión general', L:'Limpieza', LF:'Limpieza de filtros', E:'Engrase', CP:'Control de presiones', DE:'Dosificación de enzimas' }
const fieldClass = 'mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900'
const btn = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40'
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
const intervalLabels:Record<string,string>={Diario:'Cada día',Semanal:'Cada semana',Quincenal:'Cada 2 semanas',Mensual:'Cada mes',Bimensual:'Cada 2 meses',Trimestral:'Cada 3 meses',Semestral:'Cada 6 meses',Anual:'Cada 12 meses','Según necesidad':'Según necesidad'}
const monthLabels=['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
function intervalText(period:string){return intervalLabels[period]||period}
function plannedMonths(period:string,months:number[]){return ['Mensual','Bimensual','Trimestral','Semestral','Anual'].includes(period)?months.map(m=>monthLabels[m-1]).filter(Boolean).join(', '):''}
function periodDetail(p: Plan) {
  const f = frequency(p)
  if (f !== 'Otra / sin definir') return f
  const unit = ({DAY:'días',WEEK:'semanas',MONTH:'meses',YEAR:'años'} as Record<string,string>)[p.periodicity_unit || '']
  return p.periodicity_value && unit ? 'Cada '+p.periodicity_value+' '+unit : 'Sin definir'
}
function bookHref(id: string) { return id==='pool'?'/pools':id==='spa'?'/spa':'/registros-tecnicos/libros/'+encodeURIComponent(id) }
function cycleDate(value:string|null|undefined){if(!value)return '—';return value.length===7?(monthLabels[Number(value.slice(5))-1]||'—')+' '+value.slice(0,4):dateText(value)}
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
export type PamCount = {frequency:string; count:number}
type DashboardProps = { hotel: {id:string;name:string}|null; loadDataset:(hotelId:string,frequency?:string,today?:string)=>Promise<Dataset>; loadCounts?:(hotelId:string)=>Promise<PamCount[]>; embedded?:boolean; preview?:boolean }
const periodLabels:Record<string,string>={Diario:'Diarias',Semanal:'Semanales',Quincenal:'Quincenales',Mensual:'Mensuales',Bimensual:'Bimestrales',Trimestral:'Trimestrales',Semestral:'Semestrales',Anual:'Anuales','Según necesidad':'Según necesidad','Otra / sin definir':'Sin clasificar'}
const controlFreq:Record<string,string>={Diario:'D',Semanal:'S',Mensual:'M','Según necesidad':'V'}
const poolBook=waterBook('pool'),spaBook=waterBook('spa')
function controlsFor(period:string){
  const controls=bookDefinitions.map(book=>({book,title:book.title,fields:book.fields.filter(f=>f.frequency&&f.frequency===controlFreq[period]),href:bookHref(book.id)+'?frequency='+encodeURIComponent(controlFreq[period]||'ALL')+'&returnPam='+encodeURIComponent(period)})).filter(b=>b.fields.length>0)
  if(period==='Diario')controls.push({book:poolBook,title:'Piscina exterior',fields:poolBook.fields.filter(f=>f.section==='Control diario'),href:bookHref('pool')+'?returnPam=Diario'},{book:spaBook,title:'SPA',fields:spaBook.fields.filter(f=>f.section==='Control diario'),href:bookHref('spa')+'?returnPam=Diario'})
  return controls
}
type GridRow={id:string;code:string;name:string;work:string;location:string;responsible:string;state:string;href:string|null;action:string;period:string;next:string|null;months:number[];cycleWindow?:string;cycleNote?:string;precision?:'day'|'month'|'none'}
export function PamDashboard({hotel,loadDataset,loadCounts,embedded=false,preview=false}:DashboardProps){
 const navigate=useNavigate(),today=useHotelDay()
 const [counts,setCounts]=useState<PamCount[]>([]),[countsLoading,setCountsLoading]=useState(true),[countError,setCountError]=useState('')
 const [freq,setFreq]=useState(()=>{const period=new URLSearchParams(globalThis.location?.search||'').get('period')||'';return frequencies.includes(period)?period:''}),[data,setData]=useState<Dataset>(empty),[loading,setLoading]=useState(false),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[loadedFreq,setLoadedFreq]=useState('')
 const [selected,setSelected]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(1),[exporting,setExporting]=useState(false)
 const gridRef=useRef<HTMLElement|null>(null),firstRow=useRef<HTMLButtonElement|null>(null)
 const pageSize=30
 const controlCounts=useMemo(()=>Object.fromEntries(frequencies.map(p=>[p,controlsFor(p).reduce((n,b)=>n+b.fields.length,0)])),[])
 useEffect(()=>{
   let active=true;setCountsLoading(true);setCountError('');setCounts([])
   if(!hotel?.id){setCountsLoading(false);return}
   const promise=loadCounts?loadCounts(hotel.id):loadDataset(hotel.id,'ALL').then(d=>frequencies.map(f=>({frequency:f,count:d.plans.filter(p=>frequency(p)===f).length})))
   promise.then(result=>{if(active)setCounts(result)}).catch(e=>{if(active)setCountError(e instanceof Error?e.message:'No se pudieron consultar las cantidades.')}).finally(()=>{if(active)setCountsLoading(false)})
   return()=>{active=false}
 },[hotel?.id,loadCounts,loadDataset,attempt])
 useEffect(()=>{
   let active=true;setData(empty);setLoadedFreq('');setError('')
   if(!hotel?.id||!freq){setLoading(false);return}
   setLoading(true)
   loadDataset(hotel.id,freq,today).then(d=>{if(active){setData(d);setLoadedFreq(freq)}}).catch(e=>{if(active)setError(e instanceof Error?e.message:'No se pudo cargar el listado.')}).finally(()=>{if(active)setLoading(false)})
   return()=>{active=false}
 },[hotel?.id,freq,attempt,loadDataset,today])
 const rows=useMemo<GridRow[]>(()=>{
   if(!freq||loadedFreq!==freq)return []
   const assets=new Map(data.assets.map(a=>[a.id,a])), providers=new Map(data.providers.map(p=>[p.id,p]))
   const jobs=indexBy(data.jobs.filter(j=>j.plan_year===Number(today.slice(0,4))),j=>j.maintenance_plan_id),links=indexBy(data.links,l=>l.maintenance_plan_id),bindings=indexBy(data.bindings,b=>b.plan_id),executions=indexBy(data.executions,e=>e.maintenance_plan_id)
   const allJobs=indexBy(data.jobs,j=>j.maintenance_plan_id)
   const result:GridRow[]=data.plans.filter(p=>frequency(p)===freq).map(p=>{
     const a=assets.get(p.apparatus_registry_id||''),provider=providers.get(p.provider_id||'')
     const external=p.maintenance_type==='EXTERNAL', listed=a?.maintenance?.trim()||''
     const company=external?(provider?.trade_name||provider?.legal_name||p.external_company||(!/^SB\s*HOTELS?$|^SSTT$/i.test(listed)?listed:'')||'Por confirmar'):'SSTT'
     const books=[...new Set((bindings.get(p.id)||[]).map(b=>b.book_id))]
     const sourceCodes=[...new Set((links.get(p.id)||[]).map(l=>l.mark_code))]
     const sourceRow=Number(p.code.match(/-R(\d+)-/)?.[1]||0)
     const sourceName=({6:'Preventivo diario/semanal',7:'Piscina exterior · R-SSTT-01-03',8:'SPA · R-SSTT-01-03'} as Record<number,string>)[sourceRow]||cleanName(p.name)
     const actions=sourceCodes.map(k=>actionLabels[k]||k).join(' · ')||'Revisión'
     const cycle=pamCycle(p,allJobs.get(p.id)||[],executions.get(p.id)||[],today)
     const book=books.length===1?books[0]:null
     const detail=a?'/maintenance/pam/'+encodeURIComponent(a.id)+'?planId='+encodeURIComponent(p.id):null
     const href=book?(bookHref(book)+(book==='pool'||book==='spa'?'?returnPam=Diario':'?asset='+encodeURIComponent(a?.id||'')+'&returnPam='+encodeURIComponent(freq))):detail
     return {id:p.id,code:a?.code||p.code,name:a?.name||cleanName(p.name),work:sourceName+' · '+actions,location:[a?.plant,a?.location].filter(Boolean).join(' · ')||'—',responsible:company,state:cycle.state,href,action:book?'Abrir ficha':sourceCodes.includes('F')?'Consultar plan':'Registrar actuación',period:periodDetail(p),next:cycle.next,cycleWindow:cycle.window,cycleNote:cycle.note,precision:cycle.precision,months:[...new Set((jobs.get(p.id)||[]).map(j=>j.month_number))].sort((a,b)=>a-b)}
   })
   return result.sort((a,b)=>a.code.localeCompare(b.code,'es',{numeric:true})||a.name.localeCompare(b.name,'es'))
 },[data,freq,loadedFreq,today])
 const bookGroups=useMemo(()=>controlsFor(freq),[freq])
 const bookRows=useMemo<GridRow[]>(()=>bookGroups.flatMap(({book,title,fields,href})=>fields.map(field=>({id:'control:'+book.id+':'+field.id,code:book.code,name:field.label,work:title,location:'Según ficha',responsible:'SSTT',state:'Consultar historial',href,action:'Abrir ficha',period:book.id==='pool'||book.id==='spa'?'2 veces al día':freq,next:null,months:[]}))),[bookGroups,freq])
 const waterRows:GridRow[]=freq==='Diario'?bookGroups.filter(b=>b.book.id==='pool'||b.book.id==='spa').flatMap(({book,title,href})=>waterShifts.map(shift=>{const info=waterShiftStatus(data.water?.records||[],book.id,today,shift.id);return {id:'sample:'+book.id+':'+shift.id,code:book.code,name:title+' · '+shift.label,work:'Muestra de control de agua',location:title,responsible:'SSTT',state:data.water?.error||!data.water?'Sin confirmar':info.status+(info.time?' · '+info.time:''),href,action:'Abrir ficha',period:'2 veces al día',next:today,months:[]}})):[]
 const filteredWaterRows=waterRows.filter(r=>normalize([r.code,r.name,r.work].join(' ')).includes(normalize(search.trim())))
 const filteredBookRows=bookRows.filter(r=>normalize([r.code,r.name,r.work].join(' ')).includes(normalize(search.trim())))
 const filtered=useMemo(()=>rows.filter(r=>normalize([r.code,r.name,r.work,r.location,r.responsible].join(' ')).includes(normalize(search.trim()))),[rows,search])
 const visible=filtered.slice((page-1)*pageSize,page*pageSize),activeRow=visible.find(r=>r.id===selected)||visible[0],pages=Math.max(1,Math.ceil(filtered.length/pageSize))
 useEffect(()=>{setPage(1);setSelected('')},[freq,search,attempt])
 useEffect(()=>{if(!loading&&loadedFreq===freq&&freq){const frame=requestAnimationFrame(()=>{gridRef.current?.scrollIntoView({behavior:'smooth',block:'start'});firstRow.current?.focus({preventScroll:true})});return()=>cancelAnimationFrame(frame)}},[freq,loadedFreq,loading])
 function selectPeriod(period:string){setFreq(period);setSearch('');setPage(1);setSelected('');if(freq===period){gridRef.current?.scrollIntoView({behavior:'smooth'});firstRow.current?.focus({preventScroll:true})}}
 async function exportPdf(){
   setExporting(true)
   try{const {jsPDF,autoTable}=await loadPdfLibraries();const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'})
     doc.setFontSize(15);doc.text('R-SSTT-01-01 · PAM · '+periodLabels[freq],12,14);doc.setFontSize(9);doc.text((hotel?.name||'')+' · '+dateText(today)+' · '+(filtered.length+filteredBookRows.length+filteredWaterRows.length)+' registros de consulta',12,21)
     autoTable(doc,{startY:27,margin:{left:10,right:10,bottom:13},theme:'grid',styles:{fontSize:8,cellPadding:2},headStyles:{fillColor:[23,62,89]},head:[['Código','Equipo / control','Actuación','Periodicidad','Meses previstos','Ubicación','Responsable','Periodo / fecha','Siguiente previsto','Estado']],body:[...filtered,...filteredWaterRows,...filteredBookRows].map(r=>[r.code,r.name,r.work,intervalText(r.period),plannedMonths(r.period,r.months)||'—',r.location,r.responsible,cycleDate(r.cycleWindow),cycleDate(r.next),r.state])})
     const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFontSize(8);doc.text('Arias Suite · Consulta del plan, no acredita ejecución · '+i+'/'+n,12,202)}previewPdf(doc,'PAM-'+freq+'-'+today+'.pdf')
   }catch(e){setError(e instanceof Error?e.message:'No se pudo generar el PDF.')}finally{setExporting(false)}
 }
 return <div className={embedded?'text-slate-900':'min-h-screen bg-slate-100 p-3 text-slate-900 sm:p-5'}><div className="mx-auto max-w-[1500px]">
   {!embedded&&<header className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-3 shadow-sm"><div className="flex items-center gap-3"><BrandLogo onActivate={()=>navigate('/')} className="h-10 w-auto"/><div><h1 className="text-xl font-bold">Plan anual de mantenimiento</h1><p className="text-xs text-slate-500">R-SSTT-01-01 · {hotel?.name}</p></div></div><div className="flex gap-2"><BackButton onBack={()=>navigate('/maintenance')}/><HomeButton onHome={()=>navigate('/')}/></div></header>}
   {preview&&<p className="mb-2 rounded-lg bg-amber-50 p-2 text-xs">Vista de pruebas.</p>}
   <section aria-label="Revisiones por periodicidad" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
    {frequencies.filter(f=>f!=='Otra / sin definir'||countsLoading||counts.some(c=>c.frequency===f&&c.count>0)).map(f=>{const n=counts.find(c=>c.frequency===f)?.count||0,extra=controlCounts[f]||0;return <button key={f} type="button" aria-pressed={freq===f} onClick={()=>selectPeriod(f)} className={'min-h-[82px] rounded-xl border p-3 text-left shadow-sm transition hover:border-sky-600 '+(freq===f?'border-sky-700 bg-sky-50 ring-2 ring-sky-200':'border-slate-200 bg-white')}><div className="flex items-center justify-between gap-1"><strong className="text-sm">{periodLabels[f]}</strong><CalendarDays size={16} className="text-sky-700"/></div><div className="mt-1 flex items-baseline gap-1"><strong className="text-2xl tabular-nums text-sky-900">{countsLoading||countError?'—':n}</strong><span className="text-xs text-slate-600">planes</span></div><p className="text-xs text-slate-500">{intervalText(f)}</p>{f==='Diario'&&<p className="text-xs font-semibold text-sky-800">4 muestras de agua al día</p>}{extra>0&&<p className="text-xs text-slate-600">+ {extra} controles de ficha</p>}{['Quincenal','Bimensual'].includes(f)&&!n&&<p className="text-xs text-amber-800">Por verificar</p>}</button>})}
   </section>
   {countError&&<p role="alert" className="mt-2 text-sm text-red-700">{countError} <button className="underline" onClick={()=>setAttempt(a=>a+1)}>Reintentar</button></p>}
   {freq&&<section ref={gridRef} className="mt-4 scroll-mt-3 rounded-xl border bg-white shadow-sm">
     <header className="flex flex-wrap items-center justify-between gap-2 border-b p-3"><div><h2 className="text-base font-bold">Revisiones {periodLabels[freq].toLowerCase()}</h2><p className="text-xs text-slate-500">{loadedFreq===freq?filtered.length+' planes · '+filteredBookRows.length+' campos de libros técnicos'+(freq==='Diario'?' · 4 muestras de agua/día':''):''}</p></div><div className="flex flex-wrap gap-2"><input aria-label="Buscar en listado" className={fieldClass+' mt-0 max-w-48'} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar código o equipo"/><button className={btn} disabled={loading||exporting||(!filtered.length&&!filteredBookRows.length&&!filteredWaterRows.length)} onClick={()=>void exportPdf()}><FileText size={16}/>PDF</button><button className={btn} disabled={loading} onClick={()=>setAttempt(a=>a+1)}><RefreshCw size={16}/>Actualizar</button></div></header>
     {error&&<p role="alert" className="p-3 text-sm text-red-700">{error}</p>}
     {loading||loadedFreq!==freq&&!error?<p role="status" className="p-4 text-sm text-slate-500">Cargando esta periodicidad…</p>:!filtered.length?<p className="p-4 text-sm text-slate-600">No hay planes registrados con estos filtros. Consulta los libros técnicos si corresponde.</p>:<>
      <div className="overflow-auto max-h-[60vh]"><table className="w-full min-w-[950px] text-left text-sm"><thead className="sticky top-0 bg-slate-100 text-xs text-slate-700"><tr>{['Código','Equipo / control','Actuación','Periodicidad','Ubicación','Estado','Acción'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{visible.map((r,i)=><tr key={r.id} onClick={()=>setSelected(r.id)} onDoubleClick={()=>{if(r.href)navigate(r.href)}} className={'cursor-pointer border-t '+(activeRow?.id===r.id?'bg-sky-50':'bg-white hover:bg-slate-50')}><td className="p-2"><button ref={i===0?firstRow:undefined} type="button" className="font-semibold text-sky-800 underline" onClick={()=>setSelected(r.id)} onKeyDown={e=>{if(e.key==='Enter'&&r.href)navigate(r.href)}}>{r.code}</button></td><td className="p-2 font-semibold">{r.name}</td><td className="p-2">{r.work}</td><td className="p-2"><span className="font-semibold">{intervalText(r.period)}</span>{plannedMonths(r.period,r.months)&&<span className="block text-xs text-slate-500">{plannedMonths(r.period,r.months)}</span>}</td><td className="p-2">{r.location}</td><td className="p-2"><span className={'rounded px-2 py-1 text-xs '+badge(r.state)}>{r.state}</span>{r.cycleWindow&&<span className="mt-1 block text-xs text-slate-600">{r.precision==='month'?'Periodo: ':'Fecha: '}{cycleDate(r.cycleWindow)}</span>}{r.next&&r.next!==r.cycleWindow&&<span className="block text-xs text-slate-600">Siguiente previsto: {cycleDate(r.next)}</span>}{r.cycleNote&&<details className="mt-1 max-w-48 text-xs text-slate-500"><summary>Detalle</summary>{r.cycleNote}</details>}</td><td className="p-2">{r.href?<Link className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-sky-800" to={r.href}>{r.action}<ChevronRight size={14}/></Link>:'Sin ficha vinculada'}</td></tr>)}</tbody></table></div>
      {pages>1&&<div className="flex items-center justify-between border-t p-2 text-xs"><span>Página {page} de {pages}</span><div className="flex gap-2"><button className={btn} disabled={page<=1} onClick={()=>{setPage(p=>p-1);setSelected('')}}>Anterior</button><button className={btn} disabled={page>=pages} onClick={()=>{setPage(p=>p+1);setSelected('')}}>Siguiente</button></div></div>}
      <footer className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t bg-white p-3 shadow-sm"><div className="text-xs text-slate-500">Seleccionado: <strong className="text-slate-900">{activeRow?.code} · {activeRow?.name}</strong></div>{activeRow?.href&&<Link className="rounded-lg bg-sky-800 px-4 py-2 text-sm font-bold text-white" to={activeRow.href}>{activeRow.action==='Consultar plan'?'Consultar plan':'Realizar revisión'}</Link>}</footer>
     </>}
   </section>}
   {freq&&loadedFreq===freq&&!loading&&bookGroups.length>0&&<section aria-label="Controles de libros técnicos" className="mt-3 rounded-xl border bg-white p-3 shadow-sm"><h2 className="text-base font-bold">Controles de libros técnicos</h2><p className="mt-1 text-xs text-slate-500">{intervalText(freq)} · Campos definidos por ficha; no equivalen a revisiones independientes.</p><div className="mt-2 space-y-2">{bookGroups.map(({book,title,fields,href})=>{const shown=fields.filter(field=>filteredBookRows.some(r=>r.id==='control:'+book.id+':'+field.id));if(!shown.length)return null;return <details key={book.id} className="rounded-lg border border-slate-200 bg-white"><summary className="cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-slate-800">{title} · {fields.length} controles{(book.id==='pool'||book.id==='spa')&&<span className="ml-2 text-xs font-semibold text-sky-800">2 al día</span>} <span className="ml-2 text-xs font-normal text-slate-500">{book.code}</span></summary><div className="border-t px-3 py-3">{(book.id==='pool'||book.id==='spa')&&<div className="mb-3 grid gap-2 sm:grid-cols-2">{waterShifts.map(shift=>{const info=waterShiftStatus(data.water?.records||[],book.id,today,shift.id);return <div key={shift.id} className="rounded-lg border bg-slate-50 p-2"><div className="flex flex-wrap items-center justify-between gap-1"><strong className="text-sm">{shift.label}</strong><span className={'text-xs font-semibold '+(info.status==='Registrada'&&!data.water?.error?'text-emerald-700':'text-slate-600')}>{data.water?.error||!data.water?'Sin confirmar':info.status+(info.time?' · '+info.time:'')}</span></div><Link className="mt-1 inline-block text-sm font-semibold text-sky-800 underline" to={href}>Abrir ficha de control</Link></div>})}{data.water?.error&&<p role="alert" className="text-xs text-amber-800 sm:col-span-2">No se ha podido confirmar el historial de hoy.</p>}<p className="text-xs text-slate-500 sm:col-span-2">Mañana antes de las 12:00; tarde desde las 12:00. Fecha y hora reales al guardar.</p></div>}<ul className="grid gap-1 text-sm sm:grid-cols-2">{shown.map(field=><li key={field.id} className="flex items-center gap-2"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-600"/>{field.label}{field.unit?' ('+field.unit+')':''}</li>)}</ul>{book.id==='spa'&&<p className="mt-2 text-xs text-slate-500">Cloro o bromo según el desinfectante utilizado. No se exigen ambos a la vez.</p>}<Link className="mt-3 inline-flex items-center gap-2 rounded-lg bg-sky-800 px-3 py-2 text-sm font-semibold text-white" to={href}>Abrir ficha completa <ChevronRight size={16}/></Link></div></details>})}</div></section>}
   <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500"><Link className="underline" to="/registros-tecnicos/libros/plan-anual?vista=origen">Matriz original</Link><Link className="underline" to="/registros-tecnicos">Libros técnicos</Link></div>
 </div></div>
}
