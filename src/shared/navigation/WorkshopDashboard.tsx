import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useHotelScope } from '../context/HotelScopeContext'
import { supabase } from '../../lib/supabase'
type Worker = { id: string; full_name: string }
type Order = { id: string; assigned_user_id: string | null; priority: string; scheduled_date: string | null }
export default function WorkshopDashboard() {
  const { hotel } = useHotelScope()
  const [snapshot, setSnapshot] = useState<{hotelId: string; workers: Worker[]; orders: Order[]; error: string} | null>(null)
  useEffect(() => {
    const hotelId = hotel?.id
    if (!hotelId) return
    let active = true
    let busy = false
    async function refresh() {
      if (busy) return
      busy = true
      try {
        const [assignments, orders] = await Promise.all([
          supabase.from('user_hotel_roles').select('user_id, role_id').eq('hotel_id', hotelId).eq('active', true),
          supabase.from('maintenance_work_orders_resolved').select('id, assigned_user_id, priority, scheduled_date').eq('hotel_id', hotelId).neq('work_type','PREVENTIVE').not('status','in','(COMPLETED,REJECTED)').limit(1000)
        ])
        if (assignments.error || orders.error) throw new Error('No se pudieron consultar las órdenes o los operarios.')
        const roleIds = [...new Set((assignments.data ?? []).map(r=>r.role_id))]
        const roles = roleIds.length ? await supabase.from('roles').select('id,code').in('id',roleIds).eq('active',true) : {data:[],error:null}
        if (roles.error) throw new Error('No se pudieron consultar los roles.')
        const eligible = new Set((roles.data ?? []).filter(r=>['TECHNICIAN','MAINTENANCE_CHIEF'].includes(r.code)).map(r=>r.id))
        const ids = [...new Set((assignments.data ?? []).filter(r=>eligible.has(r.role_id)).map(r=>r.user_id))]
        const profiles = ids.length ? await supabase.from('profiles').select('id,full_name').in('id',ids).eq('active',true).eq('account_status','ACTIVE').order('full_name') : {data:[],error:null}
        if (profiles.error) throw new Error('No se pudieron consultar los operarios.')
        if (active) setSnapshot({hotelId:hotelId!,workers:(profiles.data ?? []) as Worker[],orders:(orders.data ?? []) as Order[],error:''})
      } catch (e) {
        if (active) setSnapshot({hotelId:hotelId!,workers:[],orders:[],error:e instanceof Error?e.message:'Error de conexión'})
      } finally { busy = false }
    }
    void refresh()
    const timer = window.setInterval(()=>void refresh(),60000)
    return ()=>{active=false;window.clearInterval(timer)}
  },[hotel?.id])
  const data = snapshot?.hotelId === hotel?.id ? snapshot : null
  const today = new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'})
  const alert = (o:Order)=>['HIGH','CRITICAL'].includes(o.priority) || Boolean(o.scheduled_date && o.scheduled_date < today)
  return <section className="mt-6" aria-label="Equipo de mantenimiento">
    <h2 className="mb-3 text-xl font-bold">Equipo de mantenimiento</h2>
    {!data && <p role="status">Cargando trabajos…</p>}
    {data?.error && <p role="alert">{data.error}</p>}
    {data && !data.error && <>
      <div className="workshop-grid">
        <Link className="workshop-tile flex-col" to="/maintenance/tickets">Trabajos abiertos <strong>{data.orders.length}{data.orders.length===1000?'+':''}</strong></Link>
        <Link className="workshop-tile flex-col" to="/maintenance/tickets?summary=UNASSIGNED">Sin asignar <strong>{data.orders.filter(o=>!o.assigned_user_id).length}</strong></Link>
        {data.workers.map(w=>{
          const jobs=data.orders.filter(o=>o.assigned_user_id===w.id)
          const alerts=jobs.filter(alert).length
          return <Link key={w.id} className="workshop-tile flex-col" to={'/maintenance/tickets?worker='+encodeURIComponent(w.id)}>
            <span>{w.full_name || 'Operario'}</span><span className="text-sm">{jobs.length} trabajos abiertos</span>
            {alerts>0 && <span className="rounded bg-rose-100 px-2 py-1 text-sm text-rose-800">{alerts} prioritarios o vencidos</span>}
          </Link>
        })}
      </div>
      {data.workers.length===0 && <p>No hay operarios visibles con los permisos de esta cuenta.</p>}
    </>}
  </section>
}
