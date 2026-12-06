import { useState,useRef,useEffect } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import {inspectTicketFiles,recommendFile,summarizeReport,listTickets,dateBounds,departments,type DateRange,type ReportRow,type FilePreview } from '../ticketImportPreview'
const ranges: [DateRange,string][]=[['ALL','Todos'],['DAY','Día'],['WEEK','Semana'],['MONTH','Mes'],['YEAR','Año'],['CUSTOM','Intervalo']]
export default function TicketImportPreviewPage(){
 const {isPlatformAdmin,hotel,loading:hotelLoading}=useHotelScope()
 const [cloud,setCloud]=useState<{hotelId:string;enabled:boolean}|null>(null)
 const [scope,setScope]=useState<'PARTIAL'|'ALL_OPEN'>('PARTIAL')
 const [reportAt,setReportAt]=useState('')
 const [reviewed,setReviewed]=useState(false)
 const [fullConfirmed,setFullConfirmed]=useState(false)
 const [uploading,setUploading]=useState(false)
 const [saved,setSaved]=useState(false)
 const cloudEnabled=!!hotel&&cloud?.hotelId===hotel.id&&cloud.enabled&&isPlatformAdmin
 useEffect(()=>{
  let active=true;setCloud(null);setReviewed(false);setFullConfirmed(false);setSaved(false)
  if(!hotelLoading&&isPlatformAdmin&&hotel?.id){const id=hotel.id;void supabase.rpc('corporate_ticket_storage_enabled',{target_hotel_id:id}).then(r=>{if(active)setCloud({hotelId:id,enabled:!r.error&&r.data===true})})}
  return()=>{active=false}
 },[hotel?.id,isPlatformAdmin,hotelLoading])
 const [consent,setConsent]=useState(false)
 const [rows,setRows]=useState<ReportRow[]>([])
 const [mapping,setMapping]=useState<Record<string,string>>({})
 const [label,setLabel]=useState('')
 const [files,setFiles]=useState<FilePreview[]>([])
 const [chosen,setChosen]=useState(-1)
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [range,setRange]=useState<DateRange>('ALL')
 const [anchor,setAnchor]=useState(new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Madrid'}))
 const [from,setFrom]=useState('')
 const [to,setTo]=useState('')
 const [dateField,setDateField]=useState<'date'|'changed'>('date')
 const [department,setDepartment]=useState('')
 const [status,setStatus]=useState('')
 const [page,setPage]=useState(0)
 const generation=useRef(0)
 const input=useRef<HTMLInputElement>(null)
 const result=summarizeReport(rows,mapping)
 const tickets=listTickets(rows,mapping)
 const [start,end]=dateBounds(range,anchor,from,to)
 const filtered=tickets.filter(t=>(!department||t.department===department)&&(!status||t.status===status)&&(range==='ALL'||(!!t[dateField]&&(!start||t[dateField]>=start)&&(!end||t[dateField]<=end))))
 const pages=Math.max(1,Math.ceil(filtered.length/50))
 const currentPage=Math.min(page,pages-1)
 function clear(){generation.current++;setReviewed(false);setFullConfirmed(false);setReportAt('');setScope('PARTIAL');setSaved(false);setRows([]);setMapping({});setLabel('');setFiles([]);setChosen(-1);setError('');setBusy(false);setRange('ALL');setPage(0);setDepartment('');setStatus('');if(input.current)input.current.value=''}
 function choose(results:FilePreview[],index:number){
  setReviewed(false);setFullConfirmed(false);setSaved(false);setChosen(index);setPage(0);setDepartment('');setStatus('');setRange('ALL')
  if(index<0){setRows([]);setLabel('');return}
  setRows(results[index].rows);setLabel('Vista previa local · '+results[index].name)
 }
 async function select(selected:File[]){
  if(!selected.length||!consent||!isPlatformAdmin)return
  clear();const id=generation.current;setBusy(true)
  try{
   const results=await inspectTicketFiles(selected)
   if(id!==generation.current)return
   setFiles(results);const best=recommendFile(results);choose(results,best)
   if(best<0)setError('Ningún archivo contiene un listado de tickets reconocible. Revisa los resultados de cada archivo.')
  }catch(e){if(id===generation.current)setError(e instanceof Error?e.message:'No se pudieron analizar los archivos.')}
  finally{if(id===generation.current)setBusy(false)}
 }
 async function saveCloud(){
  if(!cloudEnabled||!hotel||!reviewed||uploading||saved||!reportAt||!tickets.length||result.invalid||result.duplicates||(scope==='ALL_OPEN'&&!fullConfirmed))return
  const date=new Date(reportAt)
  if(!Number.isFinite(date.getTime())||date.getTime()>Date.now()){setError('Introduce la fecha y hora reales de generación del informe.');return}
  if(!window.confirm('Guardar únicamente los campos operativos revisados en la base de datos del hotel seleccionado. ¿Continuar?'))return
  const id=generation.current
  setUploading(true);setError('')
  try{
   const r=await supabase.rpc('corporate_import_report',{target_hotel_id:hotel.id,report_at:date.toISOString(),report_scope:scope,records:tickets})
   if(id!==generation.current)return
   if(r.error){setError('No se guardó la importación: '+r.error.message);return}
   setSaved(true)
  }catch{if(id===generation.current)setError('No se pudo confirmar la importación. Comprueba el histórico antes de repetirla.')}
  finally{setUploading(false)}
 }
 if(!isPlatformAdmin)return <main className="p-6"><h1>Importación de tickets</h1><p>Acceso exclusivo de administración.</p><Link to="/">Volver</Link></main>
 return <main className="mx-auto max-w-[1500px] space-y-4 p-4">
  <header><Link className="underline" to="/">Volver a inicio</Link><h1 className="mt-3 text-2xl font-bold">Importación de tickets</h1><p>Administración · Vista previa local</p></header>
  <section className="rounded-xl border bg-white p-4 space-y-3">
   <p className="font-semibold">Lectura local de informes de mantenimiento.</p>
   <p>Usa únicamente informes de mantenimiento autorizados, sin información de huéspedes ni datos personales innecesarios. Los archivos originales se mantienen en memoria de esta página y se eliminan al salir o limpiar. El archivo .atomsvc no contiene necesariamente datos y nunca se abre su URL.</p>
   <label className="flex items-start gap-2"><input type="checkbox" checked={consent} disabled={uploading} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)clear()}}/> Confirmo que el informe está autorizado para este uso y no contiene datos de clientes. La lectura inicial se hace únicamente en este navegador.</label>
   <input ref={input} type="file" multiple accept=".csv,.xml,.xlsx,.xls,.atomsvc" className="hidden" disabled={!consent||busy||uploading} onChange={e=>void select(Array.from(e.target.files??[]))}/>
   <button type="button" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50" disabled={!consent||busy} onClick={()=>input.current?.click()}><span aria-hidden="true">＋</span> Seleccionar archivos (Excel, CSV, XML o fuente de datos)</button>
   <p className="text-sm text-slate-600">Puedes seleccionar los tres a la vez con Ctrl. El Excel .xlsx y CSV/XML se analizan en este navegador; .atomsvc se identifica sin abrir su conexión. Los .xls antiguos deben guardarse como .xlsx.</p>
   {files.length>0&&<div className="space-y-2 border-t pt-3"><h2 className="font-bold">Archivos seleccionados</h2>{files.map((f,i)=>{
    const info=summarizeReport(f.rows,{})
    return <article key={i} className={'rounded-lg border p-3 '+(chosen===i?'border-teal-700 bg-teal-50':'bg-white')}>
     <strong className="break-all">{f.name}</strong><p className="text-sm">{f.message}{f.kind==='data'?' · '+info.unique+' referencias únicas':''}</p>
     {f.kind==='data'&&<button type="button" className="mt-2 rounded border bg-white px-3 py-2" onClick={()=>choose(files,i)} disabled={chosen===i||uploading}>{chosen===i?'Archivo en vista previa':'Ver este archivo'}{i===recommendFile(files)?' · Recomendado':''}</button>}
    </article>
   })}<p className="text-sm text-slate-600">No se mezclan automáticamente informes con fechas o filtros distintos. Puedes comparar y elegir cualquiera de los que contienen tickets.</p></div>}
   {busy&&<p role="status">Analizando localmente…</p>}{error&&<p role="alert" className="text-red-700">{error}</p>}
  </section>
  {label&&<section className="space-y-3 rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between"><h2 className="text-lg font-bold">{label}</h2><button className="underline" disabled={uploading} onClick={clear}>Limpiar datos</button></div>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Filas',result.total],['Referencias únicas',result.unique],['Duplicados en archivo',result.duplicates],['Sin referencia',result.invalid]].map(([k,v])=><div key={k} className="rounded border p-3"><strong className="block text-xl">{v}</strong>{k}</div>)}</div>
   <h3 className="font-bold">Correspondencias de departamentos (solo en memoria)</h3>
   {result.unknown.map(sender=><label key={sender} className="block break-all">{sender}<select className="ml-2 rounded border p-2" value="" onChange={e=>{const d=e.target.value;if(d)setMapping(m=>({...m,[sender]:d}))}}><option value="">Selecciona un departamento</option>{departments.map(d=><option key={d}>{d}</option>)}</select></label>)}
   {Object.entries(mapping).map(([sender,department])=><label key={sender} className="block break-all">{sender}<select className="ml-2 rounded border p-2" value={department} onChange={e=>setMapping(m=>({...m,[sender]:e.target.value}))}>{departments.map(d=><option key={d}>{d}</option>)}</select></label>)}
   <h3 className="font-bold">Resumen por departamento</h3>{Object.entries(result.counts).map(([d,n])=><p key={d}>{d}: {n}</p>)}
   <section className="space-y-3 rounded-xl border p-4">
    <h3 className="font-bold">Sincronización con el taller</h3>
    {!cloudEnabled?<p className="rounded bg-amber-50 p-3 text-amber-900">Almacenamiento compartido deshabilitado. No se ha enviado el informe. La habilitación requiere autorización registrada para este hotel.</p>:saved?<p className="font-semibold text-teal-800">Importación guardada. <Link className="underline" to="/taller/tickets">Consultar tickets compartidos</Link></p>:<>
      <label className="block">Fecha y hora de generación del informe<input className="block rounded border p-2" type="datetime-local" value={reportAt} disabled={uploading} onChange={e=>{setReportAt(e.target.value);setReviewed(false)}}/></label>
      <label className="block">Alcance del informe<select className="block rounded border p-2" value={scope} disabled={uploading} onChange={e=>{setScope(e.target.value as 'PARTIAL'|'ALL_OPEN');setFullConfirmed(false);setReviewed(false)}}><option value="PARTIAL">Parcial / histórico / filtros aplicados</option><option value="ALL_OPEN">Completo: todos los tickets abiertos de este hotel</option></select></label>
      {scope==='ALL_OPEN'&&<label className="flex items-start gap-2"><input type="checkbox" checked={fullConfirmed} disabled={uploading} onChange={e=>setFullConfirmed(e.target.checked)}/>Confirmo que no hay filtros de fechas, departamentos ni ubicaciones, y que es el listado completo de abiertos. Los ausentes solo se marcarán para revisar su cierre.</label>}
      <label className="flex items-start gap-2"><input type="checkbox" checked={reviewed} disabled={uploading} onChange={e=>setReviewed(e.target.checked)}/>He revisado todos los registros que se guardarán, incluida la descripción y ubicación. No contienen nombres ni datos de huéspedes, contactos ni información personal innecesaria; el almacenamiento está autorizado.</label>
      {!!(result.invalid||result.duplicates)&&<p className="text-amber-800">Corrige referencias ausentes o duplicadas en el archivo antes de sincronizar. No se descartarán registros ambiguos automáticamente.</p>}
      <button className="rounded bg-teal-700 px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={!reviewed||uploading||!reportAt||!tickets.length||!!result.invalid||!!result.duplicates||(scope==='ALL_OPEN'&&!fullConfirmed)} onClick={()=>void saveCloud()}>{uploading?'Guardando…':'Guardar tickets en Arias Suite'}</button>
    </>}
   </section>
   <div className="border-t pt-4 space-y-3">
    <h3 className="text-lg font-bold">Listado de tickets · vista previa</h3><p className="text-sm text-slate-600">Se conserva el número original, la categoría, subcategoría y ubicación del informe. Los campos ausentes aparecen como —; no se inventan ubicaciones. Se omiten correos como origen y columnas de contacto, adjuntos y respuestas.</p>
    <div className="flex flex-wrap gap-2">{ranges.map(([key,title])=><button key={key} type="button" aria-pressed={range===key} className={'rounded border px-3 py-2 '+(range===key?'bg-teal-700 text-white':'bg-white')} onClick={()=>{setRange(key);setPage(0)}}>{title}</button>)}</div>
    {range!=='ALL'&&<div className="flex flex-wrap gap-3"><label>Fecha a filtrar <select className="block rounded border p-2" value={dateField} onChange={e=>{setDateField(e.target.value as 'date'|'changed');setPage(0)}}><option value="date">Creación</option><option value="changed">Último cambio</option></select></label>{range==='CUSTOM'?<><label>Desde <input type="date" className="block rounded border p-2" value={from} onChange={e=>{setFrom(e.target.value);setPage(0)}}/></label><label>Hasta <input type="date" className="block rounded border p-2" value={to} onChange={e=>{setTo(e.target.value);setPage(0)}}/></label></>:<label>Fecha de referencia <input type="date" className="block rounded border p-2" value={anchor} onChange={e=>{setAnchor(e.target.value);setPage(0)}}/></label>}</div>}
    <div className="flex flex-wrap gap-3"><label>Departamento<select className="block rounded border p-2" value={department} onChange={e=>{setDepartment(e.target.value);setPage(0)}}><option value="">Todos</option>{[...new Set(tickets.map(t=>t.department))].sort().map(d=><option key={d}>{d}</option>)}</select></label><label>Estado<select className="block rounded border p-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(0)}}><option value="">Todos</option>{[...new Set(tickets.map(t=>t.status))].sort().map(d=><option key={d}>{d}</option>)}</select></label></div>
    <p>{filtered.length} tickets de {tickets.length} · {start||'Inicio'} — {end||'Fin'}</p>
    {range!=='ALL'&&<p className="text-sm text-slate-600">{tickets.filter(t=>!t[dateField]).length} tickets sin fecha interpretable no se incluyen en el filtro.</p>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Num Ticket','Centro','Categoría','Sub Categoría','Ubicación','Fecha creación','Departamento de origen','TIC Descripción','Fecha último cambio','Estado','Criticidad','Fecha resolución'].map(h=><th key={h} className="border-b p-2">{h}</th>)}</tr></thead><tbody>{filtered.slice(currentPage*50,currentPage*50+50).map(t=><tr key={t.reference} className="border-b"><td className="p-2 font-medium">{t.reference}</td><td className="p-2">{t.center||'—'}</td><td className="p-2">{t.category||'—'}</td><td className="p-2">{t.subcategory||'—'}</td><td className="p-2">{t.location||'—'}</td><td className="p-2 whitespace-nowrap">{t.date||'—'}</td><td className="p-2">{t.department}</td><td className="min-w-[220px] whitespace-pre-wrap break-words p-2">{t.description||'—'}</td><td className="p-2 whitespace-nowrap">{t.changed||'—'}</td><td className="p-2">{t.status}</td><td className="p-2">{t.priority}</td><td className="p-2 whitespace-nowrap">{t.resolved||'—'}</td></tr>)}</tbody></table></div>
    <div className="flex flex-wrap items-center gap-2"><button className="rounded border px-3 py-2 disabled:opacity-40" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>Página {currentPage+1} de {pages}</span><button className="rounded border px-3 py-2 disabled:opacity-40" disabled={currentPage>=pages-1} onClick={()=>setPage(currentPage+1)}>Siguiente</button></div>
   </div>
  </section>}
 </main>
}
