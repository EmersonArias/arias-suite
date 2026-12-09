import { useState,useRef } from 'react'
import { Link,useLocation } from 'react-router-dom'
import { Layers,ConciergeBell,BedDouble,ClipboardCheck,ShieldCheck,Briefcase,ChefHat,Waves,Building2,Printer,FolderOpen,RefreshCw } from 'lucide-react'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { inspectTicketFiles,recommendFile,summarizeReport,listTickets,dateBounds,departments,type DateRange,type ReportRow,type FilePreview } from '../ticketImportPreview'
const ranges: [DateRange,string][]=[['ALL','Todos'],['DAY','Día'],['WEEK','Semana'],['MONTH','Mes'],['YEAR','Año'],['CUSTOM','Intervalo']]
export default function TicketImportPreviewPage(){
 const {isPlatformAdmin}=useHotelScope()
 const workshop=useLocation().pathname==='/taller/tickets'
 const [search,setSearch]=useState('')
 const [priority,setPriority]=useState('')
 const [printAll,setPrintAll]=useState(false)
 const deptIcons:Record<string,typeof Layers>={'':Layers,'Recepción':ConciergeBell,'Pisos':BedDouble,'Supervisión de Pisos':ClipboardCheck,'Control de calidad':ShieldCheck,'Dirección':Briefcase,'Cocina':ChefHat,'Spa':Waves}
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
 const filtered=tickets.filter(t=>(!priority||t.priority===priority)&&(!search.trim()||[t.reference,t.category,t.subcategory,t.location,t.description].some(v=>v.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es'))))&&(!department||t.department===department)&&(!status||t.status===status)&&(range==='ALL'||(!!t[dateField]&&(!start||t[dateField]>=start)&&(!end||t[dateField]<=end))))
 const pages=Math.max(1,Math.ceil(filtered.length/25))
 const currentPage=Math.min(page,pages-1)
 function clear(){generation.current++;setSearch('');setPriority('');setPrintAll(false);setRows([]);setMapping({});setLabel('');setFiles([]);setChosen(-1);setError('');setBusy(false);setRange('ALL');setPage(0);setDepartment('');setStatus('');if(input.current)input.current.value=''}
 function choose(results:FilePreview[],index:number){
  setSearch('');setPriority('');setPrintAll(false);setChosen(index);setPage(0);setDepartment('');setStatus('');setRange('ALL')
  if(index<0){setRows([]);setLabel('');return}
  setRows(results[index].rows);setLabel(results[index].name)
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
 if(!isPlatformAdmin)return <main className="p-6"><h1>Importación de tickets</h1><p>Acceso exclusivo de administración.</p><Link to="/">Volver</Link></main>
 return <main className="mx-auto max-w-[1500px] space-y-4 p-4">
  <header className="flex flex-wrap items-center justify-between gap-2 print:hidden"><Link className="rounded border bg-white px-3 py-2" to={workshop?'/taller':'/'}>{workshop?'Volver al taller':'Volver a inicio'}</Link><h1 className="text-2xl font-bold">{workshop?'Tickets del hotel':'Importación de tickets'}</h1><span className="text-sm text-slate-600">Lectura local</span></header>
  <section className="rounded-xl border bg-white p-4 space-y-3 print:hidden">
   <p className="font-semibold">Cargar informe del hotel</p>
   <p>Selecciona un informe autorizado, sin información personal innecesaria. El archivo se lee únicamente en este navegador; no se envía al servidor. En el TPV puedes seleccionar el informe desde una carpeta compartida del hotel si ya tienes acceso autorizado.</p>
   <label className="flex items-start gap-2"><input type="checkbox" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)clear()}}/> Confirmo que puedo consultar este informe en este dispositivo y que no contiene datos personales innecesarios.</label>
   <input ref={input} type="file" multiple accept=".csv,.xml,.xlsx,.xls,.atomsvc" className="hidden" disabled={!consent||busy} onChange={e=>void select(Array.from(e.target.files??[]))}/>
   <button type="button" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50" disabled={!consent||busy} onClick={()=>input.current?.click()}><FolderOpen size={20} aria-hidden="true"/> Cargar tickets (Excel, CSV o XML)</button>
   <p className="text-sm text-slate-600">Puedes seleccionar los tres a la vez con Ctrl. El Excel .xlsx y CSV/XML se analizan en este navegador; .atomsvc se identifica sin abrir su conexión. Los .xls antiguos deben guardarse como .xlsx.</p>
   {files.length>0&&<details className="space-y-2 border-t pt-3"><summary className="cursor-pointer font-semibold">Informes seleccionados ({files.length})</summary><div><h2 className="font-bold">Archivos seleccionados</h2>{files.map((f,i)=>{
    const info=summarizeReport(f.rows,{})
    return <article key={i} className={'rounded-lg border p-3 '+(chosen===i?'border-teal-700 bg-teal-50':'bg-white')}>
     <strong className="break-all">{f.name}</strong><p className="text-sm">{f.message}{f.kind==='data'?' · '+info.unique+' referencias únicas':''}</p>
     {f.kind==='data'&&<button type="button" className="mt-2 rounded border bg-white px-3 py-2" onClick={()=>choose(files,i)} disabled={chosen===i}>{chosen===i?'Archivo en vista previa':'Ver este archivo'}{i===recommendFile(files)?' · Recomendado':''}</button>}
    </article>
   })}<p className="text-sm text-slate-600">No se mezclan automáticamente informes con fechas o filtros distintos. Puedes comparar y elegir cualquiera de los que contienen tickets.</p></div></details>}
   {busy&&<p role="status">Analizando localmente…</p>}{error&&<p role="alert" className="text-red-700">{error}</p>}
  </section>
  {label&&<section className="space-y-3 rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between gap-2 print:hidden"><h2 className="text-lg font-bold">{label}</h2><div className="flex gap-2"><button className="inline-flex items-center gap-2 rounded border px-3 py-2" onClick={()=>input.current?.click()}><RefreshCw size={17}/> Cargar otro informe</button><button className="rounded border px-3 py-2" onClick={clear}>Limpiar datos</button></div></div>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:hidden">{[['Filas',result.total],['Referencias únicas',result.unique],['Duplicados en archivo',result.duplicates],['Sin referencia',result.invalid]].map(([k,v])=><div key={k} className="rounded border p-3"><strong className="block text-xl">{v}</strong>{k}</div>)}</div>
   <details className="print:hidden"><summary className="cursor-pointer font-semibold">Revisar correspondencias de departamentos</summary>
   {result.unknown.map(sender=><label key={sender} className="block break-all">{sender}<select className="ml-2 rounded border p-2" value="" onChange={e=>{const d=e.target.value;if(d)setMapping(m=>({...m,[sender]:d}))}}><option value="">Selecciona un departamento</option>{departments.map(d=><option key={d}>{d}</option>)}</select></label>)}
   {Object.entries(mapping).map(([sender,department])=><label key={sender} className="block break-all">{sender}<select className="ml-2 rounded border p-2" value={department} onChange={e=>setMapping(m=>({...m,[sender]:e.target.value}))}>{departments.map(d=><option key={d}>{d}</option>)}</select></label>)}
   </details>
   <div className="flex flex-wrap items-center gap-2 print:hidden"><button type="button" disabled className="rounded bg-slate-200 px-4 py-2 text-slate-600">Guardar tickets en Arias Suite (nube)</button><span className="text-sm text-slate-600">Pendiente de autorización para almacenamiento externo. La consulta local está disponible.</span></div>
   <div className="border-t pt-4 space-y-3">
    <h3 className="text-lg font-bold">Listado de tickets</h3><div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 print:hidden">{['',...new Set(tickets.map(t=>t.department).sort())].map(d=>{const Icon=deptIcons[d]??Building2;return <button key={d} aria-pressed={department===d} className={'flex min-h-14 items-center justify-center gap-2 rounded-lg border p-2 text-sm '+(department===d?'bg-teal-700 text-white':'bg-white')} onClick={()=>{setDepartment(d);setPage(0)}}><Icon size={18}/><span>{d||'Todos'}<small className="block">{d?result.counts[d]??0:tickets.length}</small></span></button>})}</div>
    <div className="flex flex-wrap gap-2 print:hidden">{ranges.map(([key,title])=><button key={key} type="button" aria-pressed={range===key} className={'rounded border px-3 py-2 '+(range===key?'bg-teal-700 text-white':'bg-white')} onClick={()=>{setRange(key);setPage(0)}}>{title}</button>)}</div>
    {range!=='ALL'&&<div className="flex flex-wrap gap-3 print:hidden"><label>Fecha a filtrar <select className="block rounded border p-2" value={dateField} onChange={e=>{setDateField(e.target.value as 'date'|'changed');setPage(0)}}><option value="date">Creación</option><option value="changed">Último cambio</option></select></label>{range==='CUSTOM'?<><label>Desde <input type="date" className="block rounded border p-2" value={from} onChange={e=>{setFrom(e.target.value);setPage(0)}}/></label><label>Hasta <input type="date" className="block rounded border p-2" value={to} onChange={e=>{setTo(e.target.value);setPage(0)}}/></label></>:<label>{range==='YEAR'?'Fecha del año a consultar':'Fecha de referencia'} <input type="date" className="block rounded border p-2" value={anchor} onChange={e=>{setAnchor(e.target.value);setPage(0)}}/></label>}</div>}
    <div className="flex flex-wrap gap-2 print:hidden">{['',...new Set(tickets.map(t=>t.status).sort())].map(s=><button key={s} aria-pressed={status===s} className={'rounded border px-3 py-2 '+(status===s?'bg-teal-700 text-white':'bg-white')} onClick={()=>{setStatus(s);setPage(0)}}>{s||'Todos los estados'}</button>)}</div>
    <div className="flex flex-wrap gap-2 print:hidden"><input aria-label="Buscar ticket" placeholder="Referencia, habitación o avería" className="min-w-[220px] rounded border p-2" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/><select aria-label="Criticidad" className="rounded border p-2" value={priority} onChange={e=>{setPriority(e.target.value);setPage(0)}}><option value="">Todas las prioridades</option>{[...new Set(tickets.map(t=>t.priority).sort())].map(p=><option key={p}>{p}</option>)}</select><button className="inline-flex items-center gap-2 rounded border bg-white px-3 py-2" disabled={!filtered.length||printAll} onClick={()=>{setPrintAll(true);setTimeout(()=>{window.print();setPrintAll(false)},150)}}><Printer size={18}/>Imprimir selección / PDF</button></div>
    <p>{department||'Todos los departamentos'} · {status||'Todos los estados'} · {priority||'Todas las prioridades'}</p>
    <p>{filtered.length} tickets de {tickets.length} · {start||'Inicio'} — {end||'Fin'}</p>
    {range!=='ALL'&&<p className="text-sm text-slate-600">{tickets.filter(t=>!t[dateField]).length} tickets sin fecha interpretable no se incluyen en el filtro.</p>}
    <div className="max-h-[55vh] overflow-auto print:max-h-none print:overflow-visible"><table className="w-full text-left text-sm"><thead className="sticky top-0 bg-slate-100 print:static"><tr>{['Num Ticket','Centro','Categoría','Sub Categoría','Ubicación','Fecha creación','Departamento de origen','TIC Descripción','Fecha último cambio','Estado','Criticidad','Fecha resolución'].map(h=><th key={h} className="border-b p-2">{h}</th>)}</tr></thead><tbody>{(printAll?filtered:filtered.slice(currentPage*25,currentPage*25+25)).map(t=><tr key={t.reference} className="border-b"><td className="p-2 font-medium">{t.reference}</td><td className="p-2">{t.center||'—'}</td><td className="p-2">{t.category||'—'}</td><td className="p-2">{t.subcategory||'—'}</td><td className="p-2">{t.location||'—'}</td><td className="p-2 whitespace-nowrap">{t.date||'—'}</td><td className="p-2">{t.department}</td><td className="min-w-[220px] whitespace-pre-wrap break-words p-2">{t.description||'—'}</td><td className="p-2 whitespace-nowrap">{t.changed||'—'}</td><td className="p-2">{t.status}</td><td className="p-2">{t.priority}</td><td className="p-2 whitespace-nowrap">{t.resolved||'—'}</td></tr>)}</tbody></table></div>
    <div className="flex flex-wrap items-center gap-2 print:hidden"><button className="rounded border px-3 py-2 disabled:opacity-40" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Anterior</button><span>Página {currentPage+1} de {pages}</span><button className="rounded border px-3 py-2 disabled:opacity-40" disabled={currentPage>=pages-1} onClick={()=>setPage(currentPage+1)}>Siguiente</button></div>
   </div>
  </section>}
 </main>
}
