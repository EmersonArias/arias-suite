import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useHotelScope } from '../context/HotelScopeContext'
import { priorities,priorityClasses,priorityLabels } from '../../features/maintenance/workshopRooms'
import { supabase } from '../../lib/supabase'
type Worker={id:string;display_name:string;linked_user_id:string|null}
type Order={id:string;assigned_user_id:string|null;priority:string;scheduled_date:string|null}
type Notice={id:string;assignee:string;priority:string;due_at:string|null;status:string}
const norm=(s:string)=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es')
export default function WorkshopDashboard({enabled}:{enabled:string[]}){
 const {hotel}=useHotelScope()
 const ordersEnabled=enabled.includes('tickets'),boardEnabled=enabled.includes('board')
 const [snapshot,setSnapshot]=useState<{hotelId:string;workers:Worker[];orders:Order[];notes:Notice[];error:string}|null>(null)
 useEffect(()=>{
  const id=hotel?.id
  if(!id)return
  let active=true,busy=false
  async function refresh(){
   if(busy)return
   busy=true
   try{
    const [workers,orders,notes]=await Promise.all([
     supabase.rpc('workshop_roster',{target_hotel_id:id}),
     ordersEnabled?supabase.from('maintenance_work_orders_resolved').select('id,assigned_user_id,priority,scheduled_date').eq('hotel_id',id).neq('work_type','PREVENTIVE').not('status','in','(COMPLETED,REJECTED)').limit(1000):Promise.resolve({data:[],error:null}),
     boardEnabled?supabase.from('workshop_notes').select('id,assignee,priority,due_at,status').eq('hotel_id',id).eq('private',false).neq('status','DONE').limit(1000):Promise.resolve({data:[],error:null})
    ])
    if(workers.error||orders.error||notes.error)throw new Error('No se pudieron consultar los trabajos o los avisos.')
    if(active)setSnapshot({hotelId:id!,workers:(workers.data??[]) as Worker[],orders:(orders.data??[]) as Order[],notes:(notes.data??[]) as Notice[],error:''})
   }catch(e){if(active)setSnapshot({hotelId:id!,workers:[],orders:[],notes:[],error:e instanceof Error?e.message:'Error de conexión'})}
   finally{busy=false}
  }
  void refresh()
  const timer=window.setInterval(()=>void refresh(),60000)
  return()=>{active=false;window.clearInterval(timer)}
 },[hotel?.id,ordersEnabled,boardEnabled])
 const data=snapshot?.hotelId===hotel?.id?snapshot:null
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'})
 const urgentOrder=(o:Order)=>['HIGH','CRITICAL'].includes(o.priority)||Boolean(o.scheduled_date&&o.scheduled_date<today)
 const urgentNote=(n:Notice)=>['HIGH','CRITICAL'].includes(n.priority)||Boolean(n.due_at&&new Date(n.due_at).getTime()<=Date.now()+7*86400000)
 return <section className="mt-6" aria-label="Equipo de mantenimiento">
  <h2 className="mb-3 text-xl font-bold">Equipo de mantenimiento</h2>
  {!data&&<p role="status">Cargando trabajos…</p>}
  {data?.error&&<p role="alert">{data.error}</p>}
  {data&&!data.error&&<>
   {ordersEnabled&&<div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{priorities.map(p=><Link key={p} to={'/maintenance/tickets?priority='+p} className={'rounded-xl border p-3 text-center '+priorityClasses[p]}><strong className="block text-2xl">{data.orders.filter(o=>o.priority===p).length}</strong>{priorityLabels[p]}</Link>)}</div>}
   <div className="workshop-grid">
    {ordersEnabled&&<><Link className="workshop-tile flex-col" to="/maintenance/tickets">Trabajos abiertos <strong>{data.orders.length}</strong></Link><Link className="workshop-tile flex-col" to="/maintenance/tickets?summary=UNASSIGNED">Sin asignar <strong>{data.orders.filter(o=>!o.assigned_user_id).length}</strong></Link></>}
    {boardEnabled&&<Link className="workshop-tile flex-col" to="/maintenance/pizarra">Pizarra general <strong>{data.notes.length}</strong></Link>}
    {data.workers.map(w=>{
     const jobs=w.linked_user_id?data.orders.filter(o=>o.assigned_user_id===w.linked_user_id):[]
     const notes=data.notes.filter(n=>norm(n.assignee)===norm(w.display_name))
     const alerts=jobs.filter(urgentOrder).length+notes.filter(urgentNote).length
     return <article key={w.id} className="workshop-tile flex-col gap-2">
      <span>{w.display_name}</span>
      {alerts>0&&<span className="rounded bg-rose-100 px-2 py-1 text-sm text-rose-800">{alerts} prioritarios o próximos</span>}
      {ordersEnabled&&w.linked_user_id&&<Link className="workshop-action text-sm" to={'/maintenance/tickets?worker='+encodeURIComponent(w.linked_user_id)}>{jobs.length} trabajos abiertos</Link>}
      {ordersEnabled&&!w.linked_user_id&&<small>Cuenta de operario sin vincular</small>}
      {boardEnabled&&<Link className="workshop-action text-sm" to={'/maintenance/pizarra?worker='+encodeURIComponent(w.display_name)}>{notes.length} avisos y notas</Link>}
     </article>
    })}
   </div>
   {data.workers.length===0&&<p>No hay operarios visibles con los permisos de esta cuenta.</p>}
   {(data.orders.length===1000||data.notes.length===1000)&&<p>Hay más registros de los que permite mostrar este resumen. Consulta el listado completo.</p>}
  </>}
 </section>
}
