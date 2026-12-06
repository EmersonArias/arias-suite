import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { supabase } from '../../../lib/supabase'
const labels={REQUESTED:'Solicitud registrada',ORDERED:'Pedido al proveedor',IN_TRANSIT:'En transporte',PARTIAL:'Entrega parcial',RECEIVED:'Recibido'} as const
type State=keyof typeof labels
type Request={id:string;request_number:string;cause:string;delivery_date:string|null;created_at:string}
type Tracking={request_id:string;state:State;expected_date:string|null;notes:string}
type Line={id:string;request_id:string;description:string;quantity:number;unit_of_measure:string;provider_name:string|null}
export default function WorkshopDeliveriesPage(){
 const {hotel}=useHotelScope()
 const [requests,setRequests]=useState<Request[]>([])
 const [tracking,setTracking]=useState<Tracking[]>([])
 const [lines,setLines]=useState<Line[]>([])
 const [edit,setEdit]=useState<Tracking|null>(null)
 const [filter,setFilter]=useState('OPEN')
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(true)
 const [saving,setSaving]=useState(false)
 const scope=useRef('')
 const hotelId=hotel?.id??''
 scope.current=hotelId
 async function load(){
  const id=hotelId
  if(!id){setLoading(false);return}
  const req=await supabase.from('maintenance_material_requests').select('id,request_number,cause,delivery_date,created_at').eq('hotel_id',id).eq('status','CONFIRMED').order('created_at',{ascending:false}).limit(1000)
  if(scope.current!==id)return
  if(req.error){setError(req.error.message);setLoading(false);return}
  const ids=(req.data??[]).map(r=>r.id)
  const batches=Array.from({length:Math.ceil(ids.length/100)},(_,i)=>ids.slice(i*100,i*100+100))
  const results=await Promise.all(batches.map(async group=>Promise.all([supabase.from('workshop_delivery_tracking').select('request_id,state,expected_date,notes').in('request_id',group),supabase.from('maintenance_material_request_lines').select('id,request_id,description,quantity,unit_of_measure,provider_name').in('request_id',group).limit(1000)])))
  if(scope.current!==id)return
  if(results.some(pair=>pair.some(r=>r.error))){setError('No se pudo consultar el seguimiento o las líneas de pedido.');setLoading(false);return}
  setRequests((req.data??[]) as Request[]);setTracking(results.flatMap(p=>p[0].data??[]) as Tracking[]);setLines(results.flatMap(p=>p[1].data??[]) as Line[]);setLoading(false)
 }
 useEffect(()=>{setRequests([]);setTracking([]);setLines([]);setEdit(null);setError('');setLoading(true);void load();const timer=window.setInterval(()=>void load(),60000);return()=>window.clearInterval(timer)},[hotelId])
 async function save(){
  if(!edit||saving)return
  setSaving(true);setError('')
  try{const r=await supabase.from('workshop_delivery_tracking').upsert({...edit,expected_date:edit.expected_date||null},{onConflict:'request_id'}).select('request_id').single();if(r.error)throw r.error;setEdit(null);await load()}catch(e){setError((e as {message?:string}).message??'No se pudo guardar')}finally{setSaving(false)}
 }
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'})
 const rows=requests.map(r=>({r,t:tracking.find(t=>t.request_id===r.id)??{request_id:r.id,state:'REQUESTED' as State,expected_date:r.delivery_date,notes:''}}))
 const overdue=(t:Tracking)=>t.state!=='RECEIVED'&&!!t.expected_date&&t.expected_date<today
 const shown=rows.filter(({t})=>filter==='ALL'||(filter==='OPEN'&&t.state!=='RECEIVED')||(filter==='LATE'&&overdue(t))||t.state===filter)
 return <main className="mx-auto max-w-[1500px] p-4">
  <header className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Seguimiento de pedidos</h1><p>{hotel?.name} · Solicitudes confirmadas y entregas</p></div><Link className="workshop-action" to="/materials">Gestionar materiales y peticiones</Link></header>
  <p className="mb-3 text-sm text-slate-600">El estado de entrega se registra aquí de forma independiente. Recibir un pedido no modifica automáticamente el inventario; registra las entradas físicas desde Materiales.</p>
  {error&&<p role="alert" className="rounded bg-rose-100 p-3">{error}</p>}
  {edit&&<form className="mb-4 grid gap-3 rounded-xl border bg-white p-4" onSubmit={e=>{e.preventDefault();void save()}}><h2 className="font-bold">Actualizar seguimiento</h2><label>Estado<select className="block w-full rounded border p-3" value={edit.state} onChange={e=>setEdit({...edit,state:e.target.value as State})}>{Object.entries(labels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Entrega prevista<input className="block w-full rounded border p-3" type="date" value={edit.expected_date??''} onChange={e=>setEdit({...edit,expected_date:e.target.value})}/></label><label>Observaciones<textarea className="block w-full rounded border p-3" maxLength={2000} value={edit.notes} onChange={e=>setEdit({...edit,notes:e.target.value})}/></label><div className="flex gap-2"><button disabled={saving} className="workshop-action bg-teal-700 text-white">Guardar</button><button type="button" className="workshop-action" onClick={()=>setEdit(null)}>Cancelar</button></div></form>}
  <div className="mb-4 flex flex-wrap gap-2">{[['OPEN','Pendientes'],['LATE','Retrasados'],['RECEIVED','Recibidos'],['ALL','Todos']].map(([v,l])=><button key={v} aria-pressed={filter===v} onClick={()=>setFilter(v)} className="workshop-action">{l} ({v==='ALL'?rows.length:v==='OPEN'?rows.filter(x=>x.t.state!=='RECEIVED').length:v==='LATE'?rows.filter(x=>overdue(x.t)).length:rows.filter(x=>x.t.state==='RECEIVED').length})</button>)}</div>
  {loading?<p>Cargando pedidos…</p>:shown.length===0?<p>No hay solicitudes en esta vista.</p>:<div className="grid gap-3 lg:grid-cols-2">{shown.map(({r,t})=><article key={r.id} className="rounded-xl border bg-white p-4"><div className="flex justify-between gap-2"><h2 className="text-lg font-bold">{r.request_number}</h2><span className={overdue(t)?'font-bold text-rose-700':'text-teal-800'}>{overdue(t)?'Retrasado · ':''}{labels[t.state]}</span></div><p>{r.cause}</p><p>Entrega prevista: {t.expected_date??'Sin fecha'}</p><ul className="my-2 space-y-1">{lines.filter(l=>l.request_id===r.id).map(l=><li key={l.id}>{l.quantity} {l.unit_of_measure} · {l.description}{l.provider_name?' · '+l.provider_name:''}</li>)}</ul><p className="whitespace-pre-wrap">{t.notes}</p><button className="workshop-action mt-2" onClick={()=>setEdit(t)}>Actualizar estado</button></article>)}</div>}
 </main>
}
