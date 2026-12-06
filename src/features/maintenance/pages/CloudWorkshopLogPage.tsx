import { useEffect,useRef,useState,type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft,MessageSquare,Cloud,Plus,RefreshCw,Search,ShieldAlert,UserRound } from 'lucide-react'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { useAuth } from '../../auth/context/AuthProvider'
import { supabase } from '../../../lib/supabase'
import { localWorkshopKey,parseWorkshopEntries,type WorkshopPriority } from '../localWorkshopEntries'
const btn='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 font-semibold disabled:opacity-50'
const field='w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900'
const priorities:Record<WorkshopPriority,string>={NORMAL:'Normal',HIGH:'Alta',CRITICAL:'Crítica'}
const colors={NORMAL:'bg-slate-100 text-slate-700',HIGH:'bg-amber-100 text-amber-900',CRITICAL:'bg-red-100 text-red-900'}
type Worker={id:string;display_name:string}
type LogEntry={id:string;title:string;body:string;recipient_id:string|null;priority:WorkshopPriority;created_at:string;terminal_seen_at:string|null}
const cols='id,title,body,recipient_id,priority,created_at,terminal_seen_at'
const pageSize=15
export default function CloudWorkshopLogPage(){
 const {hotel,loading,isPlatformAdmin}=useHotelScope()
 const {session}=useAuth()
 if(loading)return <main className="p-6">Comprobando permisos…</main>
 if(!hotel||!session?.user.id||!isPlatformAdmin)return <main className="p-6 space-y-3"><p>Selecciona un hotel con acceso de administración.</p><Link className={btn} to="/taller">Volver</Link></main>
 return <Log key={hotel.id+':'+session.user.id} hotelId={hotel.id} hotelName={hotel.name} userId={session.user.id}/>
}
function Log({hotelId,hotelName,userId}:{hotelId:string;hotelName:string;userId:string}){
 const [entries,setEntries]=useState<LogEntry[]>([])
 const [total,setTotal]=useState<number|null>(null)
 const [available,setAvailable]=useState(false),[loading,setLoading]=useState(true),[readingError,setReadingError]=useState(''),[lastSync,setLastSync]=useState('')
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('')
 const [title,setTitle]=useState(''),[body,setBody]=useState(''),[assignee,setAssignee]=useState('')
 const [priority,setPriority]=useState<WorkshopPriority>('NORMAL')
 const [workers,setWorkers]=useState<Worker[]>([]),[workerError,setWorkerError]=useState(false)
 const [search,setSearch]=useState(''),[applied,setApplied]=useState('')
 const [page,setPage]=useState(0),[refresh,setRefresh]=useState(0)
 const [oldNotes,setOldNotes]=useState<number|null>(0)
 const request=useRef(false),draftId=useRef<string|null>(null)
 useEffect(()=>{
  let active=true
  try{setOldNotes(parseWorkshopEntries(window.localStorage.getItem(localWorkshopKey(hotelId,userId))).filter(x=>x.kind==='LOG').length)}catch{setOldNotes(null)}
  void supabase.from('staff_operators').select('id,display_name').eq('hotel_id',hotelId).eq('active',true).order('display_name').then(r=>{if(active){setWorkers(r.error?[]:(r.data??[]) as Worker[]);setWorkerError(!!r.error)}})
  return()=>{active=false}
 },[hotelId,userId])
 useEffect(()=>{
  let active=true,running=false
  async function load(first=false){
   if(running)return
   running=true;if(first)setLoading(true)
   try{
    const permission=await supabase.rpc('has_hotel_permission',{target_hotel_id:hotelId,permission_code:'maintenance.view'})
    if(permission.error||permission.data!==true)throw Error('No tienes acceso a la bitácora de este hotel.')
    let q=supabase.from('workshop_log_entries').select(cols,{count:'exact'}).eq('hotel_id',hotelId)
    if(applied)q=q.ilike('title','%'+applied.replace(/[\\%_]/g,'')+'%')
    const r=await q.order('created_at',{ascending:false}).order('id').range(page*pageSize,page*pageSize+pageSize-1)
    if(!active)return
    if(r.error)throw Error('La bitácora compartida no está disponible. Comprueba la conexión o la activación del módulo.')
    const lastPage=Math.max(0,Math.ceil((r.count??0)/pageSize)-1)
    if(page>lastPage){setPage(lastPage);return}
    setEntries((r.data??[]) as LogEntry[]);setTotal(r.count);setAvailable(true);setReadingError('');setLastSync(new Date().toLocaleTimeString('es-ES'))
   }catch(e){if(active){setEntries([]);setTotal(null);setAvailable(false);setReadingError(e instanceof Error?e.message:'No se pudo consultar la pizarra.')}}
   finally{running=false;if(active)setLoading(false)}
  }
  setEntries([]);setTotal(null);setAvailable(false);void load(true)
  const timer=window.setInterval(()=>void load(),30000)
  return()=>{active=false;window.clearInterval(timer)}
 },[hotelId,applied,page,refresh])
 async function submit(e:FormEvent){
  e.preventDefault()
  if(!available||request.current||!title.trim()||title.length>160||body.length>4000)return
  if(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(title+' '+body)){setError('No incluyas direcciones de correo en la bitácora.');return}
  request.current=true;setSaving(true);setError('');setSaved('')
  const id=draftId.current??crypto.randomUUID();draftId.current=id
  try{
   const r=await supabase.from('workshop_log_entries').insert({id,hotel_id:hotelId,title:title.trim(),body:body.trim(),recipient_id:assignee||null,priority}).select('id').single()
   if(r.error){
    if(r.error.code==='23505'){
     const existing=await supabase.from('workshop_log_entries').select('id,title,body,recipient_id,priority').eq('hotel_id',hotelId).eq('id',id).maybeSingle()
     if(existing.error||!existing.data||existing.data.title!==title.trim()||existing.data.body!==body.trim()||existing.data.recipient_id!==(assignee||null)||existing.data.priority!==priority)throw Error('Existe un guardado anterior con esa referencia. Actualiza el listado antes de volver a guardar.')
    }else throw Error('No se pudo confirmar el guardado. Revisa la conexión y los permisos; el mensaje no se borrará del formulario.')
   }
   draftId.current=null;setTitle('');setBody('');setAssignee('');setPriority('NORMAL');setPage(0);setSearch('');setApplied('');setSaved('Mensaje enviado al taller.');setRefresh(n=>n+1)
  }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar el mensaje.')}
  finally{request.current=false;setSaving(false)}
 }
 const pages=Math.max(1,Math.ceil((total??0)/pageSize))
 return <main className="mx-auto max-w-[1300px] space-y-4 p-4 sm:p-6">
 <header className="flex flex-wrap items-center justify-between gap-2"><Link className={btn+' bg-white'} to="/taller"><ArrowLeft size={18}/>Volver al taller</Link><h1 className="flex items-center gap-2 text-2xl font-bold text-teal-900"><MessageSquare size={28}/>Mensajes del equipo</h1><button className={btn+' bg-white'} disabled={loading||saving} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={18}/>Actualizar</button></header>
 <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-950"><div className="flex items-center gap-2 font-semibold"><Cloud size={18}/>Mensajes compartidos · {hotelName}</div>Actualización automática cada 30 segundos. La pizarra y el diario son locales del TPV. Guarda solo mensajes y avisos propios de mantenimiento autorizados, sin tickets corporativos ni información de huéspedes. {lastSync&&'Última consulta: '+lastSync}</div>
 {oldNotes!==0&&<div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><ShieldAlert size={18} className="inline mr-2"/>{oldNotes===null?'No se pudo comprobar el registro local anterior.':oldNotes+' anotaciones anteriores conservadas en este navegador; no se han enviado a la nube.'} <Link className="font-semibold underline" to="/taller/bitacora-local">Consultar anotaciones anteriores</Link></div>}
 {readingError&&<p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">{readingError}</p>}
 <div className="grid gap-4 lg:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)]">
 <form onSubmit={submit} className="space-y-3 rounded-xl border bg-white p-4">
 <h2 className="flex items-center gap-2 text-lg font-bold"><Plus size={20}/>Nuevo mensaje</h2>
 <fieldset disabled={saving} className="space-y-3">
 <label className="block text-sm font-medium">Asunto<input className={field} required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 <label className="block text-sm font-medium">Mensaje<textarea className={field} rows={4} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)}/></label>
 <label className="block text-sm font-medium">Destinatario<select className={field} value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">General</option>{workers.map(w=><option key={w.id} value={w.id}>{w.display_name}</option>)}</select></label>
 {workerError&&<p className="text-sm text-amber-800">No se pudo consultar el equipo. Puedes guardar un mensaje general.</p>}
 <label className="block text-sm font-medium">Prioridad<select className={field} value={priority} onChange={e=>setPriority(e.target.value as WorkshopPriority)}>{Object.entries(priorities).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
 <button type="submit" className={btn+' w-full bg-teal-700 text-white'} disabled={!available||saving||!title.trim()}>{saving?'Guardando…':'Publicar mensaje'}</button>
 </fieldset>
 {saved&&<p role="status" className="text-sm text-teal-800">{saved}</p>}
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 </form>
 <section className="space-y-3 rounded-xl border bg-white p-4">
 <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Histórico de mensajes</h2><span className="text-sm text-slate-600">{total===null?'—':total} mensajes</span></div>
 <form onSubmit={e=>{e.preventDefault();setApplied(search.trim());setPage(0)}} className="flex items-center gap-2"><input aria-label="Buscar por asunto" placeholder="Buscar por asunto" className={field} value={search} onChange={e=>setSearch(e.target.value)}/><button className={btn} type="submit"><Search size={18}/>Buscar</button></form>
 {!entries.length&&<p className="rounded-lg bg-slate-50 p-4 text-slate-600">{loading?'Consultando…':available?'No hay mensajes en esta selección.':'Registro no disponible.'}</p>}
 <div className="max-h-[55vh] space-y-2 overflow-auto">{entries.map(x=><article key={x.id} className="rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><MessageSquare size={17}/><span>{x.title}</span></h3><span className={'rounded px-2 py-1 text-xs font-medium '+colors[x.priority]}>{priorities[x.priority]}</span></div>{x.body&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">{x.body}</p>}<div className="mt-2 flex flex-wrap gap-3 text-sm text-slate-600"><span className="inline-flex items-center gap-1"><UserRound size={15}/>{x.recipient_id?workers.find(w=>w.id===x.recipient_id)?.display_name??'Operario no disponible':'General'}</span><time dateTime={x.created_at}>{new Date(x.created_at).toLocaleString('es-ES')}</time><span>{x.terminal_seen_at?'Visto en TPV: '+new Date(x.terminal_seen_at).toLocaleString('es-ES'):'Pendiente de confirmación en TPV'}</span></div></article>)}</div>
 <div className="flex flex-wrap items-center gap-2"><button className={btn} disabled={loading||page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page+1} de {pages}</span><button className={btn} disabled={loading||page>=pages-1} onClick={()=>setPage(p=>p+1)}>Siguiente</button></div>
 </section>
 </div>
 </main>
}
