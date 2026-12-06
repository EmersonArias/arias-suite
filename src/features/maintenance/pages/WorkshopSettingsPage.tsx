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
 const hotelId=hotel?.id
 useEffect(()=>{
  let active=true
  setAllowed(false);setLoading(true);setMessage('')
  async function load(){
   if(!hotelId){if(active)setLoading(false);return}
   const permission=await supabase.rpc('has_hotel_permission',{target_hotel_id:hotelId,permission_code:'maintenance.configure'})
   if(!active)return
   if(permission.error||permission.data!==true){setLoading(false);return}
   const r=await supabase.from('workshop_settings').select('enabled_modules').eq('hotel_id',hotelId).maybeSingle()
   if(!active)return
   if(r.error){setMessage(r.error.message);setLoading(false);return}
   setEnabled(r.data?.enabled_modules??defaultWorkshopModules);setAllowed(true);setLoading(false)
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
 return <main className="mx-auto max-w-3xl p-4"><h1 className="text-2xl font-bold">Configuración del terminal de taller</h1><p className="my-2">{hotel?.name} · Solo afecta al modo taller.</p>{message&&<p role="status" className="my-3 rounded border bg-white p-3">{message}</p>}{loading?<p>Cargando permisos…</p>:!allowed?<p>No tienes permiso para configurar el terminal o la configuración no está disponible.</p>:<section className="space-y-3 rounded-xl border bg-white p-4"><p>Elige los módulos que aparecerán en la pantalla compartida. Los permisos de cuenta y de base de datos se aplican además de esta selección.</p>{workshopModules.map(m=><label key={m.id} className="flex items-center gap-3 rounded border p-3"><input type="checkbox" checked={enabled.includes(m.id)} onChange={e=>setEnabled(old=>e.target.checked?[...new Set([...old,m.id])]:old.filter(id=>id!==m.id))}/>{m.label}</label>)}<button className="workshop-action bg-teal-700 text-white" disabled={saving} onClick={()=>void save()}>Guardar configuración</button><p className="text-sm text-slate-600">Usa una cuenta dedicada con permisos mínimos en el equipo compartido. Esta configuración visual no concede ni revoca permisos de base de datos.</p></section>}<Link className="workshop-action mt-4" to="/">Volver a inicio</Link></main>
}
