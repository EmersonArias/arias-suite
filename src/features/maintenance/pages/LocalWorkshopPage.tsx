import { useEffect,useState,type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft,BookOpen,CalendarClock,CheckCircle2,ClipboardList,MessageSquare,Plus,RefreshCw,Search,ShieldAlert,UserRound } from 'lucide-react'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { useAuth } from '../../auth/context/AuthProvider'
import { supabase } from '../../../lib/supabase'
import { addWorkshopEntry,filterWorkshopEntries,localWorkshopKey,parseWorkshopEntries,toggleWorkshopEntry,type WorkshopEntry,type WorkshopKind,type WorkshopPriority } from '../localWorkshopEntries'
const button='inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 py-2 font-semibold disabled:opacity-50'
const field='w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900'
const priorities:Record<WorkshopPriority,string>={NORMAL:'Normal',HIGH:'Alta',CRITICAL:'Crítica'}
const priorityColors={NORMAL:'bg-slate-100 text-slate-700',HIGH:'bg-amber-100 text-amber-900',CRITICAL:'bg-red-100 text-red-900'}
type Worker={id:string;display_name:string}
export default function LocalWorkshopPage({kind}:{kind:WorkshopKind}){
 const {hotel,loading,isPlatformAdmin}=useHotelScope()
 const {session}=useAuth()
 if(loading)return <main className="p-6">Comprobando permisos…</main>
 if(!hotel||!session?.user.id||!isPlatformAdmin)return <main className="p-6 space-y-3"><p>Selecciona un hotel con acceso de administración.</p><Link className={button} to="/taller">Volver</Link></main>
 const key=localWorkshopKey(hotel.id,session.user.id)
 return <LocalEntries key={key+kind} storageKey={key} hotelId={hotel.id} hotelName={hotel.name} kind={kind}/>
}
function LocalEntries({storageKey,hotelId,hotelName,kind}:{storageKey:string;hotelId:string;hotelName:string;kind:WorkshopKind}){
 const board=kind==='BOARD'
 const [entries,setEntries]=useState<WorkshopEntry[]>([])
 const [error,setError]=useState(''),[available,setAvailable]=useState(false),[saved,setSaved]=useState('')
 const [title,setTitle]=useState(''),[body,setBody]=useState(''),[assignee,setAssignee]=useState(''),[due,setDue]=useState('')
 const [priority,setPriority]=useState<WorkshopPriority>('NORMAL')
 const [workers,setWorkers]=useState<Worker[]>([]),[workerError,setWorkerError]=useState(false)
 const [filter,setFilter]=useState<'OPEN'|'DONE'|'ALL'>(board?'OPEN':'ALL'),[search,setSearch]=useState('')
 const [page,setPage]=useState(0)
 function reload(){
  try{setEntries(parseWorkshopEntries(window.localStorage.getItem(storageKey)));setError('');setAvailable(true)}
  catch{setEntries([]);setError('No se puede leer el registro local. No se sobrescribirán los datos existentes.');setAvailable(false)}
 }
 useEffect(()=>{
  reload()
  const changed=(e:StorageEvent)=>{if(e.key===storageKey||e.key===null)reload()}
  window.addEventListener('storage',changed)
  let active=true
  void supabase.from('staff_operators').select('id,display_name').eq('hotel_id',hotelId).eq('active',true).order('display_name').then(r=>{if(active){setWorkers(r.error?[]:(r.data??[]) as Worker[]);setWorkerError(!!r.error)}})
  return()=>{active=false;window.removeEventListener('storage',changed)}
 },[storageKey,hotelId])
 function change(fn:(items:WorkshopEntry[])=>WorkshopEntry[]){
  if(!available)return false
  try{
   const next=fn(parseWorkshopEntries(window.localStorage.getItem(storageKey)))
   window.localStorage.setItem(storageKey,JSON.stringify(next));setEntries(next);setError('');setSaved('Guardado en este navegador.');return true
  }catch{setError('No se pudo guardar en este navegador. La anotación anterior se conserva.');return false}
 }
 function submit(e:FormEvent){
  e.preventDefault()
  if(!title.trim()||title.length>160||body.length>4000)return
  const now=new Date().toISOString()
  const target=workers.find(w=>w.id===assignee)?.display_name??''
  const item:WorkshopEntry={id:crypto.randomUUID(),kind,title:title.trim(),body:body.trim(),assignee:target,priority,due:board?due:'',createdAt:now,updatedAt:now,done:false}
  if(change(items=>addWorkshopEntry(items,item))){setTitle('');setBody('');setAssignee('');setDue('');setPriority('NORMAL');setPage(0);setFilter(board?'OPEN':'ALL');setSearch('')}
 }
 const visible=filterWorkshopEntries(entries,kind,filter,search)
 const pages=Math.max(1,Math.ceil(visible.length/15)),current=Math.min(page,pages-1)
 const Icon=board?ClipboardList:BookOpen
 return <main className="mx-auto max-w-[1300px] space-y-4 p-4 sm:p-6">
 <header className="flex flex-wrap items-center justify-between gap-2"><Link className={button+' bg-white'} to="/taller"><ArrowLeft size={18}/>Volver al taller</Link><h1 className="flex items-center gap-2 text-2xl font-bold text-teal-900"><Icon size={28}/>{board?'Pizarra digital':'Bitácora del equipo'}</h1><button className={button+' bg-white'} onClick={reload}><RefreshCw size={18}/>Actualizar</button></header>
 <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><div className="flex items-center gap-2 font-semibold"><ShieldAlert size={18}/>Recuperación histórica local · {hotelName}</div>Consulta histórica de las anotaciones anteriores. La nueva pizarra y el diario se gestionan solo en el TPV. Las anotaciones se conservan en este navegador para esta cuenta y hotel. No se envían a la nube ni a otros dispositivos. No incluyas información confidencial ni datos personales de huéspedes; no es un sistema de mensajes compartidos ni un control de PIN.</div>
 <div className="grid gap-4">
 <form onSubmit={submit} hidden className="hidden space-y-3 rounded-xl border bg-white p-4">
 <h2 className="flex items-center gap-2 text-lg font-bold"><Plus size={20}/>{board?'Nueva tarea o recordatorio':'Nueva anotación'}</h2>
 <label className="block text-sm font-medium">{board?'Tarea o aviso':'Asunto'}<input className={field} required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>
 <label className="block text-sm font-medium">{board?'Detalles':'Anotación'}<textarea className={field} rows={4} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)}/></label>
 <label className="block text-sm font-medium">{board?'Responsable previsto':'Destinatario previsto'}<select className={field} value={assignee} onChange={e=>setAssignee(e.target.value)}><option value="">General</option>{workers.map(w=><option key={w.id} value={w.id}>{w.display_name}</option>)}</select></label>
 {workerError&&<p className="text-sm text-amber-800">No se pudo consultar el equipo. Puedes guardar una anotación general.</p>}
 <label className="block text-sm font-medium">Prioridad<select className={field} value={priority} onChange={e=>setPriority(e.target.value as WorkshopPriority)}>{Object.entries(priorities).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
 {board&&<label className="block text-sm font-medium">Fecha prevista<input type="date" className={field} value={due} onChange={e=>setDue(e.target.value)}/></label>}
 <button type="submit" className={button+' w-full bg-teal-700 text-white'} disabled={!available||!title.trim()}>{board?'Guardar tarea':'Guardar anotación'}</button>
 {saved&&<p role="status" className="text-sm text-teal-800">{saved}</p>}
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 </form>
 <section className="space-y-3 rounded-xl border bg-white p-4">
 <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{board?'Tareas y recordatorios':'Histórico local'}</h2><span className="text-sm text-slate-600">{visible.length} anotaciones</span></div>
 {board&&<div className="flex flex-wrap gap-2">{([['OPEN','Pendientes'],['DONE','Terminadas'],['ALL','Todas']] as const).map(([v,l])=><button key={v} className={button+(filter===v?' bg-teal-700 text-white':' bg-white')} aria-pressed={filter===v} onClick={()=>{setFilter(v);setPage(0)}}>{l}</button>)}</div>}
 <label className="flex items-center gap-2"><Search size={18}/><input aria-label="Buscar anotaciones" placeholder="Buscar por texto o destinatario" className={field} value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></label>
 {!visible.length&&<p className="rounded-lg bg-slate-50 p-4 text-slate-600">{available?'No hay anotaciones en esta selección.':'Registro no disponible.'}</p>}
 <div className="max-h-[55vh] space-y-2 overflow-auto">{visible.slice(current*15,current*15+15).map(x=><article key={x.id} className="rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2"><h3 className="flex items-center gap-2 font-bold">{board?<ClipboardList size={17}/>:<MessageSquare size={17}/>}<span>{x.title}</span></h3><span className={'rounded px-2 py-1 text-xs font-medium '+priorityColors[x.priority]}>{priorities[x.priority]}</span></div>{x.body&&<p className="mt-2 whitespace-pre-wrap break-words text-sm">{x.body}</p>}<div className="mt-2 flex flex-wrap gap-3 text-sm text-slate-600"><span className="inline-flex items-center gap-1"><UserRound size={15}/>{x.assignee||'General'}</span>{x.due&&<span className="inline-flex items-center gap-1"><CalendarClock size={15}/>{x.due}</span>}<time dateTime={x.createdAt}>{new Date(x.createdAt).toLocaleString('es-ES')}</time></div>{board&&<button hidden className={button+' hidden mt-2 bg-white text-sm'} disabled onClick={()=>change(items=>toggleWorkshopEntry(items,x.id,new Date().toISOString()))}><CheckCircle2 size={17}/>{x.done?'Reabrir':'Marcar terminada'}</button>}</article>)}</div>
 <div className="flex flex-wrap items-center gap-2"><button className={button} disabled={current===0} onClick={()=>setPage(current-1)}>Anterior</button><span>Página {current+1} de {pages}</span><button className={button} disabled={current>=pages-1} onClick={()=>setPage(current+1)}>Siguiente</button></div>
 </section>
 </div>
 </main>
}
