import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../auth/context/AuthProvider'

type Person={id:string;full_name:string|null;login_identifier:string;active:boolean}
type DeviceSession={session_id:string;user_id:string;created_at:string;last_refresh:string|null;user_agent:string|null;revoked_at:string|null;current_session:boolean}
const date=(v:string|null)=>v?new Date(v).toLocaleString('es-ES'):'Sin dato'
export default function SessionControlPage(){
 const {session}=useAuth()
 const [people,setPeople]=useState<Person[]>([])
 const [allowed,setAllowed]=useState(false)
 const [selected,setSelected]=useState('')
 const [rows,setRows]=useState<DeviceSession[]>([])
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState('')
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const selectedRef=useRef('')
 selectedRef.current=selected
 useEffect(()=>{
  let active=true
  setAllowed(false);setPeople([]);setSelected('');setRows([]);setLoading(true);setError('')
  async function check(){
   if(!session?.user.id){if(active)setLoading(false);return}
   const permission=await supabase.rpc('is_platform_admin')
   if(!active)return
   if(permission.error||permission.data!==true){setLoading(false);return}
   const result=await supabase.from('profiles').select('id,full_name,login_identifier,active').order('full_name')
   if(!active)return
   if(result.error){setError(result.error.message);setLoading(false);return}
   const data=(result.data??[]) as Person[]
   setPeople(data);setSelected(data.find(u=>u.login_identifier?.toLowerCase()==='taller')?.id??data[0]?.id??'');setAllowed(true);setLoading(false)
  }
  void check()
  return()=>{active=false}
 },[session?.user.id])
 async function refresh(id:string){
  if(!id)return
  const result=await supabase.rpc('arias_admin_sessions',{target_user_id:id})
  if(selectedRef.current!==id)return
  if(result.error){setRows([]);setError(result.error.message);return}
  setRows((result.data??[]) as DeviceSession[]);setError('')
 }
 useEffect(()=>{
  setRows([]);setMessage('');setError('')
  if(!allowed||!selected)return
  void refresh(selected)
  const timer=window.setInterval(()=>void refresh(selected),60000)
  return()=>window.clearInterval(timer)
 },[allowed,selected])
 async function revoke(row:DeviceSession){
  if(busy||row.current_session||row.revoked_at)return
  if(!window.confirm('¿Revocar el acceso de esta sesión? El dispositivo deberá identificarse de nuevo.'))return
  const id=selected;setBusy(row.session_id);setError('');setMessage('')
  try{
   const r=await supabase.rpc('arias_admin_revoke_session',{target_session_id:row.session_id})
   if(r.error)throw r.error
   if(r.data!==true)throw new Error('La sesión ya no existe. Actualiza la lista.')
   if(selectedRef.current===id){await refresh(id);setMessage('Acceso revocado para la sesión seleccionada.')}
  }catch(e){if(selectedRef.current===id)setError((e as {message?:string}).message??'No se pudo revocar la sesión.')}finally{setBusy('')}
 }
 return <main className="mx-auto max-w-5xl p-4 text-slate-900">
  <header className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Control de sesiones</h1><p className="text-sm text-slate-600">Administración · Acceso exclusivo del administrador de plataforma</p></div><Link className="workshop-action" to="/users">Usuarios</Link></header>
  {loading?<p>Cargando permisos…</p>:!allowed?<p>Acceso no autorizado o no disponible.</p>:<>
   <label className="block rounded-xl border bg-white p-3">Cuenta<select className="mt-2 block w-full rounded border p-3" value={selected} onChange={e=>setSelected(e.target.value)}>{people.map(p=><option key={p.id} value={p.id}>{p.full_name??p.login_identifier} · {p.login_identifier}{p.active?'':' (bloqueada)'}</option>)}</select></label>
   <div className="my-3 flex flex-wrap gap-2"><button className="workshop-action" onClick={()=>void refresh(selected)}>Actualizar sesiones</button><Link className="workshop-action" to="/admin/accesos">Historial de accesos</Link></div>
   <p className="mb-3 text-sm text-slate-600">La última renovación del token no demuestra que un dispositivo esté conectado en este instante. La revocación afecta a la sesión elegida, no a todas las sesiones del usuario.</p>
   {message&&<p role="status" className="my-2 rounded bg-emerald-100 p-3">{message}</p>}
   {rows.length===0&&!error?<p>No hay sesiones registradas para esta cuenta.</p>:<div className="grid gap-3">{rows.map(row=><article key={row.session_id} className="rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><strong>{row.current_session?'Esta sesión':row.revoked_at?'Revocada':'Sesión registrada'}</strong><span>Inicio: {date(row.created_at)}</span></div><p className="break-all text-sm">{row.user_agent??'Dispositivo no identificado'}</p><p>Última renovación: {date(row.last_refresh)}</p>{row.revoked_at?<p>Revocada: {date(row.revoked_at)}</p>:<button className="workshop-action mt-2 text-red-700" disabled={!!busy||row.current_session} onClick={()=>void revoke(row)}>{busy===row.session_id?'Revocando…':'Cerrar sesión remotamente'}</button>}</article>)}</div>}
  </>}
  {error&&<p role="alert" className="my-3 rounded bg-rose-100 p-3 text-rose-900">{error}</p>}
 </main>
}
