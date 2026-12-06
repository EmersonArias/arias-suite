import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
type Priority='critical'|'high'|'normal'|'low'
type Ticket={ref:string;room:string;description:string;worker:string;trade:string;dept:string;priority:Priority;status:string;date:string}
const workers=['Operario 1','Operario 2','Operario 3','Operario 4']
const data:Ticket[]=[
 {ref:'DEMO-001',room:'1405',description:'Revisar fuga de agua en el baño',worker:workers[0],trade:'Fontanería',dept:'Pisos',priority:'critical',status:'Asignado',date:'2026-12-06'},
 {ref:'DEMO-002',room:'1203',description:'Ajustar puerta de armario',worker:workers[2],trade:'Carpintería',dept:'Recepción',priority:'high',status:'En curso',date:'2026-12-06'},
 {ref:'DEMO-003',room:'501',description:'Revisar luz del baño',worker:workers[1],trade:'Electricidad',dept:'Supervisión de Pisos',priority:'normal',status:'Pendiente',date:'2026-12-05'},
 {ref:'DEMO-004',room:'1405',description:'Revisar silicona',worker:workers[0],trade:'Fontanería',dept:'Pisos',priority:'low',status:'Pendiente',date:'2026-12-03'},
 {ref:'DEMO-005',room:'1405',description:'Sustituir junta del grifo',worker:workers[3],trade:'Fontanería',dept:'Pisos',priority:'normal',status:'Resuelto',date:'2026-11-15'},
 {ref:'DEMO-006',room:'1203',description:'Ajustar bisagra',worker:workers[2],trade:'Carpintería',dept:'Dirección',priority:'normal',status:'En espera',date:'2026-11-29'},
 {ref:'DEMO-007',room:'502',description:'Revisar climatización',worker:'Sin asignar',trade:'Climatización',dept:'Recepción',priority:'high',status:'Pendiente',date:'2026-12-06'}
]
const priorities:Priority[]=['critical','high','normal','low']
const labels={critical:'Crítica',high:'Alta',normal:'Media',low:'Baja'}
const colors={critical:'bg-red-100 border-red-500 text-red-900',high:'bg-orange-100 border-orange-400 text-orange-900',normal:'bg-blue-100 border-blue-400 text-blue-900',low:'bg-slate-100 border-slate-400 text-slate-800'}
const action='inline-flex min-h-12 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-slate-800 hover:bg-slate-50'
const tile='flex min-h-[92px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-300 bg-white p-3 text-center font-semibold text-teal-900 hover:bg-teal-50'
const grid='grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'
const realModules=[['LED de armario','/maintenance/proyectos/led-armario'],['Preventivos fancoil','/maintenance/preventivos/fancoils'],['Registros técnicos','/registros-tecnicos'],['Planificador horario','/planificador-horario'],['Órdenes de trabajo actuales','/maintenance/tickets'],['Trabajos pendientes actuales','/maintenance/pending'],['Materiales y peticiones','/materials'],['Importación local de tickets','/admin/importar-tickets']]
type Screen='home'|'tickets'|'rooms'|'messages'|'board'|'deliveries'|'detail'
type Filters={priority?:Priority;worker?:string;room?:string;open?:boolean;status?:string;period?:string}
function MessageExamples(){return <div className="space-y-2"><article className="rounded-lg border border-orange-300 bg-orange-50 p-3"><small>06/12/2026 · 13:45 · Operario 4 → Operario 1</small><p>Atento a la habitación 1405. Pendiente del corte de agua.</p></article><article className="rounded-lg border border-blue-300 bg-blue-50 p-3"><small>06/12/2026 · 13:20 · Operario 3 → Equipo</small><p>Revisado el armario. Pendiente de repuesto.</p></article></div>}
export default function WorkshopReviewPage(){
 const {isPlatformAdmin,loading}=useHotelScope()
 const [screen,setScreen]=useState<Screen>('home')
 const [filter,setFilter]=useState<Filters>({})
 const [selected,setSelected]=useState<Ticket|null>(null)
 const open=data.filter(t=>t.status!=='Resuelto')
 function navigate(next:Screen,f:Filters={}){setFilter(f);setScreen(next);window.scrollTo(0,0)}
 const filtered=data.filter(t=>(!filter.priority||t.priority===filter.priority)&&(!filter.worker||t.worker===filter.worker)&&(!filter.room||t.room===filter.room)&&(!filter.open||t.status!=='Resuelto')&&(!filter.status||t.status===filter.status)&&(!filter.period||(filter.period==='Hoy'?t.date==='2026-12-06':filter.period==='Semana'?t.date>='2026-11-30'&&t.date<='2026-12-06':t.date>='2026-12-01'&&t.date<='2026-12-31')))
 if(loading)return <main className="p-6">Comprobando permisos…</main>
 if(!isPlatformAdmin)return <main className="p-6"><p>Vista de revisión disponible únicamente para administración.</p><Link className={action} to="/">Volver a inicio</Link></main>
 return <div className="min-h-screen bg-slate-100 text-slate-900">
 <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b bg-white px-4 py-2 print:hidden"><button className={action} onClick={()=>navigate('home')}>Inicio del taller</button><strong>Arias Suite · Taller</strong><Link to="/" className={action}>Salir del taller</Link></header>
 <aside className="bg-amber-50 px-4 py-3 text-sm text-amber-950 print:hidden"><strong>Vista de revisión · datos ficticios.</strong> Las prioridades, avisos e incidencias de ejemplo no corresponden a trabajos reales. Los módulos existentes de Arias Suite se abren por separado con los permisos habituales. No introducir PIN reales.</aside>
 <main className="mx-auto max-w-[1300px] space-y-4 p-4 sm:p-6">
 {screen==='home'&&<>
  <h1 className="text-2xl font-bold">Centro de mantenimiento</h1>
  <div className="rounded-lg bg-red-800 px-4 py-3 font-semibold text-white">AVISO CRÍTICO DE EJEMPLO · Revisar una incidencia de agua.</div>
  <h2 className="text-lg font-bold">Prioridades · demostración</h2>
  <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{priorities.map(p=><button key={p} className={'rounded-xl border p-3 text-center '+colors[p]} onClick={()=>navigate('tickets',{priority:p,open:true})}><strong className="block text-3xl">{open.filter(t=>t.priority===p).length}</strong>{labels[p]}</button>)}</div>
  <h2 className="text-lg font-bold">Equipo de mantenimiento · demostración</h2>
  <div className={grid}>{workers.map(w=><button className={tile} key={w} onClick={()=>navigate('tickets',{worker:w,open:true})}>{w}<small>{open.filter(t=>t.worker===w).length} trabajos abiertos</small></button>)}</div>
  <h2 className="text-lg font-bold">Nuevos módulos del taller</h2>
  <div className={grid}>{([['Tickets de mantenimiento','tickets'],['Estado de habitaciones','rooms'],['Pizarra digital','board'],['Bitácora del equipo','messages'],['Seguimiento de pedidos','deliveries']] as [string,Screen][]).map(([name,s])=><button key={s} className={tile} onClick={()=>navigate(s)}>{name}<small className="text-slate-600">Vista de ejemplo</small></button>)}</div>
  <h2 className="text-lg font-bold">Módulos actuales de Arias Suite</h2><p className="text-sm text-slate-600">Estos accesos abren la aplicación operativa habitual, no la demostración. Mantienen los permisos de la sesión.</p>
  <div className={grid}>{realModules.map(([name,url])=><Link className={tile} key={url} to={url}>{name}</Link>)}</div>
  <section className="rounded-xl border bg-white p-4"><h2 className="mb-3 text-lg font-bold">Bitácora del taller · ejemplo</h2><MessageExamples/><button className={action+' mt-3'} onClick={()=>navigate('messages')}>Consultar bitácora</button></section>
 </>}
 {screen==='tickets'&&<>
  <h1 className="text-2xl font-bold">Tickets de mantenimiento · demostración</h1>
  <p>Referencias originales, ubicación, descripción, departamento, gremio, responsable y estado. Los tickets importados reales aún no están integrados.</p>
  <div className="flex flex-wrap gap-2 print:hidden">{['Todos','Hoy','Semana','Mes'].map(p=><button key={p} className={action+((filter.period??'Todos')===p?' !bg-teal-700 !text-white':'')} onClick={()=>setFilter(f=>({...f,period:p==='Todos'?undefined:p}))}>{p}</button>)}</div>
  <div className="flex flex-wrap gap-2 print:hidden">{['Todos','Pendiente','Asignado','En curso','En espera','Resuelto'].map(s=><button key={s} className={action+((filter.status??'Todos')===s?' !bg-teal-700 !text-white':'')} onClick={()=>setFilter(f=>({...f,open:false,status:s==='Todos'?undefined:s}))}>{s}</button>)}</div>
  <div className="flex flex-wrap gap-2 print:hidden"><button className={action} onClick={()=>setFilter({})}>Quitar filtros</button><button className={action} onClick={()=>window.print()}>Imprimir ejemplo / PDF</button><Link className={action} to="/maintenance/tickets">Abrir órdenes actuales</Link></div>
  <p className="font-semibold">{filtered.length} tickets ficticios{filter.worker?' · '+filter.worker:''}{filter.room?' · Hab. '+filter.room:''}{filter.priority?' · '+labels[filter.priority]:''}</p>
  {filtered.map(t=><button key={t.ref} className="block w-full rounded-xl border bg-white p-4 text-left" onClick={()=>{setSelected(t);setScreen('detail')}}><span className={'float-right rounded-md border px-2 py-1 text-sm '+colors[t.priority]}>{labels[t.priority]}</span><strong>Hab. {t.room} · {t.description}</strong><p className="mt-1 text-sm text-slate-600">{t.ref} · {t.date} · {t.dept} · {t.worker} · {t.status}</p></button>)}
  {!filtered.length&&<p>No hay resultados para este filtro.</p>}
 </>}
 {screen==='detail'&&selected&&<><h1 className="text-2xl font-bold">{selected.ref} · Habitación {selected.room}</h1><article className="space-y-3 rounded-xl border bg-white p-4"><span className={'rounded border px-2 py-1 '+colors[selected.priority]}>{labels[selected.priority]}</span><h2 className="font-bold">{selected.description}</h2><p>Departamento: {selected.dept}</p><p>Gremio: {selected.trade}</p><p>Responsable: {selected.worker}</p><p>Fecha: {selected.date}</p><p>Estado: {selected.status}</p><button className={action} onClick={()=>navigate('tickets',{room:selected.room})}>Histórico de la habitación</button></article><button className={action} onClick={()=>setScreen('tickets')}>Volver al listado</button></>}
 {screen==='rooms'&&<><h1 className="text-2xl font-bold">Estado de habitaciones · demostración</h1><p>El color representa la mayor prioridad abierta. Pulsa una habitación para consultar su histórico de ejemplo.</p>{[14,12,5].map(f=><section key={f}><h2 className="mb-2 font-bold">Planta {f}</h2><div className="grid grid-cols-4 gap-2 sm:grid-cols-8">{Array.from({length:8},(_,i)=>{const n=String(f)+String(i+1).padStart(2,'0');const items=open.filter(t=>t.room===n);const p=priorities.find(p=>items.some(t=>t.priority===p));return <button key={n} className={'min-h-12 rounded-lg border p-2 font-semibold '+(p?colors[p]:'bg-white border-slate-300')} onClick={()=>navigate('tickets',{room:n})}>{n}<small className="block">{items.length||'—'}</small></button>})}</div></section>)}</>}
 {screen==='messages'&&<><h1 className="text-2xl font-bold">Bitácora del equipo · demostración</h1><MessageExamples/><section className="rounded-xl border bg-white p-4"><h2 className="font-bold">Identificación individual</h2><p>La publicación real con PIN personal de cuatro cifras permanece desactivada hasta validar la seguridad. Esta vista no acepta ni almacena credenciales.</p></section></>}
 {screen==='board'&&<><h1 className="text-2xl font-bold">Pizarra digital · demostración</h1><article className="rounded-xl border bg-orange-50 p-4"><strong>Hab. 1405 · Llaves de paso</strong><p>Esperando corte de agua · Operario 1</p></article><article className="rounded-xl border bg-blue-50 p-4"><strong>Revisión programada</strong><p>Recordatorio de ejemplo · Próximo turno</p></article></>}
 {screen==='deliveries'&&<><h1 className="text-2xl font-bold">Seguimiento de pedidos · demostración</h1><article className="rounded-xl border bg-white p-4"><strong>Repuesto de armario · DEMO-P01</strong><p>Pedido · Pendiente de recepción</p></article><Link className={action} to="/materials">Abrir módulo actual de materiales</Link></>}
 </main></div>
}
