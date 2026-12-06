import { useEffect,useMemo,useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { priorities,priorityClasses,priorityLabels,maxPriority,resolveRoom,roomNumber,type Priority,type Location } from '../workshopRooms'
type Incident={id:string;roomId:string|null;title:string;description:string;priority:Priority;status:string;assignee:string;source:'Orden'|'Pendiente';date:string|null}
type Order={id:string;title:string;description:string|null;priority:Priority;status:string;assigned_user_name:string|null;scheduled_date:string|null;reported_location_id:string|null;execution_location_id:string|null;reported_location_snapshot:string|null;execution_location_snapshot:string|null;location:string|null}
type Pending={id:string;pending:string;observation:string|null;priority:Priority;status:string;assigned_to:string|null;source_date:string|null;location:string|null}
const statuses:Record<string,string>={PENDING:'Pendiente',IN_MANAGEMENT:'En gestión',IN_PROGRESS:'En curso',COMPLETED:'Completada',REJECTED:'Rechazada'}
async function all<T>(make:(from:number,to:number)=>PromiseLike<{data:unknown[]|null;error:{message:string}|null}>){
 const result:T[]=[]
 for(let start=0;;start+=500){const r=await make(start,start+499);if(r.error)throw Error(r.error.message);const rows=(r.data??[]) as T[];result.push(...rows);if(rows.length<500)return result}
}
export default function WorkshopRoomsPage(){
 const {hotel}=useHotelScope()
 const [data,setData]=useState<{hotelId:string;locations:Location[];incidents:Incident[];error:string}|null>(null)
 const [selected,setSelected]=useState('')
 const [filter,setFilter]=useState('ALL')
 const [floor,setFloor]=useState('ALL')
 const [worker,setWorker]=useState('')
 const [status,setStatus]=useState('ALL')
 const [printMode,setPrintMode]=useState<'all'|'room'>('all')
 const [query,setQuery]=useState('')
 useEffect(()=>{
  let active=true,busy=false
  const id=hotel?.id
  setSelected('');setFloor('ALL');setData(null)
  if(!id)return
  async function load(){
   if(busy)return;busy=true
   try{
    const [loc,orders,pending]=await Promise.all([
     all<Location>((a,b)=>supabase.from('hotel_locations').select('id,parent_location_id,location_type,name,sort_order').eq('hotel_id',id!).eq('active',true).order('id').range(a,b)),
     all<Order>((a,b)=>supabase.from('maintenance_work_orders_resolved').select('id,title,description,priority,status,assigned_user_name,scheduled_date,reported_location_id,execution_location_id,reported_location_snapshot,execution_location_snapshot,location').eq('hotel_id',id!).neq('work_type','PREVENTIVE').not('status','in','(COMPLETED,REJECTED)').order('id').range(a,b)),
     all<Pending>((a,b)=>supabase.from('maintenance_pending_items').select('id,pending,observation,priority,status,assigned_to,source_date,location').eq('hotel_id',id!).eq('active',true).eq('status','PENDING').order('id').range(a,b))
    ])
    const lookup=new Map(loc.map(l=>[l.id,l]))
    const incidents:Incident[]=[
     ...orders.map(o=>({id:o.id,roomId:resolveRoom([o.reported_location_id,o.execution_location_id],[o.reported_location_snapshot,o.execution_location_snapshot,o.location],lookup),title:o.title,description:o.description??'',priority:o.priority,status:o.status,assignee:o.assigned_user_name??'',source:'Orden' as const,date:o.scheduled_date})),
     ...pending.map(p=>({id:p.id,roomId:resolveRoom([],[p.location],lookup),title:p.pending,description:p.observation??'',priority:p.priority,status:p.status,assignee:p.assigned_to??'',source:'Pendiente' as const,date:p.source_date}))
    ]
    if(active)setData({hotelId:id!,locations:loc,incidents,error:''})
   }catch(e){if(active)setData({hotelId:id!,locations:[],incidents:[],error:e instanceof Error?e.message:'No se pudieron consultar las incidencias'})}
   finally{busy=false}
  }
  void load();const timer=window.setInterval(()=>void load(),60000);return()=>{active=false;window.clearInterval(timer)}
 },[hotel?.id])
 const current=data?.hotelId===hotel?.id?data:null
 const rooms=useMemo(()=>current?.locations.filter(l=>l.location_type==='HABITACION').sort((a,b)=>a.sort_order-b.sort_order||a.name.localeCompare(b.name,'es',{numeric:true}))??[],[current])
 const floors=useMemo(()=>current?.locations.filter(l=>l.location_type==='PLANTA').sort((a,b)=>b.name.localeCompare(a.name,'es',{numeric:true}))??[],[current])
 const records=current?.incidents??[]
 const filtered=records.filter(i=>(filter==='ALL'||i.priority===filter)&&(status==='ALL'||i.status===status)&&(!worker||i.assignee===worker)&&(!query||[i.title,i.description,i.assignee].join(' ').toLowerCase().includes(query.toLowerCase())))
 const displayedRooms=rooms.filter(r=>floor==='ALL'||r.parent_location_id===floor)
 const roomItems=(id:string)=>records.filter(i=>i.roomId===id)
 const selectedRoom=rooms.find(r=>r.id===selected)
 const ordered=(items:Incident[])=>[...items].sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority)||a.title.localeCompare(b.title,'es'))
 function print(mode:'all'|'room'){setPrintMode(mode);window.setTimeout(()=>window.print(),100)}
 const reportRooms=printMode==='room'?displayedRooms.filter(r=>r.id===selected):displayedRooms
 const renderRows=(items:Incident[])=>ordered(items).map(i=><tr key={i.source+i.id}><td>{priorityLabels[i.priority]}</td><td>{i.title}{i.description&&<small className="block whitespace-pre-wrap">{i.description}</small>}</td><td>{statuses[i.status]??i.status}</td><td>{i.assignee||'Sin asignar'}</td><td>{i.date??'—'}</td><td>{i.source}</td></tr>)
 return <main className="workshop-room-page mx-auto max-w-[1500px] p-4">
  <section className="workshop-room-screen">
   <h1 className="text-2xl font-bold">Estado de habitaciones</h1><p>{hotel?.name} · Órdenes correctivas y pendientes abiertos</p>
   <p className="my-2 text-sm text-slate-600">Cada color representa la mayor prioridad abierta. Se muestran registros de dos orígenes, que pueden referirse a un mismo trabajo.</p>
   {!current?<p>Cargando estructura e incidencias…</p>:current.error?<p role="alert">{current.error}</p>:<>
    <div className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{priorities.map(p=><button key={p} aria-pressed={filter===p} onClick={()=>setFilter(filter===p?'ALL':p)} className={'rounded-xl border p-3 '+priorityClasses[p]}><strong className="block text-2xl">{records.filter(i=>i.priority===p&&i.roomId).length}</strong>{priorityLabels[p]}</button>)}</div>
    <p>{rooms.length} habitaciones · {rooms.filter(r=>roomItems(r.id).length>0).length} con registros abiertos · {records.filter(i=>!i.roomId).length} registros sin habitación identificada</p>
    <div className="my-3 flex flex-wrap gap-2"><select aria-label="Planta" className="rounded border bg-white p-2" value={floor} onChange={e=>{setFloor(e.target.value);setSelected('')}}><option value="ALL">Todas las plantas</option>{floors.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select><select aria-label="Prioridad" className="rounded border bg-white p-2" value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">Todas las prioridades</option>{priorities.map(p=><option key={p} value={p}>{priorityLabels[p]}</option>)}</select><select aria-label="Responsable" className="rounded border bg-white p-2" value={worker} onChange={e=>setWorker(e.target.value)}><option value="">Todos los responsables</option>{[...new Set(records.map(i=>i.assignee).filter(Boolean))].sort().map(w=><option key={w}>{w}</option>)}</select><select aria-label="Estado" className="rounded border bg-white p-2" value={status} onChange={e=>setStatus(e.target.value)}><option value="ALL">Todos los estados</option>{Object.entries(statuses).filter(([k])=>!['COMPLETED','REJECTED'].includes(k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><input placeholder="Buscar incidencia" className="rounded border bg-white p-2" value={query} onChange={e=>setQuery(e.target.value)}/><button className="workshop-action" onClick={()=>print('all')}>Imprimir / Guardar PDF</button></div>
    {([...floors,{id:'other',name:'Otras habitaciones'}]).map(f=>{
     const list=displayedRooms.filter(r=>f.id==='other'?!floors.some(p=>p.id===r.parent_location_id):r.parent_location_id===f.id)
     return list.length>0&&<section key={f.id} className="my-3"><h2 className="mb-2 font-bold">{f.name}</h2><div className="grid grid-cols-4 gap-1 sm:grid-cols-8 lg:grid-cols-12">{list.map(r=>{const items=roomItems(r.id),p=maxPriority(items),matches=filtered.some(i=>i.roomId===r.id);return <button key={r.id} onClick={()=>setSelected(r.id)} aria-label={r.name+': '+items.length+' registros abiertos'+(p?' · '+priorityLabels[p]:'')} aria-pressed={selected===r.id} className={'min-h-12 rounded-lg border p-2 '+(p?priorityClasses[p]:'bg-white border-slate-300')+((filter!=='ALL'||worker||status!=='ALL'||query)&&!matches?' opacity-40':'')+(selected===r.id?' ring-2 ring-teal-700':'')}><strong>{roomNumber(r.name)??r.name}</strong><span className="block text-xs">{items.length||'—'}</span></button>})}</div></section>
    })}
    {selectedRoom&&<section className="sticky bottom-0 rounded-xl border bg-white p-4 shadow-lg"><div className="flex flex-wrap justify-between gap-2"><h2 className="text-xl font-bold">{selectedRoom.name} · {roomItems(selectedRoom.id).length} registros</h2><button className="workshop-action" onClick={()=>print('room')}>Ficha / PDF</button><button className="workshop-action" onClick={()=>setSelected('')}>Cerrar</button></div><div className="max-h-[45vh] overflow-auto">{ordered(roomItems(selectedRoom.id)).map(i=><article key={i.source+i.id} className="my-2 rounded border p-2"><span className={'rounded border px-2 '+priorityClasses[i.priority]}>{priorityLabels[i.priority]}</span> <strong>{i.title}</strong><p>{i.description}</p><p>{statuses[i.status]??i.status} · {i.assignee||'Sin asignar'} · {i.date??'Sin fecha'}</p><Link className="underline" to={i.source==='Orden'?'/maintenance/tickets/'+i.id:'/maintenance/pending'}>Ver {i.source.toLowerCase()}</Link></article>)}{roomItems(selectedRoom.id).length===0&&<p>No hay registros abiertos asociados.</p>}</div></section>}
   </>}
  </section>
  <section className="workshop-room-print hidden"><h1>Informe de incidencias por habitación — {hotel?.name}</h1><p>{new Date().toLocaleString('es-ES')} · {printMode==='room'?'Ficha completa':'Listado filtrado'}</p>{reportRooms.map(r=>{const items=printMode==='room'?roomItems(r.id):filtered.filter(i=>i.roomId===r.id);return items.length>0&&<section key={r.id}><h2>{r.name} ({items.length})</h2><table><thead><tr>{['Prioridad','Incidencia','Estado','Responsable','Fecha','Origen'].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{renderRows(items)}</tbody></table></section>})}{printMode==='all'&&floor==='ALL'&&filtered.some(i=>!i.roomId)&&<section><h2>Sin habitación identificada</h2><table><tbody>{renderRows(filtered.filter(i=>!i.roomId))}</tbody></table></section>}</section>
 </main>
}
