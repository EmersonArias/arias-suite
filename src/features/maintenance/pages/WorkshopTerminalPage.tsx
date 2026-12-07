import {useEffect,useRef,useState,type FormEvent} from 'react'
import {useNavigate} from 'react-router-dom'
import {CalendarDays,Clock,LogOut,RefreshCw,Maximize,ArrowLeft,MessageSquare} from 'lucide-react'
import {useHotelScope} from '../../../shared/context/HotelScopeContext'
import {useAuth} from '../../auth/context/AuthProvider'
import {supabase} from '../../../lib/supabase'
import {ariasAuth} from '../../../core/auth/authService'
import {useWorkshopUpdate} from '../../../shared/hooks/useWorkshopUpdate'
import WorkshopColorIcon from '../components/WorkshopColorIcon'
import {normalizeWorkshopModules,workshopTiles,workshopGridClass,workshopModules,type WorkshopModuleId,type WorkshopTileId} from '../workshopModules'
import TerminalLocalNotes from '../components/TerminalLocalNotes'
import {localWorkshopKey,parseWorkshopEntries} from '../localWorkshopEntries'
import TouchKeyboard from '../../auth/components/TouchKeyboard'
import {madridDay,workshopShift} from '../workshopDailySchedule'
type Worker={id:string;display_name:string;state:string|null;start_time:string|null;end_time:string|null}
type Message={id:string;title:string;body:string;priority:string;created_at:string;recipient_id:string|null;terminal_seen_at:string|null}
type View='HOME'|WorkshopTileId
const button='inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-900 active:bg-teal-100 disabled:opacity-50'
const field='w-full rounded-lg border border-slate-300 bg-white p-3 text-lg'
export default function WorkshopTerminalPage(){
 const {hotel,loading}=useHotelScope(),{session}=useAuth(),navigate=useNavigate()
 if(loading)return <main className="p-6">Comprobando hotel…</main>
 if(!hotel||!session?.user.id)return <main className="p-6">No hay hotel autorizado.</main>
 return <Terminal key={hotel.id+session.user.id} hotelId={hotel.id} userId={session.user.id} hotelName={hotel.name} onLogout={()=>void ariasAuth.signOut('local').then(()=>navigate('/login?tpv=1',{replace:true}))}/>
}
function Terminal({hotelId,hotelName,userId,onLogout}:{hotelId:string;hotelName:string;userId:string;onLogout:()=>void}){
 const [workers,setWorkers]=useState<Worker[]>([]),[messages,setMessages]=useState<Message[]>([]),[view,setView]=useState<View>('HOME')
 const [enabled,setEnabled]=useState<WorkshopModuleId[]>([])
 const viewRef=useRef<View>('HOME');viewRef.current=view
 const [ready,setReady]=useState(false),[error,setError]=useState(''),[lastSync,setLastSync]=useState(''),[refresh,setRefresh]=useState(0),[today,setToday]=useState(()=>madridDay()),[confirmLogout,setConfirmLogout]=useState(false)
 const [full,setFull]=useState(false),[receiptError,setReceiptError]=useState('')
 const [fullscreenError,setFullscreenError]=useState(false),attempted=useRef(false)
 const update=useWorkshopUpdate(ready&&view==='HOME'&&!confirmLogout)
 function fullscreen(){attempted.current=true;if(!document.fullscreenElement){void document.documentElement.requestFullscreen?.().catch(()=>setFullscreenError(true))}else void document.exitFullscreen?.()}
 useEffect(()=>{const listener=()=>setFull(!!document.fullscreenElement);document.addEventListener('fullscreenchange',listener);listener();return()=>document.removeEventListener('fullscreenchange',listener)},[])
 async function acknowledge(id:string){setReceiptError('');try{const r=await supabase.rpc('workshop_terminal_mark_seen',{target_hotel_id:hotelId,message_id:id});if(r.error||!r.data)throw Error('No se pudo confirmar la lectura.');setMessages(old=>old.map(m=>m.id===id?{...m,terminal_seen_at:String(r.data)}:m))}catch{setReceiptError('No se pudo confirmar la lectura. Reintenta.')}}
 useEffect(()=>{const t=window.setInterval(()=>setToday(madridDay()),60000);return()=>window.clearInterval(t)},[])
 useEffect(()=>{
 let active=true,busy=false
 async function load(){if(busy)return;busy=true;try{
 const access=await supabase.rpc('workshop_terminal_access',{target_hotel_id:hotelId})
 if(access.error)throw Error('Sin conexión o no se pudo comprobar el acceso. Reintentando…')
 if(access.data!==true){if(active){setReady(false);setEnabled([]);setView('HOME');setWorkers([]);setMessages([]);setError('Acceso no autorizado o no verificable.')}return}
 const cfg=await supabase.rpc('workshop_terminal_get_modules',{target_hotel_id:hotelId})
 if(cfg.error)throw Error('No se pudo consultar la configuración de módulos.')
 const next=normalizeWorkshopModules(cfg.data)
 if(!active)return
 const v=viewRef.current
 const visible=next.includes('MESSAGES')&&v==='LOG'&&!next.includes('LOG')?'MESSAGES':v==='MESSAGES'&&next.includes('LOG')?'LOG':v
 const isLocalDraft=(v==='BOARD'||v==='LOG')&&!!document.querySelector('[data-terminal-local-draft="true"]')
 const keepLocal=isLocalDraft&&(v==='BOARD'||v==='LOG')&&!next.includes(v)
 const effective=keepLocal?normalizeWorkshopModules([...next,v]):next
 setEnabled(effective)
 if(!next.includes('MESSAGES'))setMessages([])
 if(!next.includes('TEAM')&&!next.includes('LOG')&&!next.includes('MESSAGES')&&!keepLocal)setWorkers([])
 if(!keepLocal&&visible!=='HOME'&&!next.includes(visible))setView('HOME')
 else if(!keepLocal&&visible!==v)setView(visible)
 setReady(true);setError('');setLastSync(new Date().toLocaleTimeString('es-ES'))
 const [team,result]=await Promise.all([
  next.some(x=>x==='TEAM'||x==='LOG'||x==='MESSAGES')?supabase.rpc('workshop_terminal_today',{target_hotel_id:hotelId}):Promise.resolve({data:[],error:null}),
  next.includes('MESSAGES')?supabase.from('workshop_log_entries').select('id,title,body,priority,created_at,recipient_id,terminal_seen_at').eq('hotel_id',hotelId).order('created_at',{ascending:false}).order('id').limit(100):Promise.resolve({data:[],error:null})
 ])
 if(!active)return
 if(team.error||result.error)throw Error('No se pudieron actualizar los mensajes o turnos.')
 if(!keepLocal||next.some(x=>x==='TEAM'||x==='LOG'||x==='MESSAGES'))setWorkers((team.data??[]) as Worker[])
 setMessages((result.data??[]) as Message[])
 }catch(e){if(active)setError(e instanceof Error?e.message:'Sin conexión. Reintentando…')}finally{busy=false}}
 void load();const t=window.setInterval(()=>void load(),15000)
 const online=()=>void load();window.addEventListener('online',online)
 return()=>{active=false;window.clearInterval(t);window.removeEventListener('online',online)}
 },[hotelId,refresh,today])
 const avatarIndex=(name:string)=>Math.max(0,['antonio','diego','emerson','miguel'].indexOf(name.toLowerCase().split(/\s+/)[0]))
 const unread=enabled.includes('MESSAGES')?messages.filter(m=>!m.terminal_seen_at).length:0
 const tiles=workshopTiles(enabled)
 const messageView=enabled.includes('LOG')?'LOG':'MESSAGES'
 let dueCount=0;try{if(enabled.includes('BOARD'))dueCount=parseWorkshopEntries(localStorage.getItem(localWorkshopKey(hotelId,userId))).filter(x=>x.kind==='BOARD'&&!x.done&&x.due&&x.due<=today).length}catch{/* display local error in board */}
 return <main className="min-h-screen bg-slate-100 p-3 sm:p-5 space-y-4" onPointerDown={e=>{if((e.target as HTMLElement).closest('[data-fullscreen-toggle]'))return;if(!attempted.current&&!document.fullscreenElement){attempted.current=true;void document.documentElement.requestFullscreen?.().catch(()=>setFullscreenError(true))}}}>
 <header className="flex flex-wrap justify-between items-center gap-2 rounded-xl border bg-white p-3"><div><h1 className="text-xl font-bold text-teal-900">Arias Suite · Taller</h1><p className="text-sm">{hotelName}</p></div><div className="flex flex-wrap gap-2">{view!=='HOME'&&<button className={button} onClick={()=>setView('HOME')}><ArrowLeft size={22}/>Inicio</button>}<button className={button} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={18}/>Actualizar datos</button><button data-fullscreen-toggle className={button} onClick={fullscreen}><Maximize size={20}/>{full?'Salir de pantalla completa':'Pantalla completa'}</button>{view==='HOME'&&<button className={button} onClick={()=>setConfirmLogout(true)}><LogOut size={18}/>Cerrar sesión</button>}</div></header>
 {fullscreenError&&<p className="text-sm">El navegador puede requerir F11 o inicio en modo quiosco para pantalla completa.</p>}
 {confirmLogout&&<section className="rounded-xl border bg-white p-4"><p>¿Cerrar sesión del TPV?</p><div className="flex gap-2"><button className={button} onClick={()=>setConfirmLogout(false)}>Cancelar</button><button className={button} onClick={onLogout}>Confirmar salida</button></div></section>}
 {update.nextVersion&&<div role="status" className="rounded border bg-teal-50 p-2">Nueva versión disponible. {update.updating?'Actualizando…':'Se aplicará en el inicio.'}</div>}
 {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
 {!ready?<p>Comprobando autorización del terminal…</p>:<>
 <div className="flex flex-wrap justify-between gap-2"><p className="text-sm">Última consulta: {lastSync}</p>{view!==messageView&&unread>0&&<button className={button+' bg-amber-100'} onClick={()=>setView(messageView)}><MessageSquare size={20}/>{unread} mensajes nuevos</button>}</div>
 {view==='HOME'&&<>{enabled.includes('TEAM')&&<><h2 className="flex items-center gap-2 font-bold"><CalendarDays size={20}/>Equipo · {new Date(today+'T12:00:00Z').toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'})}</h2><div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{workers.map(w=>{const shift=workshopShift(w.state?{operator_id:w.id,state:w.state,start_time:w.start_time,end_time:w.end_time}:undefined);return <article className="rounded-xl border bg-white p-3 flex flex-col items-center gap-2" key={w.id}><WorkshopColorIcon name="worker" workerIndex={avatarIndex(w.display_name)}/><strong>{w.display_name}</strong><span className={'flex items-center gap-1 rounded px-2 py-1 text-sm '+shift.tone}><Clock size={16}/>{shift.label}</span></article>})}</div></>}{enabled.length===0?<section className="rounded-xl border bg-white p-8 text-center"><h2 className="text-xl font-bold">Ningún módulo activo</h2><p className="text-slate-600">El administrador seleccionará los módulos del taller.</p></section>:tiles.length>0&&<div className={'grid gap-3 '+workshopGridClass(tiles.length)}>{tiles.map(m=><button key={m.id} onClick={()=>setView(m.id)} className="group min-h-32 min-w-0 flex flex-col items-center justify-center gap-2 rounded-xl border bg-white p-3 font-semibold"><WorkshopColorIcon name={m.icon}/><span className="break-words text-center">{m.name}</span>{m.id==='BOARD'&&dueCount>0&&<span className="rounded bg-rose-100 px-2">{dueCount} avisos pendientes</span>}{m.id===messageView&&unread>0&&<span className="rounded bg-amber-100 px-2">{unread} nuevos</span>}</button>)}</div>}</>}
 {view==='BOARD'&&enabled.includes('BOARD')&&<TerminalLocalNotes key="board" hotelId={hotelId} userId={userId} kind="BOARD" workers={workers}/>}
 {view==='LOG'&&enabled.includes('LOG')&&<TerminalLocalNotes key="log" hotelId={hotelId} userId={userId} kind="LOG" workers={workers}/>}
 {view===messageView&&enabled.includes('MESSAGES')&&<TerminalMessages hotelId={hotelId} workers={workers} messages={messages} receiptError={receiptError} onSeen={acknowledge} onSent={()=>setRefresh(n=>n+1)}/>}
 {view!=='HOME'&&view!=='BOARD'&&view!=='LOG'&&view!=='MESSAGES'&&enabled.includes(view)&&<ReadOnlyModule key={view} hotelId={hotelId} view={view}/>}
 </>}
 </main>
}
function TerminalMessages({hotelId,workers,messages,receiptError,onSeen,onSent}:{hotelId:string;workers:Worker[];messages:Message[];receiptError:string;onSeen:(id:string)=>void;onSent:()=>void}){
 const [body,setBody]=useState(''),[recipient,setRecipient]=useState(''),[keyboard,setKeyboard]=useState(false),[busy,setBusy]=useState(false),[status,setStatus]=useState('')
 const draft=useRef<string|null>(null)
 async function send(e:FormEvent){e.preventDefault();if(!body.trim()||busy)return;setBusy(true);setStatus('');draft.current??=crypto.randomUUID();try{const r=await supabase.rpc('workshop_terminal_send_message',{target_hotel_id:hotelId,message_id:draft.current,message_body:body.trim(),target_recipient_id:recipient||null});if(r.error)throw Error('No se ha confirmado el envío. El mensaje se conserva.');setBody('');setKeyboard(false);setRecipient('');draft.current=null;setStatus('Mensaje enviado desde el TPV.');onSent()}catch(e){setStatus(e instanceof Error?e.message:'No se pudo enviar.')}finally{setBusy(false)}}
 return <section className={'rounded-xl border bg-white p-3 space-y-3 '+(keyboard?'pb-[45vh]':'')} data-workshop-update-hold={body||keyboard?'true':undefined}><h2 className="text-xl font-bold">Mensajes compartidos</h2><p className="text-sm">Se consultan automáticamente cada 15 segundos sin recargar la pantalla. Las confirmaciones de vista son de este TPV, no de un operario.</p>{receiptError&&<p role="alert">{receiptError}</p>}
 <form onSubmit={send} className="space-y-2"><label>Destinatario<select className={field} value={recipient} onChange={e=>{setRecipient(e.target.value);draft.current=null}}><option value="">Todo el equipo</option>{workers.map(w=><option key={w.id} value={w.id}>{w.display_name}</option>)}</select></label><textarea aria-label="Mensaje" placeholder="Escribir mensaje" maxLength={4000} className={field} rows={3} value={body} onFocus={()=>setKeyboard(true)} onChange={e=>{setBody(e.target.value);draft.current=null}}/><button className={button} disabled={busy||!body.trim()} type="submit">{busy?'Enviando…':'Enviar desde TPV'}</button>{status&&<p role="status">{status}</p>}{keyboard&&<TouchKeyboard label="Mensaje" value={body} onChange={v=>{setBody(v);draft.current=null}} maxLength={4000} multiline onClose={()=>setKeyboard(false)}/>}</form>
 <div className="max-h-[55vh] overflow-auto space-y-2">{messages.length===0&&<p>No hay mensajes.</p>}{messages.map(x=><article key={x.id} className={'rounded-lg border p-3 '+(!x.terminal_seen_at?'bg-amber-50':'')}><div className="flex justify-between"><strong>{x.title}</strong><span>{workers.find(w=>w.id===x.recipient_id)?.display_name??(x.recipient_id?'Operario':'General')}</span></div><p className="whitespace-pre-wrap break-words">{x.body}</p><p className="text-sm">{new Date(x.created_at).toLocaleString('es-ES')}</p>{!x.terminal_seen_at&&<button className={button} onClick={()=>onSeen(x.id)}>Visto en TPV</button>}</article>)}</div></section>
}
function ReadOnlyModule({hotelId,view}:{hotelId:string;view:Exclude<View,'HOME'|'BOARD'|'LOG'|'MESSAGES'>}){
 const [rows,setRows]=useState<Record<string,unknown>[]>([]),[error,setError]=useState(''),[loading,setLoading]=useState(true),[date,setDate]=useState(()=>madridDay())
 useEffect(()=>{let active=true;setRows([]);setLoading(true);setError('');void supabase.rpc('workshop_terminal_read_module',{target_hotel_id:hotelId,module_code:view,requested_date:date}).then(r=>{if(!active)return;setLoading(false);if(r.error){setError('Consulta aún no disponible o sin permiso.');return}setRows(Array.isArray(r.data)?r.data:[])});return()=>{active=false}},[hotelId,view,date])
 const headers=view==='SCHEDULE'?['Operario','Estado','Entrada','Salida']:view==='RECORDS'?['Libro','Fecha','Versión']:['Habitación','Estado','Fecha']
 const keys=view==='SCHEDULE'?['name','status','start','end']:view==='RECORDS'?['book','date','version']:['room','status','date']
 return <section className="rounded-xl border bg-white p-3 space-y-3"><h2 className="text-xl font-bold">{workshopModules.find(m=>m.id===view)?.name} · Solo consulta</h2>{view==='SCHEDULE'&&<label>Fecha <input type="date" className={field} value={date} onChange={e=>setDate(e.target.value)}/></label>}{loading?<p>Consultando…</p>:error?<p role="alert">{error}</p>:rows.length===0?<p>Sin registros.</p>:<div className="max-h-[65vh] overflow-auto"><table className="w-full text-left"><thead><tr>{headers.map(h=><th className="p-2" key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr className="border-t" key={i}>{keys.map(k=><td className="p-2" key={k}>{String(r[k]??'—')}</td>)}</tr>)}</tbody></table></div>}</section>
}
