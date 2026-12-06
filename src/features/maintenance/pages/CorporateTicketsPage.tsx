import { useEffect,useMemo,useState } from 'react'
import { Link } from 'react-router-dom'
import { BedDouble,ClipboardCheck,ConciergeBell,ChefHat,Waves,Briefcase,ShieldCheck,Building2,Layers,Printer,RefreshCw } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { dateBounds,departments,type DateRange } from '../ticketImportPreview'
type Ticket={reference_key:string;reference:string;center:string;category:string;subcategory:string;location:string;department:string;description:string;corporate_status:string;priority:string;created_date:string|null;changed_date:string|null;resolved_date:string|null;lifecycle:string}
const columns='reference_key,reference,center,category,subcategory,location,department,description,corporate_status,priority,created_date,changed_date,resolved_date,lifecycle'
const labels:Record<string,string>={OPEN:'Abierto',UNKNOWN:'Sin clasificar',CLOSED_EXPLICIT:'Cerrado según informe',MISSING_REVIEW:'Posible cierre · revisar',CLOSED_CONFIRMED:'Cierre confirmado'}
const periods:[DateRange,string][]=[['ALL','Todos'],['DAY','Día'],['WEEK','Semana'],['MONTH','Mes'],['YEAR','Año'],['CUSTOM','Intervalo']]
const icons:Record<string,typeof Layers>={'':Layers,'Recepción':ConciergeBell,'Pisos':BedDouble,'Supervisión de Pisos':ClipboardCheck,'Control de calidad':ShieldCheck,'Dirección':Briefcase,'Cocina':ChefHat,'Spa':Waves}
const pageSize=25
const btn='inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50'
export default function CorporateTicketsPage(){
 const {hotel,isPlatformAdmin,loading:hotelLoading}=useHotelScope()
 const [gate,setGate]=useState<{hotelId:string;enabled:boolean}|null>(null)
 const enabled=!!hotel&&gate?.hotelId===hotel.id&&gate.enabled&&isPlatformAdmin
 const gateLoaded=!!hotel&&gate?.hotelId===hotel.id
 const [dept,setDept]=useState(''),[status,setStatus]=useState(''),[lifecycle,setLifecycle]=useState(''),[priority,setPriority]=useState('')
 const [range,setRange]=useState<DateRange>('ALL'),[anchor,setAnchor]=useState(new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'})),[from,setFrom]=useState(''),[to,setTo]=useState('')
 const [reference,setReference]=useState(''),[room,setRoom]=useState(''),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0)
 const [data,setData]=useState<Ticket[]>([]),[total,setTotal]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const [options,setOptions]=useState<{status:string[];priority:string[]}>({status:[],priority:[]})
 const [printRows,setPrintRows]=useState<Ticket[]|null>(null)
 const [printBusy,setPrintBusy]=useState(false)
 const [selected,setSelected]=useState<Ticket|null>(null)
 const [history,setHistory]=useState<{event_type:string;occurred_at:string;previous_lifecycle:string|null;new_lifecycle:string}[]>([])
 const [historyError,setHistoryError]=useState('')
 const [confirming,setConfirming]=useState(false)
 const [start,end]=dateBounds(range,anchor,from,to)
 const invalidRange=range==='CUSTOM'&&!!from&&!!to&&from>to
 useEffect(()=>{
  let active=true;setGate(null);setOptions({status:[],priority:[]});setData([]);setTotal(null);setSelected(null);setPrintRows(null)
  if(!hotelLoading&&isPlatformAdmin&&hotel?.id){
   const h=hotel.id
   void supabase.rpc('corporate_ticket_storage_enabled',{target_hotel_id:h}).then(async r=>{
    if(!active)return
    setGate({hotelId:h,enabled:!r.error&&r.data===true})
    if(r.error||r.data!==true)return
    const f=await supabase.rpc('corporate_ticket_filter_options',{target_hotel_id:h})
    if(active&&!f.error&&f.data)setOptions({status:f.data.status??[],priority:f.data.priority??[]})
   })
  }
  return()=>{active=false}
 },[hotel?.id,hotelLoading,isPlatformAdmin,refresh])
 function query(h:string){
  let q=supabase.from('corporate_tickets').select(columns,{count:'exact'}).eq('hotel_id',h)
  if(dept)q=q.eq('department',dept)
  if(status)q=q.eq('corporate_status',status)
  if(lifecycle)q=q.eq('lifecycle',lifecycle)
  if(priority)q=q.eq('priority',priority)
  if(start)q=q.gte('created_date',start)
  if(end)q=q.lte('created_date',end)
  if(reference.trim())q=q.ilike('reference','%'+reference.trim().replace(/[%_]/g,'')+'%')
  if(room.trim())q=q.eq('subcategory',room.trim())
  return q.order('created_date',{ascending:false,nullsFirst:false}).order('reference_key')
 }
 useEffect(()=>{
  let active=true;setSelected(null);setPrintRows(null)
  if(!enabled||!hotel?.id||invalidRange){setData([]);setTotal(null);return}
  const h=hotel.id;setBusy(true);setError('');setData([]);setTotal(null)
  void query(h).range(page*pageSize,page*pageSize+pageSize-1).then(r=>{
   if(!active)return
   setBusy(false);if(r.error){setError('No se pudieron consultar los tickets.');return}
   setData((r.data??[]) as Ticket[]);setTotal(r.count)
  })
  return()=>{active=false}
 },[enabled,hotel?.id,dept,status,lifecycle,priority,start,end,reference,room,page,refresh,invalidRange])
 useEffect(()=>{
  let active=true;setHistory([]);setHistoryError('')
  if(enabled&&hotel?.id&&selected){
   void supabase.from('corporate_ticket_events').select('event_type,occurred_at,previous_lifecycle,new_lifecycle').eq('hotel_id',hotel.id).eq('reference_key',selected.reference_key).order('occurred_at',{ascending:false}).limit(100).then(r=>{if(active){if(r.error)setHistoryError('No se pudo consultar el histórico.');else setHistory(r.data??[])}})
  }
  return()=>{active=false}
 },[hotel?.id,enabled,selected?.reference_key])
 const maxPage=Math.max(0,Math.ceil((total??0)/pageSize)-1)
 const description=useMemo(()=>[dept||'Todos los departamentos',status||'Todos los estados',lifecycle?labels[lifecycle]:'Todos los cierres',priority||'Todas las prioridades',start||'Inicio',end||'Fin',room&&'Habitación/subcategoría '+room,reference&&'Referencia '+reference].filter(Boolean).join(' · '),[dept,status,lifecycle,priority,start,end,room,reference])
 async function printSelection(){
  if(!enabled||!hotel?.id||invalidRange||printBusy||!total)return
  if(total>5000){setError('Para imprimir más de 5.000 tickets, selecciona un periodo menor.');return}
  setPrintBusy(true);setError('')
  try{
   const rows:Ticket[]=[]
   for(let i=0;i<total;i+=500){const r=await query(hotel.id).range(i,i+499);if(r.error)throw Error('No se pudo preparar la impresión.');rows.push(...(r.data??[]) as Ticket[])}
   setPrintRows(rows)
  }catch{setError('No se pudo preparar la impresión.')}
  finally{setPrintBusy(false)}
 }
 useEffect(()=>{if(printRows){const t=window.setTimeout(()=>window.print(),100);return()=>window.clearTimeout(t)}},[printRows])
 async function confirmClose(){
  if(!hotel?.id||!selected||selected.lifecycle!=='MISSING_REVIEW'||!enabled||confirming)return
  if(!window.confirm('Confirma que el ticket está cerrado en el sistema corporativo. Se conservará su histórico.'))return
  setConfirming(true)
  try{const r=await supabase.rpc('corporate_confirm_missing',{target_hotel_id:hotel.id,reference_keys:[selected.reference_key]});if(r.error||r.data!==1){setError('No se confirmó el cierre. Actualiza el listado.');return}setSelected(null);setRefresh(n=>n+1)}
  finally{setConfirming(false)}
 }
 if(hotelLoading||(!gateLoaded&&isPlatformAdmin&&hotel))return <main className="p-6">Comprobando disponibilidad…</main>
 if(!isPlatformAdmin)return <main className="p-6">Acceso restringido. <Link to="/taller">Volver</Link></main>
 if(!enabled)return <main className="p-6 space-y-3"><Link to="/taller" className={btn}>Volver al taller</Link><h1 className="text-xl font-bold">Tickets del hotel</h1><p>Almacenamiento compartido pendiente de habilitación autorizada. No se muestran datos de prueba.</p><Link className={btn} to="/admin/importar-tickets">Consultar importación local</Link></main>
 return <main className="mx-auto max-w-[1500px] space-y-3 p-4">
 <div className="space-y-3 print:hidden">
  <header className="flex flex-wrap items-center justify-between gap-2"><Link className={btn} to="/taller">Volver al taller</Link><h1 className="text-2xl font-bold">Tickets del hotel</h1><button className={btn} onClick={()=>setRefresh(n=>n+1)} disabled={busy}><RefreshCw size={17}/>Actualizar</button></header>
  <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">{['',...departments,'Sin identificar'].map(d=>{const Icon=icons[d]??Building2;return <button key={d} aria-pressed={dept===d} className={'flex min-h-14 items-center justify-center gap-2 rounded-lg border p-2 text-sm '+(dept===d?'bg-teal-700 text-white':'bg-white')} onClick={()=>{setDept(d);setPage(0)}}><Icon size={18}/>{d||'Todos'}</button>})}</div>
  <div className="flex flex-wrap gap-2">{periods.map(([p,label])=><button key={p} className={btn+(range===p?' bg-teal-700 text-white':' bg-white')} onClick={()=>{setRange(p);setPage(0)}}>{label}</button>)}
   {range==='YEAR'?<input aria-label="Año" type="number" min="1900" max="2100" className="w-24 rounded border p-2" value={anchor.slice(0,4)} onChange={e=>{if(e.target.value.length===4){setAnchor(e.target.value+'-01-01');setPage(0)}}}/>:range==='CUSTOM'?<><input aria-label="Desde" type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(0)}}/><input aria-label="Hasta" type="date" value={to} onChange={e=>{setTo(e.target.value);setPage(0)}}/></>:range!=='ALL'?<input aria-label="Fecha de referencia" type="date" value={anchor} onChange={e=>{if(e.target.value)setAnchor(e.target.value);setPage(0)}}/>:null}</div>
  <div className="flex flex-wrap gap-2">{['',...options.status].map(s=><button key={s} className={btn+(status===s?' bg-teal-700 text-white':' bg-white')} onClick={()=>{setStatus(s);setPage(0)}}>{s||'Todos los estados'}</button>)}</div>
  <div className="flex flex-wrap gap-2"><select aria-label="Criticidad" className="rounded border p-2" value={priority} onChange={e=>{setPriority(e.target.value);setPage(0)}}><option value="">Todas las prioridades</option>{options.priority.map(p=><option key={p}>{p}</option>)}</select><select aria-label="Situación de cierre" className="rounded border p-2" value={lifecycle} onChange={e=>{setLifecycle(e.target.value);setPage(0)}}><option value="">Todos los cierres</option>{Object.entries(labels).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select><input aria-label="Referencia" placeholder="Referencia" className="rounded border p-2" value={reference} onChange={e=>{setReference(e.target.value);setPage(0)}}/><input aria-label="Habitación o subcategoría exacta" placeholder="Habitación / subcategoría" className="rounded border p-2" value={room} onChange={e=>{setRoom(e.target.value);setPage(0)}}/><button className={btn} disabled={busy||printBusy||!total||invalidRange} onClick={()=>void printSelection()}><Printer size={17}/>{printBusy?'Preparando…':'Imprimir selección / PDF'}</button></div>
  {invalidRange&&<p role="alert">La fecha inicial debe ser anterior a la final.</p>}
  {error&&<p role="alert" className="text-red-700">{error}</p>}
  <p>{busy?'Consultando…':total===null?'Datos no disponibles':total+' tickets · '+description}</p>
  <div className="overflow-auto rounded-lg border bg-white" style={{maxHeight:'55vh'}}><table className="w-full text-sm text-left"><thead className="sticky top-0 bg-slate-100"><tr>{['Referencia','Fecha','Departamento','Ubicación','Descripción','Estado','Criticidad','Cierre'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{data.map(t=><tr key={t.reference_key} className="border-t"><td className="p-2"><button className="font-semibold underline" onClick={()=>setSelected(t)}>{t.reference}</button></td><td className="p-2 whitespace-nowrap">{t.created_date||'—'}</td><td className="p-2">{t.department}</td><td className="p-2">{[t.category,t.subcategory,t.location].filter(Boolean).join(' · ')||'—'}</td><td className="p-2 min-w-48">{t.description||'—'}</td><td className="p-2">{t.corporate_status}</td><td className="p-2">{t.priority||'—'}</td><td className="p-2">{labels[t.lifecycle]}</td></tr>)}</tbody></table>{!busy&&total===0&&<p className="p-4">No hay tickets para la selección.</p>}</div>
  <div className="flex items-center gap-2"><button className={btn} disabled={busy||page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page+1} de {maxPage+1}</span><button className={btn} disabled={busy||page>=maxPage} onClick={()=>setPage(p=>p+1)}>Siguiente</button></div>
  {selected&&<section className="rounded-lg border bg-white p-4"><div className="flex justify-between"><strong>{selected.reference}</strong><button className={btn} onClick={()=>setSelected(null)}>Cerrar detalle</button></div><p>{selected.description}</p><p>{selected.category} · {selected.subcategory} · {selected.location}</p><p>Creación: {selected.created_date||'—'} · Resolución: {selected.resolved_date||'No consta'}</p><h2 className="font-bold mt-3">Histórico de cambios</h2>{historyError&&<p>{historyError}</p>}{history.map((h,i)=><p key={i}>{new Date(h.occurred_at).toLocaleString('es-ES')} · {labels[h.previous_lifecycle??'']??'Alta'} → {labels[h.new_lifecycle]}</p>)}{selected.lifecycle==='MISSING_REVIEW'&&<button className={btn} disabled={confirming} onClick={()=>void confirmClose()}>Confirmar cierre corporativo</button>}</section>}
 </div>
 {printRows&&<section className="hidden print:block"><h1 className="font-bold text-lg">Tickets de mantenimiento · {hotel?.name}</h1><p>{description} · {printRows.length} tickets</p><table className="w-full text-xs"><thead><tr>{['Referencia','Fecha','Departamento','Ubicación','Descripción','Estado','Criticidad','Cierre'].map(h=><th key={h} className="border p-1 text-left">{h}</th>)}</tr></thead><tbody>{printRows.map(t=><tr key={t.reference_key}>{[t.reference,t.created_date,t.department,[t.category,t.subcategory,t.location].filter(Boolean).join(' · '),t.description,t.corporate_status,t.priority,labels[t.lifecycle]].map((v,i)=><td key={i} className="border p-1 align-top">{v||'—'}</td>)}</tr>)}</tbody></table></section>}
 </main>
}
