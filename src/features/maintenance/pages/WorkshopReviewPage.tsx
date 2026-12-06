import { useEffect,useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw, Wrench, UserRound, ClipboardCheck, Lightbulb, Fan, BookOpen, CalendarDays, ClipboardList, Package, LayoutGrid, Truck, BedDouble, AlertTriangle, ArrowUpCircle, MinusCircle, ArrowDownCircle, Home, LogOut, MessageSquare, type LucideIcon } from 'lucide-react'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { supabase } from '../../../lib/supabase'
const priorities=['CRITICAL','HIGH','NORMAL','LOW'] as const
const labels={CRITICAL:'Crítica',HIGH:'Alta',NORMAL:'Media',LOW:'Baja'}
const colors={CRITICAL:'bg-red-100 border-red-500 text-red-900',HIGH:'bg-orange-100 border-orange-400 text-orange-900',NORMAL:'bg-blue-100 border-blue-400 text-blue-900',LOW:'bg-slate-100 border-slate-400 text-slate-800'}
const action='inline-flex min-h-12 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-800 hover:bg-slate-50'
const tile='flex min-h-[92px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white p-3 text-center font-semibold text-teal-900 hover:bg-teal-50'
const grid='grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'
const realModules:{name:string;url:string;icon:LucideIcon;color:string;detail?:string}[]=[
 {name:'Órdenes de trabajo',url:'/maintenance/tickets',icon:ClipboardCheck,color:'text-blue-700'},
 {name:'LED de armario',url:'/maintenance/proyectos/led-armario',icon:Lightbulb,color:'text-amber-600'},
 {name:'Preventivos fancoil',url:'/maintenance/preventivos/fancoils',icon:Fan,color:'text-cyan-700'},
 {name:'Registros técnicos',url:'/registros-tecnicos',icon:BookOpen,color:'text-indigo-700'},
 {name:'Planificador horario',url:'/planificador-horario',icon:CalendarDays,color:'text-violet-700'},
 {name:'Trabajos pendientes',url:'/maintenance/pending',icon:ClipboardList,color:'text-orange-700'},
 {name:'Materiales y peticiones',url:'/materials',icon:Package,color:'text-emerald-700'},
 {name:'Pizarra digital',url:'/taller/pizarra',icon:LayoutGrid,color:'text-teal-700',detail:'Anotaciones locales'},
 {name:'Bitácora del equipo',url:'/taller/bitacora',icon:MessageSquare,color:'text-sky-700',detail:'Histórico local'}
]
const pendingModules=[{name:'Estado de habitaciones',detail:'Mapa de incidencias e histórico pendientes de activación.',icon:BedDouble},{name:'Seguimiento de pedidos',detail:'Pendiente de activación.',icon:Truck}]
const priorityIcons={CRITICAL:AlertTriangle,HIGH:ArrowUpCircle,NORMAL:MinusCircle,LOW:ArrowDownCircle}
const avatarColors=['bg-teal-100 text-teal-800','bg-blue-100 text-blue-800','bg-violet-100 text-violet-800','bg-amber-100 text-amber-800']
function avatarColor(name:string){const first=name.toLowerCase().split(/\s+/)[0];const named=['antonio','diego','emerson','miguel'].indexOf(first);return avatarColors[named>=0?named:Array.from(name).reduce((n,c)=>n+c.charCodeAt(0),0)%avatarColors.length]}
type Worker={id:string;display_name:string;linked_user_id:string|null}
type Snapshot={hotelId:string;counts:Record<string,number|null>;workers:Worker[];workerCounts:Record<string,number|null>;rosterError:boolean;updated:string}
function orders(hotelId:string){
 return supabase.from('maintenance_work_orders_resolved').select('id',{count:'exact',head:true}).eq('hotel_id',hotelId).neq('work_type','PREVENTIVE').not('status','in','(COMPLETED,REJECTED)')
}
export default function WorkshopReviewPage(){
 const {isPlatformAdmin,loading,hotel}=useHotelScope()
 const [snapshot,setSnapshot]=useState<Snapshot|null>(null)
 const [refresh,setRefresh]=useState(0)
 const [refreshing,setRefreshing]=useState(false)
 const [pending,setPending]=useState<string|null>(null)
 useEffect(()=>{
  if(loading||!isPlatformAdmin||!hotel?.id)return
  const hotelId=hotel.id
  let active=true,busy=false
  async function load(){
   if(busy)return
   busy=true
   if(active)setRefreshing(true)
   try{
    const [roster,...counts]=await Promise.all([
     supabase.from('staff_operators').select('id,display_name,linked_user_id').eq('hotel_id',hotelId).eq('active',true).order('display_name'),
     ...priorities.map(p=>orders(hotelId).eq('priority',p))
    ])
    const workers=roster.error?[]:(roster.data??[]) as Worker[]
    const linked=[...new Set(workers.map(w=>w.linked_user_id).filter((v):v is string=>!!v))]
    const assigned=await Promise.all(linked.map(id=>orders(hotelId).eq('assigned_user_id',id)))
    if(active)setSnapshot({hotelId,counts:Object.fromEntries(priorities.map((p,i)=>[p,counts[i].error?null:counts[i].count])),workers,workerCounts:Object.fromEntries(linked.map((id,i)=>[id,assigned[i].error?null:assigned[i].count])),rosterError:!!roster.error,updated:new Date().toLocaleTimeString('es-ES',{timeZone:'Europe/Madrid'})})
   }catch{
    if(active)setSnapshot({hotelId,counts:{},workers:[],workerCounts:{},rosterError:true,updated:''})
   }finally{busy=false;if(active)setRefreshing(false)}
  }
  void load()
  const timer=window.setInterval(()=>void load(),60000)
  return()=>{active=false;window.clearInterval(timer)}
 },[hotel?.id,isPlatformAdmin,loading,refresh])
 const current=snapshot?.hotelId===hotel?.id?snapshot:null
 if(loading)return <main className="p-6">Comprobando permisos…</main>
 if(!isPlatformAdmin)return <main className="p-6"><p>Acceso al taller disponible actualmente para administración.</p><Link className={action} to="/">Volver a inicio</Link></main>
 return <div className="min-h-screen bg-slate-100 text-slate-900">
 <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b bg-white px-4 py-2"><button className={action} onClick={()=>{setPending(null);window.scrollTo(0,0)}}><Home size={18} className="mr-2"/>Inicio del taller</button><strong className="flex items-center gap-2"><Wrench size={20}/>Arias Suite · Taller</strong><div className="flex flex-wrap gap-2"><button type="button" className={action+" gap-2"} onClick={()=>window.location.reload()} title="Recargar la aplicación"><RefreshCw size={18} aria-hidden="true"/>Recargar aplicación</button><Link to="/" className={action+" gap-2"}><LogOut size={18}/>Salir del taller</Link></div></header>
 <main className="mx-auto max-w-[1300px] space-y-4 p-4 sm:p-6">
 <h1 className="flex items-center gap-2 text-2xl font-bold"><Wrench size={26} className="text-teal-700"/>Centro de mantenimiento</h1>
 <p className="text-slate-600">{hotel?.name??'Selecciona un hotel'} · Consulta de Arias Suite</p>
 <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-slate-600">{!hotel?'No hay hotel seleccionado.':!current?'Consultando datos…':current.updated?'Última consulta: '+current.updated:'No se pudo consultar la base de datos.'}</p><button className={action+" gap-2 disabled:opacity-60"} disabled={refreshing||!hotel} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={18} aria-hidden="true" className={refreshing?"animate-spin":""}/>{refreshing?"Actualizando…":"Actualizar datos"}</button></div>
 <h2 className="text-lg font-bold">Prioridades · órdenes abiertas de Arias Suite</h2>
 <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{priorities.map(p=>{const Icon=priorityIcons[p];return <Link key={p} className={'flex flex-col items-center gap-1 rounded-xl border p-3 text-center '+colors[p]} to={'/maintenance/tickets?priority='+p}><Icon size={28}/><strong className="block text-3xl">{current?.counts[p]??'—'}</strong>{labels[p]}</Link>})}</div>
 <p className="text-sm text-slate-600">Estas cifras corresponden a las órdenes existentes en Arias Suite. Un guion indica que el dato no está disponible.</p>
 <h2 className="text-lg font-bold">Equipo de mantenimiento</h2>
 {!current?<p>Consultando operarios…</p>:current.rosterError?<p role="alert">No se pudo consultar el equipo.</p>:current.workers.length===0?<p>No hay operarios activos visibles para este hotel.</p>:<div className={grid}>{current.workers.map(w=><article className={tile} key={w.id}><span aria-hidden="true" className={"flex h-14 w-14 items-center justify-center rounded-full "+avatarColor(w.display_name)}><UserRound size={32} strokeWidth={1.7}/></span><span>{w.display_name}</span>{w.linked_user_id?<Link className="underline" to={'/maintenance/tickets?worker='+encodeURIComponent(w.linked_user_id)}>{current.workerCounts[w.linked_user_id]??'—'} trabajos abiertos</Link>:<small>Asignación de órdenes pendiente de vinculación</small>}</article>)}</div>}
 <h2 className="text-lg font-bold">Módulos actuales</h2>
 <div className={grid}>{realModules.map(({name,url,icon:Icon,color,detail})=><Link className={tile} key={url} to={url}><Icon size={32} strokeWidth={1.7} className={color}/><span>{name}</span>{detail&&<small className="font-normal text-slate-600">{detail}</small>}</Link>)}</div>
 <h2 className="text-lg font-bold">Nuevos módulos</h2>
 <div className={grid}>{pendingModules.map(({name,detail,icon:Icon})=><button key={name} className={tile} aria-pressed={pending===name} onClick={()=>setPending(pending===name?null:name)}><Icon size={30} className="text-slate-500"/>{name}<small className="font-normal text-slate-600">Pendiente de activación</small>{pending===name&&<small className="font-normal text-slate-700">{detail}</small>}</button>)}</div>

 </main></div>
}
