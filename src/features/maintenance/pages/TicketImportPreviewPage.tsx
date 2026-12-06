import { useState,useRef } from 'react'
import { Link } from 'react-router-dom'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { demoTicketCsv,parseTicketCsv,readTicketPreview,summarizeReport,listTickets,dateBounds,departments,type DateRange,type ReportRow } from '../ticketImportPreview'
const ranges: [DateRange,string][]=[['ALL','Todos'],['DAY','Día'],['WEEK','Semana'],['MONTH','Mes'],['CUSTOM','Intervalo']]
export default function TicketImportPreviewPage(){
 const {isPlatformAdmin}=useHotelScope()
 const [consent,setConsent]=useState(false)
 const [rows,setRows]=useState<ReportRow[]>([])
 const [mapping,setMapping]=useState<Record<string,string>>({})
 const [label,setLabel]=useState('')
 const [selectedFile,setSelectedFile]=useState('')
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
 function clear(){generation.current++;setRows([]);setMapping({});setLabel('');setSelectedFile('');setError('');setBusy(false);setRange('ALL');setPage(0);setDepartment('');setStatus('');if(input.current)input.current.value=''}
 function demo(){clear();setRows(parseTicketCsv(demoTicketCsv));setLabel('Datos ficticios');setAnchor('2026-12-06')}
 async function select(file:File|undefined){
  if(!file||!consent||!isPlatformAdmin)return
  clear();setSelectedFile(file.name);const id=generation.current;setBusy(true)
  try{const parsed=await readTicketPreview(file);if(id!==generation.current)return;setRows(parsed);setLabel('Archivo local de prueba')}
  catch(e){if(id===generation.current)setError(e instanceof Error?e.message:'No se pudo analizar el archivo.')}
  finally{if(id===generation.current)setBusy(false)}
 }
 if(!isPlatformAdmin)return <main className="p-6"><h1>Importación de tickets</h1><p>Acceso exclusivo de administración.</p><Link to="/">Volver</Link></main>
 return <main className="mx-auto max-w-4xl space-y-4 p-4">
  <header><Link className="underline" to="/">Volver a inicio</Link><h1 className="mt-3 text-2xl font-bold">Importación de tickets</h1><p>Administración · Vista previa local</p></header>
  <section className="rounded-xl border bg-white p-4 space-y-3">
   <p className="font-semibold">Modo de prueba: no se almacenan ni sincronizan tickets.</p>
   <p>Usa únicamente archivos ficticios o autorizados y anonimizados. Los datos se mantienen en memoria de esta página y se eliminan al salir o limpiar. El archivo .atomsvc no contiene necesariamente datos y nunca se abre su URL.</p>
   <button type="button" className="rounded border px-4 py-2" onClick={demo}>Probar con datos ficticios</button>
   <label className="flex items-start gap-2"><input type="checkbox" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)clear()}}/> Confirmo que usaré datos de prueba o un archivo autorizado y anonimizado. La lectura se hace en este navegador; no se guardan ni se envían tickets.</label>
   <label className="block rounded border border-dashed p-4"><span className="block font-medium">Abrir archivo local (CSV o XML con datos)</span><input ref={input} type="file" accept=".csv,.xml" disabled={!consent||busy} onChange={e=>void select(e.target.files?.[0])}/></label>
   {selectedFile&&<p className="text-sm">Archivo seleccionado: {selectedFile}</p>}
   <p className="text-sm text-slate-600">Excel: exporta el informe en CSV. La fuente .atomsvc no contiene los registros.</p>
   {busy&&<p role="status">Analizando localmente…</p>}{error&&<p role="alert" className="text-red-700">{error}</p>}
  </section>
  {label&&<section className="space-y-3 rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between"><h2 className="text-lg font-bold">{label}</h2><button className="underline" onClick={clear}>Limpiar datos</button></div>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Filas',result.total],['Referencias únicas',result.unique],['Duplicados en archivo',result.duplicates],['Sin referencia',result.invalid]].map(([k,v])=><div key={k} className="rounded border p-3"><strong className="block text-xl">{v}</strong>{k}</div>)}</div>
   <h3 className="font-bold">Correspondencias de departamentos (solo en memoria)</h3>
   {result.unknown.map(sender=><label key={sender} className="block break-all">{sender}<select className="ml-2 rounded border p-2" value="" onChange={e=>{const d=e.target.value;if(d)setMapping(m=>({...m,[sender]:d}))}}><option value="">Selecciona un departamento</option>{departments.map(d=><option key={d}>{d}</option>)}</select></label>)}
   {Object.entries(mapping).map(([sender,department])=><label key={sender} className="block break-all">{sender}<select className="ml-2 rounded border p-2" value={department} onChange={e=>setMapping(m=>({...m,[sender]:e.target.value}))}>{departments.map(d=><option key={d}>{d}</option>)}</select></label>)}
   <h3 className="font-bold">Resumen por departamento</h3>{Object.entries(result.counts).map(([d,n])=><p key={d}>{d}: {n}</p>)}
   <p className="rounded bg-amber-50 p-3 text-amber-900">Importación a la base de datos desactivada. No se han enviado datos del informe al servidor.</p>
   <div className="border-t pt-4 space-y-3">
    <h3 className="text-lg font-bold">Listado de tickets · vista previa</h3>
    <div className="flex flex-wrap gap-2">{ranges.map(([key,title])=><button key={key} type="button" aria-pressed={range===key} className={'rounded border px-3 py-2 '+(range===key?'bg-teal-700 text-white':'bg-white')} onClick={()=>{setRange(key);setPage(0)}}>{title}</button>)}</div>
    {range!=='ALL'&&<div className="flex flex-wrap gap-3"><label>Fecha a filtrar <select className="block rounded border p-2" value={dateField} onChange={e=>{setDateField(e.target.value as 'date'|'changed');setPage(0)}}><option value="date">Creación</option><option value="changed">Último cambio</option></select></label>{range==='CUSTOM'?<><label>Desde <input type="date" className="block rounded border p-2" value={from} onChange={e=>{setFrom(e.target.value);setPage(0)}}/></label><label>Hasta <input type="date" className="block rounded border p-2" value={to} onChange={e=>{setTo(e.target.value);setPage(0)}}/></label></>:<label>Fecha de referencia <input type="date" className="block rounded border p-2" value={anchor} onChange={e=>{setAnchor(e.target.value);setPage(0)}}/></label>}</div>}
    <div className="flex flex-wrap gap-3"><label>Departamento<select className="block rounded border p-2" value={department} onChange={e=>{setDepartment(e.target.value);setPage(0)}}><option value="">Todos</option>{[...new Set(tickets.map(t=>t.department))].sort().map(d=><option key={d}>{d}</option>)}</select></label><label>Estado<select className="block rounded border p-2" value={status} onChange={e=>{setStatus(e.target.value);setPage(0)}}><option value="">Todos</option>{[...new Set(tickets.map(t=>t.status))].sort().map(d=><option key={d}>{d}</option>)}</select></label></div>
    <p>{filtered.length} tickets de {tickets.length} · {start||'Inicio'} — {end||'Fin'}</p>
    {range!=='ALL'&&<p className="text-sm text-slate-600">{tickets.filter(t=>!t[dateField]).length} tickets sin fecha interpretable no se incluyen en el filtro.</p>}
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['Referencia','Creación','Categoría','Subcategoría','Departamento','Estado','Criticidad'].map(h=><th key={h} className="border-b p-2">{h}</th>)}</tr></thead><tbody>{filtered.slice(currentPage*50,currentPage*50+50).map(t=><tr key={t.reference} className="border-b"><td className="p-2 font-medium">{t.reference}</td><td className="p-2">{t.date||'—'}</td><td className="p-2">{t.category}</td><td className="p-2">{t.subcategory}</td><td className="p-2">{t.department}</td><td className="p-2">{t.status}</td><td className="p-2">{t.priority}</td></tr>)}</tbody></table></div>
    <div className="flex flex-wrap items-center gap-2"><button className="rounded border px-3 py-2 disabled:opacity-40" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>Página {currentPage+1} de {pages}</span><button className="rounded border px-3 py-2 disabled:opacity-40" disabled={currentPage>=pages-1} onClick={()=>setPage(currentPage+1)}>Siguiente</button></div>
   </div>
  </section>}
 </main>
}
