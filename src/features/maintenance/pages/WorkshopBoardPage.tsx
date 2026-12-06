import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { parseWorkshopSpeech } from '../workshopDictation'
import { isWorkshopMode } from '../../../shared/navigation/workshopMode'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../auth/context/AuthProvider'

const kinds = { REMINDER:'Recordatorio', CALL:'Llamada', SCHEDULED:'Programado', CONDITIONAL:'Condicionado', MATERIAL:'Material por pedir', NOTICE:'Aviso', HANDOVER:'Relevo de turno', EXTERNAL:'Empresa externa' } as const
type Kind = keyof typeof kinds
type Priority = 'NORMAL'|'HIGH'|'CRITICAL'
type Note = { id:string; title:string; details:string; kind:Kind; priority:Priority; due_at:string|null; condition_text:string; phone:string; assignee:string; private:boolean; repeat_days:number; depends_on_id:string|null; status:'OPEN'|'WAITING'|'DONE'; created_by:string; updated_at:string }
type Draft = Omit<Note,'id'|'created_by'|'updated_at'|'due_at'|'status'> & { due_at:string }
type Voice = { lang:string; interimResults:boolean; onresult:((event:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void)|null; onerror:(()=>void)|null; onend:(()=>void)|null; start:()=>void; stop:()=>void }
const empty = ():Draft=>({title:'',details:'',kind:'REMINDER',priority:'NORMAL',due_at:'',condition_text:'',phone:'',assignee:'',private:false,repeat_days:0,depends_on_id:null})
const localDate = (s:string|null) => {if(!s)return '';const d=new Date(s);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
const urgency=(n:Note)=>n.status==='DONE'?'Completado':n.due_at&&new Date(n.due_at).getTime()<Date.now()?'Vencido':n.priority==='CRITICAL'?'Urgente':n.priority==='HIGH'?'Alta prioridad':n.status==='WAITING'?'Esperando condición':n.due_at&&new Date(n.due_at).getTime()-Date.now()<7*86400000?'Próximo':'Pendiente'
export default function WorkshopBoardPage(){
 const {hotel}=useHotelScope()
 const {session}=useAuth()
 const [params]=useSearchParams()
 const terminal=isWorkshopMode()
 const [notes,setNotes]=useState<Note[]>([])
 const [workers,setWorkers]=useState<string[]>([])
 const [draft,setDraft]=useState<Draft>(empty)
 const [editing,setEditing]=useState<Note|null>(null)
 const [form,setForm]=useState(false)
 const [history,setHistory]=useState(false)
 const [filter,setFilter]=useState('ALL')
 const [worker,setWorker]=useState(params.get('worker')??'')
 const [query,setQuery]=useState('')
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(true)
 const [saving,setSaving]=useState(false)
 const [listening,setListening]=useState(false)
 const [materialIds,setMaterialIds]=useState<string[]>([])
 const [datedOnly,setDatedOnly]=useState(false)
 const [activity,setActivity]=useState<{title:string;items:{action:string;actor_id:string|null;occurred_at:string}[]}|null>(null)
 const voice=useRef<Voice|null>(null)
 const scope=useRef('')
 const hotelId=hotel?.id??''
 scope.current=hotelId
 async function load(){
   const id=hotelId
   if(!id){setLoading(false);return}
   const [r,w]=await Promise.all([
     (terminal?supabase.from('workshop_notes').select('id,title,details,kind,priority,due_at,condition_text,phone,assignee,private,repeat_days,depends_on_id,status,created_by,updated_at').eq('hotel_id',id).eq('private',false):supabase.from('workshop_notes').select('id,title,details,kind,priority,due_at,condition_text,phone,assignee,private,repeat_days,depends_on_id,status,created_by,updated_at').eq('hotel_id',id)).order('due_at',{ascending:true,nullsFirst:false}).order('created_at',{ascending:false}),
     supabase.rpc('workshop_roster',{target_hotel_id:id})
   ])
   if(scope.current!==id)return
   if(r.error){setError(r.error.message);setLoading(false);return}
   setNotes((r.data??[]) as Note[])
   setWorkers(((w.data??[]) as {display_name:string}[]).map(x=>x.display_name))
   setLoading(false)
 }
 useEffect(()=>{
   setNotes([]);setMaterialIds([]);setActivity(null);setError('');setLoading(true);setForm(false);setEditing(null);setDraft(empty())
   void load()
   const timer=window.setInterval(()=>void load(),60000)
   return()=>{window.clearInterval(timer);voice.current?.stop()}
 },[hotelId])
 function change<K extends keyof Draft>(key:K,value:Draft[K]){setDraft(old=>({...old,[key]:value}))}
 function open(n?:Note){setError('');setEditing(n??null);setDraft(n?{title:n.title,details:n.details,kind:n.kind,priority:n.priority,due_at:localDate(n.due_at),condition_text:n.condition_text,phone:n.phone,assignee:n.assignee,private:n.private,repeat_days:n.repeat_days,depends_on_id:n.depends_on_id}:empty());setForm(true)}
 async function save(e:FormEvent){
  e.preventDefault();if(!hotelId||saving||!draft.title.trim())return
  if(draft.repeat_days&&!draft.due_at){setError('Indica la fecha de la primera repetición.');return}
  setSaving(true);setError('')
  try{
   const payload={...draft,title:draft.title.trim(),due_at:draft.due_at?new Date(draft.due_at).toISOString():null,status:editing?.status==='DONE'?'DONE':(draft.condition_text.trim()||draft.depends_on_id)&&(!editing||editing.condition_text!==draft.condition_text||editing.status==='WAITING')?'WAITING':'OPEN'}
   const result=editing?await supabase.from('workshop_notes').update(payload).eq('hotel_id',hotelId).eq('id',editing.id).eq('updated_at',editing.updated_at).select('id').single():await supabase.from('workshop_notes').insert({...payload,hotel_id:hotelId}).select('id').single()
   if(result.error)throw result.error
   setForm(false);setEditing(null);setDraft(empty());await load()
  }catch(e){setError((e as {message?:string}).message??'No se pudo guardar.')}finally{setSaving(false)}
 }
 async function status(n:Note,next:Note['status']){
  if(saving||!hotelId)return
  setSaving(true);setError('')
  try{const r=await supabase.from('workshop_notes').update({status:next}).eq('id',n.id).eq('hotel_id',hotelId).eq('updated_at',n.updated_at).select('id').single();if(r.error)throw r.error;await load()}catch(e){setError((e as {message?:string}).message??'No se pudo actualizar.')}finally{setSaving(false)}
 }
 function dictate(){
  if(listening){voice.current?.stop();return}
  const w=window as unknown as {SpeechRecognition?:new()=>Voice;webkitSpeechRecognition?:new()=>Voice}
  const Speech=w.SpeechRecognition??w.webkitSpeechRecognition
  if(!Speech){setError('Dictado no disponible. Usa el teclado o su micrófono.');return}
  if(!window.confirm('El navegador puede enviar el audio a su servicio de reconocimiento. No dictes datos confidenciales. ¿Continuar?'))return
  try{
   const rec=new Speech();voice.current=rec;rec.lang='es-ES';rec.interimResults=false
   rec.onresult=e=>{const phrase=Array.from(e.results).map(r=>r[0].transcript).join(' ');setDraft(d=>{const parsed=parseWorkshopSpeech((d.title+' '+phrase).trim(),workers);return {...d,...parsed,details:parsed.details||d.details,assignee:parsed.assignee||d.assignee,phone:parsed.phone||d.phone,condition_text:parsed.condition_text||d.condition_text,due_at:parsed.due_at||d.due_at}})}
   rec.onerror=()=>{setError('No se pudo reconocer la voz. Comprueba el micrófono y sus permisos.');setListening(false)}
   rec.onend=()=>setListening(false);rec.start();setListening(true)
  }catch{setError('No se pudo iniciar el micrófono.')}
 }
 async function showActivity(n:Note){
  const r=await supabase.from('workshop_note_events').select('action,actor_id,occurred_at').eq('note_id',n.id).order('occurred_at',{ascending:false}).limit(100)
  if(r.error){setError(r.error.message);return}
  setActivity({title:n.title,items:r.data??[]})
 }
 const selectedMaterials=materialIds.filter(id=>notes.some(n=>n.id===id&&n.kind==='MATERIAL'&&n.status!=='DONE'))
 const visible=notes.filter(n=>(!datedOnly||!!n.due_at)&&(n.status==='DONE')===history&&(filter==='ALL'||n.kind===filter)&&(!worker||n.assignee.trim().toLocaleLowerCase('es')===worker.trim().toLocaleLowerCase('es'))&&[n.title,n.details,n.assignee,n.condition_text,n.phone].join(' ').toLowerCase().includes(query.toLowerCase()))
 const field='w-full rounded-lg border border-slate-300 bg-white p-3'
 return <main className="mx-auto max-w-[1500px] p-4 text-slate-900">
  <header className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Pizarra digital</h1><p>{hotel?.name} · Anotaciones, avisos y agenda</p></div><div className="flex flex-wrap gap-2"><Link className="workshop-action" to="/maintenance/tickets">Órdenes de trabajo</Link><Link className="workshop-action" to="/maintenance/entregas">Pedidos</Link><button className="workshop-action bg-teal-700 text-white" onClick={()=>open()}>+ Nueva anotación</button></div></header>
  {error&&<p role="alert" className="mb-3 rounded bg-rose-100 p-3 text-rose-900">{error}</p>}
  {form&&<form onSubmit={save} className="mb-5 grid gap-3 rounded-xl border bg-white p-4">
   <h2 className="text-lg font-bold">{editing?'Editar':'Nueva anotación'}</h2>
   <div className="flex gap-2"><input className={field} required maxLength={300} aria-label="Anotación" placeholder="¿Qué hay que recordar?" value={draft.title} onChange={e=>change('title',e.target.value)}/><button type="button" className="workshop-action" onClick={dictate}>{listening?'Detener':'Dictar'}</button></div>
   <label>Detalles<textarea className={field} maxLength={5000} value={draft.details} onChange={e=>change('details',e.target.value)}/></label>
   <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    <label>Tipo<select className={field} value={draft.kind} onChange={e=>change('kind',e.target.value as Kind)}>{Object.entries(kinds).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
    <label>Prioridad<select className={field} value={draft.priority} onChange={e=>change('priority',e.target.value as Priority)}><option value="NORMAL">Normal</option><option value="HIGH">Alta</option><option value="CRITICAL">Urgente</option></select></label>
    <label>Fecha y hora<input className={field} type="datetime-local" value={draft.due_at} onChange={e=>change('due_at',e.target.value)}/></label>
    <label>Responsable<input className={field} list="workshop-staff" value={draft.assignee} onChange={e=>change('assignee',e.target.value)} placeholder="General / sin asignar"/><datalist id="workshop-staff">{workers.map(w=><option key={w} value={w}/>)}</datalist></label>
    <label>Teléfono<input className={field} type="tel" value={draft.phone} onChange={e=>change('phone',e.target.value)}/></label>
    <label>Repetir<select className={field} value={draft.repeat_days} onChange={e=>change('repeat_days',Number(e.target.value))}><option value={0}>No repetir</option><option value={1}>Cada día</option><option value={7}>Cada semana</option><option value={14}>Cada 14 días</option><option value={30}>Cada 30 días</option><option value={90}>Cada 90 días</option></select></label>
    {!draft.private&&<label>Vincular a evento programado<select className={field} value={draft.depends_on_id??''} onChange={e=>change('depends_on_id',e.target.value||null)}><option value="">Sin evento vinculado</option>{notes.filter(n=>!n.private&&!n.depends_on_id&&n.id!==editing?.id&&['SCHEDULED','EXTERNAL'].includes(n.kind)).map(n=><option key={n.id} value={n.id}>{n.title}</option>)}</select></label>}
    <label>Condición previa<input className={field} value={draft.condition_text} onChange={e=>change('condition_text',e.target.value)} placeholder="Ej. próximo corte de agua"/></label>
   </div>
   {!terminal&&<label className="flex items-center gap-2"><input type="checkbox" checked={draft.private} disabled={!!editing&&editing.created_by!==session?.user.id} onChange={e=>setDraft(d=>({...d,private:e.target.checked,depends_on_id:e.target.checked?null:d.depends_on_id}))}/> Privada (solo el autor)</label>}
   <div className="flex gap-2"><button disabled={saving||listening} className="workshop-action bg-teal-700 text-white" type="submit">Guardar</button><button type="button" className="workshop-action" onClick={()=>{voice.current?.stop();setForm(false)}}>Cancelar</button></div>
  </form>}
  {activity&&<section className="mb-4 rounded-xl border bg-white p-4"><h2 className="text-lg font-bold">Actividad: {activity.title}</h2><ul className="my-2 space-y-1">{activity.items.map((a,i)=><li key={i}>{({CREATED:'Creada',EDITED:'Editada',OPEN:'Abierta',WAITING:'En espera',DONE:'Completada'} as Record<string,string>)[a.action]??a.action} · {new Date(a.occurred_at).toLocaleString('es-ES')} · {a.actor_id===session?.user.id?'Mi cuenta':a.actor_id??'Sistema'}</li>)}</ul><button className="workshop-action" onClick={()=>setActivity(null)}>Cerrar actividad</button></section>}
  <section className="mb-4 flex flex-wrap gap-2"><button className="workshop-action" aria-pressed={!history} onClick={()=>setHistory(false)}>Pendientes ({notes.filter(n=>n.status!=='DONE').length})</button><button className="workshop-action" aria-pressed={history} onClick={()=>setHistory(true)}>Historial</button><select className="rounded border bg-white p-2" aria-label="Categoría" value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">Todas las categorías</option>{Object.entries(kinds).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><select className="rounded border bg-white p-2" aria-label="Responsable" value={worker} onChange={e=>setWorker(e.target.value)}><option value="">Todos los responsables</option>{[...new Set([...workers,...notes.map(n=>n.assignee).filter(Boolean)])].map(w=><option key={w}>{w}</option>)}</select><button className="workshop-action" aria-pressed={datedOnly} onClick={()=>setDatedOnly(v=>!v)}>{datedOnly?'Ver todas':'Agenda por fecha'}</button>{selectedMaterials.length>0&&<Link className="workshop-action bg-teal-700 text-white" to="/materials" state={{workshopNoteIds:selectedMaterials}}>Preparar petición ({selectedMaterials.length})</Link>}<input className="rounded border bg-white p-2" placeholder="Buscar…" value={query} onChange={e=>setQuery(e.target.value)}/></section>
  {loading?<p role="status">Cargando…</p>:visible.length===0?<p>No hay anotaciones en esta vista.</p>:<div className="grid gap-3 lg:grid-cols-2">{visible.map(n=><article key={n.id} className="rounded-xl border bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold text-teal-800">{kinds[n.kind]}{n.private?' · Privada':''}</span><span className={n.status!=='DONE'&&['Vencido','Urgente','Alta prioridad'].includes(urgency(n))?'rounded bg-rose-100 p-1 text-rose-800':'rounded bg-slate-100 p-1'}>{urgency(n)}</span></div><h3 className="mt-2 text-xl font-bold">{n.title}</h3>{n.kind==='MATERIAL'&&n.status!=='DONE'&&<label className="flex items-center gap-2"><input type="checkbox" checked={materialIds.includes(n.id)} onChange={e=>setMaterialIds(old=>e.target.checked?[...new Set([...old,n.id])]:old.filter(id=>id!==n.id))}/> Incluir en petición</label>}<p className="whitespace-pre-wrap">{n.details}</p><p>{n.assignee||'General'}{n.due_at?' · '+new Date(n.due_at).toLocaleString('es-ES'):''}</p>{n.condition_text&&<p>Condición: {n.condition_text}</p>}{n.depends_on_id&&<p>Evento vinculado: {notes.find(e=>e.id===n.depends_on_id)?.title??'Evento programado'}</p>}{n.repeat_days>0&&<p>Repetir cada {n.repeat_days} día(s)</p>}{n.phone&&<p>Tel.: {n.phone}</p>}<div className="mt-3 flex flex-wrap gap-2"><button className="workshop-action" onClick={()=>open(n)}>Editar</button><button className="workshop-action" onClick={()=>void showActivity(n)}>Actividad</button>{n.status==='WAITING'&&!n.depends_on_id&&<button disabled={saving} className="workshop-action" onClick={()=>void status(n,'OPEN')}>Condición cumplida</button>}{n.status==='DONE'?<button disabled={saving} className="workshop-action" onClick={()=>void status(n,n.condition_text?'WAITING':'OPEN')}>Reabrir</button>:<button disabled={saving} className="workshop-action" onClick={()=>void status(n,'DONE')}>Completar</button>}</div></article>)}</div>}
 </main>
}
