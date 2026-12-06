import { useEffect,useState,type FormEvent } from 'react'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { supabase } from '../../../lib/supabase'
import { priorities,priorityClasses,priorityLabels,type Priority } from '../workshopRooms'
type Worker={id:string;display_name:string}
type Message={id:string;author_name:string;recipient_name:string|null;body:string;priority:Priority;room:string;created_at:string;pinned:boolean}
export default function WorkshopMessages({bannerOnly=false}:{bannerOnly?:boolean}){
 const {hotel}=useHotelScope()
 const [data,setData]=useState<{hotelId:string;messages:Message[];workers:Worker[];terminal:boolean;create:boolean;configure:boolean;error:string}|null>(null)
 const [body,setBody]=useState('')
 const [recipient,setRecipient]=useState('')
 const [author,setAuthor]=useState('')
 const [pin,setPin]=useState('')
 const [priority,setPriority]=useState<Priority>('NORMAL')
 const [room,setRoom]=useState('')
 const [pinned,setPinned]=useState(false)
 const [history,setHistory]=useState(false)
 const [offset,setOffset]=useState(0)
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const [version,setVersion]=useState(0)
 const hotelId=hotel?.id
 useEffect(()=>{setBody('');setRecipient('');setAuthor('');setPin('');setRoom('');setPinned(false);setError('');setOffset(0)},[hotelId])
 useEffect(()=>{
  if(!hotelId)return
  let active=true,busy=false
  async function load(){
   if(busy)return;busy=true
   try{
    let q=supabase.from('workshop_messages').select('id,author_name,recipient_name,body,priority,room,created_at,pinned').eq('hotel_id',hotelId!)
    if(bannerOnly)q=q.eq('pinned',true).eq('priority','CRITICAL')
    const messages=await q.order('pinned',{ascending:false}).order('created_at',{ascending:false}).range(bannerOnly?0:offset,bannerOnly?4:offset+(history?49:9))
    if(messages.error)throw Error(messages.error.message)
    const [workers,terminal,create,configure]=bannerOnly?[{data:[],error:null},{data:false,error:null},{data:false,error:null},{data:false,error:null}]:await Promise.all([
     supabase.rpc('workshop_roster',{target_hotel_id:hotelId}),supabase.rpc('workshop_is_terminal',{target_hotel:hotelId}),
     supabase.rpc('has_hotel_permission',{target_hotel_id:hotelId,permission_code:'maintenance.create'}),
     supabase.rpc('has_hotel_permission',{target_hotel_id:hotelId,permission_code:'maintenance.configure'})
    ])
    if([workers,terminal,create,configure].some(r=>r.error))throw Error('No se pudieron comprobar los permisos de la bitácora.')
    if(active)setData({hotelId:hotelId!,messages:(messages.data??[]) as Message[],workers:(workers.data??[]) as Worker[],terminal:terminal.data===true,create:create.data===true,configure:configure.data===true,error:''})
   }catch(e){if(active)setData({hotelId:hotelId!,messages:[],workers:[],terminal:false,create:false,configure:false,error:e instanceof Error?e.message:'Error de conexión'})}
   finally{busy=false}
  }
  void load();const timer=window.setInterval(()=>void load(),20000);return()=>{active=false;window.clearInterval(timer)}
 },[hotelId,bannerOnly,history,offset,version])
 const current=data?.hotelId===hotelId?data:null
 async function send(e:FormEvent){
  e.preventDefault();if(!current||!hotelId||saving||(!current.terminal&&!current.create)||!body.trim())return
  if(current.terminal&&(!author||!/^\d{4}$/.test(pin))){setError('Selecciona tu nombre y escribe tu PIN de cuatro cifras.');return}
  setSaving(true);setError('')
  try{
   const r=await supabase.rpc('workshop_post_message',{target_hotel:hotelId,message_body:body,message_priority:priority,message_room:room,recipient_operator:recipient||null,author_operator:current.terminal?author:null,operator_pin:current.terminal?pin:null,message_pinned:!current.terminal&&current.configure&&pinned})
   if(r.error)throw Error(r.error.message)
   if(r.data!=='OK')throw Error(r.data==='LOCKED'?'PIN bloqueado durante 15 minutos. Utiliza tu cuenta personal.':r.data==='BAD_PIN'?'PIN incorrecto.':'No se pudo validar el mensaje.')
   setBody('');setRoom('');setRecipient('');setAuthor('');setPinned(false);setOffset(0);setVersion(v=>v+1)
  }catch(e){setError(e instanceof Error?e.message:'No se pudo publicar.')}
  finally{setPin('');setSaving(false)}
 }
 async function toggle(m:Message){
  if(!current?.configure||!hotelId||saving)return
  setSaving(true);setError('')
  try{const r=await supabase.rpc('workshop_set_message_pin',{target_hotel:hotelId,message_id:m.id,pin_state:!m.pinned});if(r.error||!r.data)throw Error(r.error?.message??'No se pudo modificar el aviso.');setVersion(v=>v+1)}catch(e){setError(e instanceof Error?e.message:'Error')}finally{setSaving(false)}
 }
 if(bannerOnly)return current&&!current.error&&current.messages.length>0?<aside className="bg-red-800 px-4 py-2 text-white" role="status">{current.messages.map(m=><p key={m.id}><strong>AVISO CRÍTICO · {m.author_name}</strong> {m.body}</p>)}</aside>:null
 return <section className="mt-6 rounded-xl border bg-white p-4" aria-label="Bitácora del equipo">
  <h2 className="text-xl font-bold">Bitácora del taller</h2><p className="text-sm text-slate-600">Mensajes visibles para el equipo del hotel. Se actualizan cada 20 segundos.</p>
  {!current?<p>Cargando mensajes…</p>:current.error?<p role="alert">{current.error}</p>:<>
   <div className="my-3 flex flex-wrap gap-2"><button className="workshop-action" onClick={()=>{setHistory(v=>!v);setOffset(0)}}>{history?'Volver a recientes':'Consultar historial'}</button>{history&&<><button className="workshop-action" disabled={offset===0} onClick={()=>setOffset(v=>Math.max(0,v-50))}>Anterior</button><button className="workshop-action" disabled={current.messages.length<50} onClick={()=>setOffset(v=>v+50)}>Siguiente</button></>}</div>
   <div className="max-h-[55vh] space-y-2 overflow-auto">{current.messages.map(m=><article key={m.id} className={'rounded-lg border p-3 '+priorityClasses[m.priority]}><div className="flex flex-wrap justify-between gap-1"><strong>{m.author_name} → {m.recipient_name??'Equipo'}</strong><small>{new Date(m.created_at).toLocaleString('es-ES',{timeZone:'Europe/Madrid'})}</small></div><p className="whitespace-pre-wrap break-words">{m.body}</p><small>{priorityLabels[m.priority]}{m.room?' · Hab. '+m.room:''}{m.pinned?' · Fijado':''}</small>{current.configure&&<button disabled={saving} className="ml-3 underline" onClick={()=>void toggle(m)}>{m.pinned?'Desfijar':'Fijar'}</button>}</article>)}{current.messages.length===0&&<p>No hay mensajes.</p>}</div>
   {(current.terminal||current.create)&&<form onSubmit={send} className="mt-4 grid gap-2"><textarea aria-label="Mensaje" required maxLength={2000} className="rounded border p-3" placeholder="Dejar un mensaje al equipo…" value={body} onChange={e=>setBody(e.target.value)}/><div className="grid gap-2 sm:grid-cols-3"><label>Destinatario<select className="block w-full rounded border p-2" value={recipient} onChange={e=>setRecipient(e.target.value)}><option value="">Todo el equipo</option>{current.workers.map(w=><option key={w.id} value={w.id}>{w.display_name}</option>)}</select></label><label>Prioridad<select className="block w-full rounded border p-2" value={priority} onChange={e=>setPriority(e.target.value as Priority)}>{priorities.map(p=><option key={p} value={p}>{priorityLabels[p]}</option>)}</select></label><label>Habitación (opcional)<input className="block w-full rounded border p-2" maxLength={30} value={room} onChange={e=>setRoom(e.target.value)}/></label></div>
    {current.terminal?<div className="grid gap-2 sm:grid-cols-2"><label>Tu nombre<select required className="block w-full rounded border p-2" value={author} onChange={e=>{setAuthor(e.target.value);setPin('')}}><option value="">Selecciona…</option>{current.workers.map(w=><option key={w.id} value={w.id}>{w.display_name}</option>)}</select></label><label>PIN personal (4 cifras)<input className="block w-full rounded border p-2" type="password" inputMode="numeric" autoComplete="off" maxLength={4} pattern="[0-9]{4}" required value={pin} onChange={e=>setPin(e.target.value.replace(/[^0-9]/g,''))}/></label></div>:current.configure&&<label><input type="checkbox" checked={pinned} onChange={e=>setPinned(e.target.checked)}/> Fijar aviso</label>}
    <button className="workshop-action bg-teal-700 text-white" disabled={saving}>{saving?'Enviando…':'Publicar mensaje'}</button></form>}
  </>}
  {error&&<p role="alert" className="mt-2 text-red-800">{error}</p>}
 </section>
}
