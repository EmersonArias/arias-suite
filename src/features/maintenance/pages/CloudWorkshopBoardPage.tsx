import { useEffect,useRef,useState,type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft,CalendarClock,CheckCircle2,ClipboardList,Cloud,Plus,RefreshCw,Search,ShieldAlert,UserRound } from 'lucide-react'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { useAuth } from '../../auth/context/AuthProvider'
import { supabase } from '../../../lib/supabase'
import { localWorkshopKey,parseWorkshopEntries,type WorkshopPriority } from '../localWorkshopEntries'
const btn='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 font-semibold disabled:opacity-50'
const field='w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900'
const priorities:Record<WorkshopPriority,string>={NORMAL:'Normal',HIGH:'Alta',CRITICAL:'Crítica'}
const colors={NORMAL:'bg-slate-100 text-slate-700',HIGH:'bg-amber-100 text-amber-900',CRITICAL:'bg-red-100 text-red-900'}
type Worker={id:string;display_name:string}
type BoardEntry={id:string;title:string;body:string;assignee_id:string|null;priority:WorkshopPriority;due_date:string|null;done:boolean;created_at:string;updated_at:string;completed_at:string|null}
const cols='id,title,body,assignee_id,priority,due_date,done,created_at,updated_at,completed_at'
const pageSize=15
export default function CloudWorkshopBoardPage(){
 const {hotel,loading,isPlatformAdmin}=useHotelScope()
 const {session}=useAuth()
 if(loading)return <main className="p-6">Comprobando permisos…</main>
 if(!hotel||!session?.user.id||!isPlatformAdmin)return <main className="p-6 space-y-3"><p>Selecciona un hotel con acceso de administración.</p><Link className={btn} to="/taller">Volver</Link></main>
 return <Board key={hotel.id+':'+session.user.id} hotelId={hotel.id} hotelName={hotel.name} userId={session.user.id}/>
}
function Board({hotelId,hotelName,userId}:{hotelId:string;hotelName:string;userId:string}){
 const [entries,setEntries]=useState<BoardEntry[]>([])
 const [total,setTotal]=useState<number|null>(null)
 const [available,setAvailable]=useState(false),[loading,setLoading]=useState(true),[readingError,setReadingError]=useState(''),[lastSync,setLastSync]=useState('')
 const [saving,setSaving]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState('')
 const [title,setTitle]=useState(''),[body,setBody]=useState(''),[assignee,setAssignee]=useState(''),[due,setDue]=useState('')
 const [priority,setPriority]=useState<WorkshopPriority>('NORMAL')
 const [workers,setWorkers]=useState<Worker[]>([]),[workerError,setWorkerError]=useState(false)
 const [filter,setFilter]=useState<'OPEN'|'DONE'|'ALL'>('OPEN'),[search,setSearch]=useState(''),[applied,setApplied]=useState('')
 const [page,setPage]=useState(0),[refresh,setRefresh]=useState(0)
 const [oldNotes,setOldNotes]=useState<number|null>(0)
 const request=useRef(false),draftId=useRef<string|null>(null)
 useEffect(()=>{
  let active=true
  try{setOldNotes(parseWorkshopEntries(window.localStorage.getItem(localWorkshopKey(hotelId,userId))).filter(x=>x.kind==='BOARD').length)}catch{setOldNotes(null)}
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
    if(permission.error||permission.data!==true)throw Error('No tienes acceso a la pizarra de este hotel.')
    let q=supabase.from('workshop_board_entries').select(cols,{count:'exact'}).eq('hotel_id',hotelId)
    if(filter!=='ALL')q=q.eq('done',filter==='DONE')
    if(applied)q=q.ilike('title','%'+applied.replace(/[\\%_]/g,'')+'%')
    const r=await q.order('created_at',{ascending:false}).order('id').range(page*pageSize,page*pageSize+pageSize-1)
    if(!active)return
    if(r.error)throw Error('La pizarra compartida no está disponible. Comprueba la conexión o la activación del módulo.')
    const lastPage=Math.max(0,Math.ceil((r.count??0)/pageSize)-1)
    if(page>lastPage){setPage(lastPage);return}
    setEntries((r.data??[]) as BoardEntry[]);setTotal(r.count);setAvailable(true);setReadingError('');setLastSync(new Date().toLocaleTimeString('es-ES'))
   }catch(e){if(active){setEntries([]);setTotal(null);setAvailable(false);setReadingError(e instanceof Error?e.message:'No se pudo consultar la pizarra.')}}
   finally{running=false;if(active)setLoading(false)}
  }
  setEntries([]);setTotal(null);setAvailable(false);void load(true)
  const timer=window.setInterval(()=>void load(),30000)
  return()=>{active=false;window.clearInterval(timer)}
 },[hotelId,filter,applied,page,refresh])
 async function submit(e:FormEvent){
  e.preventDefault()
  if(!available||request.current||!title.trim()||title.length>160||body.length>4000)return
  if(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(title+' '+body)){setError('No incluyas direcciones de correo en la pizarra.');return}
  request.current=true;setSaving(true);setError('');setSaved('')
  const id=draftId.current??crypto.randomUUID();draftId.current=id
  try{
   const r=await supabase.from('workshop_board_entries').insert({id,hotel_id:hotelId,title:title.trim(),body:body.trim(),assignee_id:assignee||null,priority,due_date:due||null}).select('id').single()
   if(r.error){
    if(r.error.code==='23505'){
     const existing=await supabase.from('workshop_board_entries').select('id,title,body,assignee_id,priority,due_date').eq('hotel_id',hotelId).eq('id',id).maybeSingle()
     if(existing.error||!existing.data||existing.data.title!==title.trim()||existing.data.body!==body.trim()||existing.data.assignee_id!==(assignee||null)||existing.data.priority!==priority||existing.data.due_date!==(due||null))throw Error('Existe un guardado anterior con esa referencia. Actualiza el listado antes de volver a guardar.')
    }else throw Error('No se pudo confirmar el guardado. Revisa la conexión y los permisos; la tarea no se borrará del formulario.')
   }
   draftId.current=null;setTitle('');setBody('');setAssignee('');setDue('');setPriority('NORMAL');setFilter('OPEN');setPage(0);setSearch('');setApplied('');setSaved('Tarea guardada en la pizarra compartida.');setRefresh(n=>n+1)
  }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar la tarea.')}
  finally{request.current=false;setSaving(false)}
 }
 async function toggle(item:BoardEntry){
  if(!available||request.current)return
  request.current=true;setSaving(true);setError('');setSaved('')
  try{
   const r=await supabase.from('workshop_board_entries').update({done:!item.done}).eq('hotel_id',hotelId).eq('id',item.id).eq('updated_at',item.updated_at).select('id').maybeSingle()
   if(r.error||!r.data)throw Error('No se pudo cambiar el estado. Es posible que otra persona haya actualizado la tarea. Vuelve a consultar la lista.')
   setSaved(item.done?'Tarea reabierta.':'Tarea terminada.');setRefresh(n=>n+1)
  }catch(e){setError(e instanceof Error?e.message:'No se pudo cambiar el estado.');setRefresh(n=>n+1)}
  finally{request.current=false;setSaving(false)}
 }
 const pages=Math.max(1,Math.ceil((total??0)/pageSize))
 return <main className="mx-auto max-w-[1300px] space-y-4 p-4 sm:p-6">
 <header className="flex flex-wrap items-center justify-between gap-2"><Link className={btn+' bg-white'} to="/taller"><ArrowLeft size={18}/>Volver al taller</Link><h1 className="flex items-center gap-2 text-2xl font-bold text-teal-900"><ClipboardList size={28}/>Pizarra digital</h1><button className={btn+' bg-white'} disabled={loading||saving} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={18}/>Actualizar</button></header>
 <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-950"><div className="flex items-center gap-2 font-semibold"><Cloud size={18}/>Pizarra compartida · {hotelName}</div>Actualización automática cada 30 segundos. Guarda solo tareas y avisos propios de mantenimiento autorizados, sin tickets corporativos ni información de huéspedes. {lastSync&&'Última consulta: '+lastSync}</div>
 {oldNotes!==0&&<div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><ShieldAlert size={18} className="inline mr-2"/>{oldNotes===null?'No se pudo comprobar el registro local anterior.':oldNotes+' anotaciones anteriores conservadas en este navegador; no se han enviado a la nube.'} <Link className="font-semibold underline" to="/taller/pizarra-local">Consultar anotaciones anteriores</Link></div>}
 {readingError&&<p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-red-900">{readingError}</p>}
 <div className="grid gap-4 lg:grid-cols-[minmax(260px,1fr)_minmax(0,2fr)]">
 <form onSubmit={submit} className="space-y-3 rounded-xl border bg-white p-4">
 <h2 className="flex items-center gap-2 text-lg font-bold"><Plus size={20}/>Nueva tarea o recordatorio</h2>
 <fieldset disabled={saving} className="space-y-3">
 <label className="block text-sm font-medium">Tarea o aviso<input className={field} required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 <label className="block text-sm font-medium">Detalles<textarea className={field} rows={4} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)}/></label>
 <label className="block text-sm font-medium">Responsable previsto<select className={field} value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">General</option>{workers.map(w=><option key={w.id} value={w.id}>{w.display_name}</option>)}</select></label>
 {workerError&&<p className="text-sm text-amber-800">No se pudo consultar el equipo. Puedes guardar una tarea general.</p>}
 <label className="block text-sm font-medium">Prioridad<select className={field} value={priority} onChange={e=>setPriority(e.target.value as WorkshopPriority)}>{Object.entries(priorities).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
 <label className="block text-sm font-medium">Fecha prevista<input type="date" className={field} value={due} onChange={e=>setDue(e.target.value)}/></label>
 <button type="submit" className={btn+' w-full bg-teal-700 text-white'} disabled={!available||saving||!title.trim()}>{saving?'Guardando…':'Guardar tarea'}</button>
 </fieldset>
 {saved&&<p role="status" className="text-sm text-teal-800">{saved}</p>}
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 </form>
 <section className="space-y-3 rounded-xl border bg-white p-4">
 <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Tareas y recordatorios</h2><span className="text-sm text-slate-600">{total===null?'—':total} tareas</span></div>
 <div className="flex flex-wrap gap-2">{([['OPEN','Pendientes'],['DONE','Terminadas'],['ALL','Todas']] as const).map(([v,l])=><button key={v} className={btn+(filter===v?' bg-teal-700 text-white':' bg-white')} aria-pressed={filter===v} onClick={()=>{setFilter(v);setPage(0)}}>{l}</button>)}</div>
 <form onSubmit={e=>{e.preventDefault();setApplied(search.trim());setPage(0)}} className="flex items-center gap-2"><input aria-label="Buscar por asunto" placeholder="Buscar por asunto" className={field} value={search} onChange={e=>setSearch(e.target.value)}/><button className={btn} type="submit"><Search size={18}/>Buscar</button></form>
 {!entries.length&&<p className="rounded-lg bg-slate-50 p-4 text-slate-600">{loading?'Consultando…':available?'No hay tareas en esta selección.':'Registro no disponible.'}</p>}
 <div className="max-h-[55vh] space-y-2 overflow-auto">{entries.map(x=><article key={x.id} className="rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><ClipboardList size={17}/><span>{x.title}</span></h3><span className={'rounded px-2 py-1 text-xs font-medium '+colors[x.priority]}>{priorities[x.priority]}</span></div>{x.body&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">{x.body}</p>}<div className="mt-2 flex flex-wrap gap-3 text-sm text-slate-600"><span className="inline-flex items-center gap-1"><UserRound size={15}/>{x.assignee_id?workers.find(w=>w.id===x.assignee_id)?.display_name??'Operario no disponible':'General'}</span>{x.due_date&&<span className="inline-flex items-center gap-1"><CalendarClock size={15}/>{x.due_date}</span>}<time dateTime={x.created_at}>{new Date(x.created_at).toLocaleString('es-ES')}</time>{x.completed_at&&<span>Terminada: {new Date(x.completed_at).toLocaleString('es-ES')}</span>}</div><button className={btn+' mt-2 bg-white text-sm'} disabled={!available||saving} onClick={()=>void toggle(x)}><CheckCircle2 size={17}/>{x.done?'Reabrir':'Marcar terminada'}</button></article>)}</div>
 <div className="flex flex-wrap items-center gap-2"><button className={btn} disabled={loading||page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page+1} de {pages}</span><button className={btn} disabled={loading||page>=pages-1} onClick={()=>setPage(p=>p+1)}>Siguiente</button></div>
 </section>
 </div>
 </main>
}
