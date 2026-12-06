import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { defaultWorkshopModules, workshopModules } from '../../../shared/navigation/workshopMode'
import { supabase } from '../../../lib/supabase'
export default function WorkshopSettingsPage(){
 const {hotel}=useHotelScope()
 const [enabled,setEnabled]=useState<string[]>([])
 const [allowed,setAllowed]=useState(false)
 const [loading,setLoading]=useState(true)
 const [saving,setSaving]=useState(false)
 const [message,setMessage]=useState('')
 const [operators,setOperators]=useState<{id:string;display_name:string}[]>([])
 const [operator,setOperator]=useState('')
 const [pin,setPin]=useState('')
 const [pinConfirm,setPinConfirm]=useState('')
 const hotelId=hotel?.id
 useEffect(()=>{
  let active=true
  setAllowed(false);setLoading(true);setMessage('');setOperators([]);setOperator('');setPin('');setPinConfirm('')
  async function load(){
   if(!hotelId){if(active)setLoading(false);return}
   const permission=await supabase.rpc('has_hotel_permission',{target_hotel_id:hotelId,permission_code:'maintenance.configure'})
   if(!active)return
   if(permission.error||permission.data!==true){setLoading(false);return}
   const r=await supabase.from('workshop_settings').select('enabled_modules').eq('hotel_id',hotelId).maybeSingle()
   if(!active)return
   if(r.error){setMessage(r.error.message);setLoading(false);return}
   setEnabled(r.data?.enabled_modules??defaultWorkshopModules);setAllowed(true);setLoading(false)
   const roster=await supabase.rpc('workshop_roster',{target_hotel_id:hotelId})
   if(active&&!roster.error)setOperators(roster.data??[])
  }
  void load()
  return()=>{active=false}
 },[hotelId])
 async function save(){
  if(!hotelId||saving||!allowed)return
  setSaving(true);setMessage('')
  try{
   const r=await supabase.from('workshop_settings').upsert({hotel_id:hotelId,enabled_modules:enabled,updated_at:new Date().toISOString()},{onConflict:'hotel_id'}).select('hotel_id').single()
   if(r.error)throw r.error
   setMessage('Configuración guardada. El terminal se actualizará en la siguiente consulta.')
  }catch(e){setMessage((e as {message?:string}).message??'No se pudo guardar.')}finally{setSaving(false)}
 }
 async function savePin(){
  if(!hotelId||saving||!allowed||!operator)return
  if(!/^\d{4}$/.test(pin)||pin!==pinConfirm){setMessage('Introduce cuatro cifras y confirma el mismo PIN.');return}
  setSaving(true);setMessage('')
  try{
   const r=await supabase.rpc('workshop_set_operator_pin',{target_hotel:hotelId,target_operator:operator,new_pin:pin})
   if(r.error||!r.data)throw Error(r.error?.message??'No se pudo guardar el PIN.')
   setMessage('PIN actualizado. Comunícalo únicamente al operario correspondiente.')
  }catch(e){setMessage(e instanceof Error?e.message:'No se pudo guardar.')}finally{setPin('');setPinConfirm('');setSaving(false)}
 }
 return <main className="mx-auto max-w-3xl p-4"><h1 className="text-2xl font-bold">Configuración del terminal de taller</h1><p className="my-2">{hotel?.name} · Solo afecta al modo taller.</p>{message&&<p role="status" className="my-3 rounded border bg-white p-3">{message}</p>}{loading?<p>Cargando permisos…</p>:!allowed?<p>No tienes permiso para configurar el terminal o la configuración no está disponible.</p>:<section className="space-y-3 rounded-xl border bg-white p-4"><p>Elige los módulos que aparecerán en la pantalla compartida. Los permisos de cuenta y de base de datos se aplican además de esta selección.</p>{workshopModules.map(m=><label key={m.id} className="flex items-center gap-3 rounded border p-3"><input type="checkbox" checked={enabled.includes(m.id)} onChange={e=>setEnabled(old=>e.target.checked?[...new Set([...old,m.id])]:old.filter(id=>id!==m.id))}/>{m.label}</label>)}<button className="workshop-action bg-teal-700 text-white" disabled={saving} onClick={()=>void save()}>Guardar configuración</button><p className="text-sm text-slate-600">Usa una cuenta dedicada con permisos mínimos en el equipo compartido. Esta configuración visual no concede ni revoca permisos de base de datos.</p><div className="space-y-2 border-t pt-4"><h2 className="text-lg font-bold">PIN individual de operarios</h2><p className="text-sm">Cuatro cifras para publicar mensajes desde TALLER. No concede una sesión personal ni acceso de administración.</p><label>Operario<select className="block w-full rounded border p-2" value={operator} onChange={e=>{setOperator(e.target.value);setPin('');setPinConfirm('')}}><option value="">Seleccionar</option>{operators.map(o=><option key={o.id} value={o.id}>{o.display_name}</option>)}</select></label><div className="grid gap-2 sm:grid-cols-2"><label>Nuevo PIN<input className="block w-full rounded border p-2" type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={pin} onChange={e=>setPin(e.target.value.replace(/[^0-9]/g,''))}/></label><label>Confirmar PIN<input className="block w-full rounded border p-2" type="password" inputMode="numeric" autoComplete="new-password" maxLength={4} value={pinConfirm} onChange={e=>setPinConfirm(e.target.value.replace(/[^0-9]/g,''))}/></label></div><button className="workshop-action" disabled={saving||!operator||pin.length!==4||pin!==pinConfirm} onClick={()=>void savePin()}>Establecer PIN</button></div></section>}<Link className="workshop-action mt-4" to="/">Volver a inicio</Link></main>
}
