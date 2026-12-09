
import {useEffect,useState} from 'react'
import {useNavigate} from 'react-router-dom'
import {CalendarDays,Clock,LogOut,RefreshCw} from 'lucide-react'
import {useHotelScope} from '../../../shared/context/HotelScopeContext'
import {supabase} from '../../../lib/supabase'
import {ariasAuth} from '../../../core/auth/authService'
import {useWorkshopUpdate} from '../../../shared/hooks/useWorkshopUpdate'
import WorkshopColorIcon from '../components/WorkshopColorIcon'
import {madridDay,workshopShift} from '../workshopDailySchedule'
type Worker={id:string;display_name:string;state:string|null;start_time:string|null;end_time:string|null}
type Entry={id:string;title:string;body:string;priority:string;created_at:string;assignee_id?:string|null;recipient_id?:string|null;due_date?:string|null;done?:boolean}
const button='inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-900 active:bg-teal-100'
const colors:Record<string,string>={NORMAL:'bg-slate-100 text-slate-700',HIGH:'bg-amber-100 text-amber-900',CRITICAL:'bg-red-100 text-red-900'}
const labels:Record<string,string>={NORMAL:'Normal',HIGH:'Alta',CRITICAL:'Crítica'}
export default function WorkshopTerminalPage(){
 const {hotel,loading}=useHotelScope(),navigate=useNavigate()
 if(loading)return <main className="p-6">Comprobando hotel…</main>
 if(!hotel)return <main className="p-6">No hay hotel autorizado.</main>
 return <Terminal key={hotel.id} hotelId={hotel.id} hotelName={hotel.name} onLogout={()=>void ariasAuth.signOut('local').then(()=>navigate('/login',{replace:true}))}/>
}
function Terminal({hotelId,hotelName,onLogout}:{hotelId:string;hotelName:string;onLogout:()=>void}){
 const [workers,setWorkers]=useState<Worker[]>([]),[entries,setEntries]=useState<Entry[]>([]),[count,setCount]=useState<number|null>(null)
 const [view,setView]=useState<'BOARD'|'LOG'>('BOARD'),[page,setPage]=useState(0),[refresh,setRefresh]=useState(0),[ready,setReady]=useState(false),[error,setError]=useState(''),[lastSync,setLastSync]=useState(''),[today,setToday]=useState(()=>madridDay()),[confirmLogout,setConfirmLogout]=useState(false)
 const update=useWorkshopUpdate(ready&&!confirmLogout)
 useEffect(()=>{const t=window.setInterval(()=>setToday(madridDay()),1000);return()=>window.clearInterval(t)},[])
 useEffect(()=>{
  let active=true,busy=false
  async function load(){
   if(busy)return;busy=true
   try{
    const access=await supabase.rpc('workshop_terminal_access',{target_hotel_id:hotelId})
    if(access.error||access.data!==true)throw Error('El acceso de este terminal no está autorizado.')
    const board=view==='BOARD'
    let q=supabase.from(board?'workshop_board_entries':'workshop_log_entries').select(board?'id,title,body,priority,created_at,assignee_id,due_date,done':'id,title,body,priority,created_at,recipient_id',{count:'exact'}).eq('hotel_id',hotelId)
    if(board)q=q.eq('done',false)
    const [team,result]=await Promise.all([supabase.rpc('workshop_terminal_today',{target_hotel_id:hotelId}),q.order('created_at',{ascending:false}).order('id').range(page*15,page*15+14)])
    if(team.error||result.error)throw Error('No se pudo consultar la información del taller.')
    if(!active)return
    if(page>Math.max(0,Math.ceil((result.count??0)/15)-1)){setPage(0);return}
    setWorkers((team.data??[]) as Worker[]);setEntries((result.data??[]) as unknown as Entry[]);setCount(result.count);setReady(true);setError('');setLastSync(new Date().toLocaleTimeString('es-ES',{timeZone:'Europe/Madrid'}))
   }catch(e){if(active){setWorkers([]);setEntries([]);setCount(null);setReady(false);setError(e instanceof Error?e.message:'No se pudo cargar Taller.')}}
   finally{busy=false}
  }
  setEntries([]);setCount(null);void load()
  const t=window.setInterval(()=>void load(),30000)
  return()=>{active=false;window.clearInterval(t)}
 },[hotelId,view,page,refresh,today])
 const avatarIndex=(name:string)=>{const index=['antonio','diego','emerson','miguel'].indexOf(name.toLowerCase().split(/\s+/)[0]);return index>=0?index:0}
 const pages=Math.max(1,Math.ceil((count??0)/15))
 return <main className="min-h-screen bg-slate-100 p-3 sm:p-5 space-y-4">
 <header className="flex flex-wrap justify-between items-center gap-2 rounded-xl border bg-white p-3"><div><h1 className="text-xl font-bold text-teal-900">Arias Suite · Taller</h1><p className="text-sm">{hotelName}</p></div><div className="flex flex-wrap gap-2"><button className={button} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={18}/>Actualizar datos</button><button className={button} onClick={()=>window.location.reload()}>Recargar aplicación</button><button className={button} onClick={()=>setConfirmLogout(true)}><LogOut size={18}/>Cerrar sesión</button></div></header>
 {confirmLogout&&<section className="rounded-xl border bg-white p-4 space-y-2"><strong>¿Cerrar sesión del TPV?</strong><p>Necesitarás el usuario y la contraseña para volver a entrar.</p><div className="flex gap-2"><button className={button} onClick={()=>setConfirmLogout(false)}>Cancelar</button><button className={button} onClick={onLogout}>Confirmar salida</button></div></section>}
 {update.nextVersion&&<div role="status" className="rounded border bg-teal-50 p-2">Nueva versión disponible. {update.updating?'Actualizando…':'Se aplicará automáticamente si la sesión sigue siendo válida.'}</div>}
 <div className="flex flex-wrap justify-between items-center"><h2 className="flex items-center gap-2 font-bold"><CalendarDays size={20}/>Equipo · {new Date(today+'T12:00:00Z').toLocaleDateString('es-ES',{timeZone:'Europe/Madrid',weekday:'long',day:'numeric',month:'long'})}</h2><p className="text-xs text-slate-600">{lastSync?'Última consulta '+lastSync:'Consultando…'}</p></div>
 {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{workers.map(w=>{const shift=workshopShift(w.state?{operator_id:w.id,state:w.state,start_time:w.start_time,end_time:w.end_time}:undefined);return <article className="rounded-xl border bg-white p-3 flex flex-col items-center gap-2 text-center" key={w.id}><WorkshopColorIcon name="worker" workerIndex={avatarIndex(w.display_name)}/><strong>{w.display_name}</strong><span className={'flex items-center gap-1 rounded px-2 py-1 text-sm '+shift.tone}><Clock size={16}/>{shift.label}</span></article>})}</div>
 <div className="grid grid-cols-2 gap-3">{(['BOARD','LOG'] as const).map(v=><button key={v} onClick={()=>{setView(v);setPage(0)}} aria-pressed={view===v} className={'flex flex-col items-center gap-2 rounded-xl border bg-white p-3 font-semibold '+(view===v?'ring-2 ring-teal-600':'')}><WorkshopColorIcon name={v==='BOARD'?'board':'log'}/>{v==='BOARD'?'Pizarra digital':'Bitácora del equipo'}</button>)}</div>
 <section className="rounded-xl border bg-white p-3 space-y-3"><div className="flex justify-between items-center"><h2 className="text-lg font-bold">{view==='BOARD'?'Tareas pendientes':'Mensajes'}</h2><span className="text-sm">{count??'—'}</span></div>
 {!entries.length&&<p className="text-slate-600">{ready?'No hay registros en esta vista.':'Consultando registros…'}</p>}
 <div className="max-h-[55vh] overflow-auto space-y-2">{entries.map(x=><article key={x.id} className="rounded-lg border p-3"><div className="flex flex-wrap justify-between gap-2"><strong>{x.title}</strong><span className={'rounded px-2 py-1 text-xs '+(colors[x.priority]??colors.NORMAL)}>{labels[x.priority]??x.priority}</span></div>{x.body&&<p className="my-2 whitespace-pre-wrap break-words">{x.body}</p>}<p className="text-sm text-slate-600">{workers.find(w=>w.id===(x.assignee_id??x.recipient_id))?.display_name??((x.assignee_id??x.recipient_id)?'Operario no disponible':'General')} · {new Date(x.created_at).toLocaleString('es-ES',{timeZone:'Europe/Madrid'})}{x.due_date?' · Prevista: '+x.due_date:''}</p></article>)}</div>
 <div className="flex items-center gap-3"><button className={button} disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><span>Página {page+1} de {pages}</span><button className={button} disabled={page+1>=pages} onClick={()=>setPage(p=>p+1)}>Siguiente</button></div>
 </section><p className="text-sm text-slate-600">Terminal de consulta. La publicación y el cambio de estado con PIN individual están pendientes de activación.</p>
 </main>
}
