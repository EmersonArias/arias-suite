import { useState,useRef } from 'react'
import { Link } from 'react-router-dom'
import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { demoTicketCsv,parseTicketCsv,readTicketPreview,summarizeReport,type ReportRow } from '../ticketImportPreview'
const departments=['Pisos','Recepción','Dirección','Restauración','Spa','Mantenimiento','Otros']
export default function TicketImportPreviewPage(){
 const {isPlatformAdmin}=useHotelScope()
 const [consent,setConsent]=useState(false)
 const [rows,setRows]=useState<ReportRow[]>([])
 const [mapping,setMapping]=useState<Record<string,string>>({})
 const [label,setLabel]=useState('')
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const generation=useRef(0)
 const input=useRef<HTMLInputElement>(null)
 const result=summarizeReport(rows,mapping)
 function clear(){generation.current++;setRows([]);setMapping({});setLabel('');setError('');setBusy(false);if(input.current)input.current.value=''}
 function demo(){clear();setRows(parseTicketCsv(demoTicketCsv));setLabel('Datos ficticios');setMapping({'pisos@example.invalid':'Pisos','recepcion@example.invalid':'Recepción'})}
 async function select(file:File|undefined){
  if(!file||!consent||!isPlatformAdmin)return
  clear();const id=generation.current;setBusy(true)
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
   <label className="flex items-start gap-2"><input type="checkbox" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)clear()}}/> Confirmo que el archivo es ficticio o está autorizado y anonimizado.</label>
   <label className="block rounded border border-dashed p-4"><span className="block font-medium">Seleccionar archivo local (CSV o XML de datos)</span><input ref={input} type="file" accept=".csv,.xml,.atomsvc" disabled={!consent||busy} onChange={e=>void select(e.target.files?.[0])}/></label>
   {busy&&<p role="status">Analizando localmente…</p>}{error&&<p role="alert" className="text-red-700">{error}</p>}
  </section>
  {label&&<section className="space-y-3 rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between"><h2 className="text-lg font-bold">{label}</h2><button className="underline" onClick={clear}>Limpiar datos</button></div>
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Filas',result.total],['Referencias únicas',result.unique],['Duplicados en archivo',result.duplicates],['Sin referencia',result.invalid]].map(([k,v])=><div key={k} className="rounded border p-3"><strong className="block text-xl">{v}</strong>{k}</div>)}</div>
   <h3 className="font-bold">Correspondencias de departamentos (solo en memoria)</h3>
   {result.unknown.map(sender=><label key={sender} className="block break-all">{sender}<select className="ml-2 rounded border p-2" value="" onChange={e=>{const d=e.target.value;if(d)setMapping(m=>({...m,[sender]:d}))}}><option value="">Selecciona un departamento</option>{departments.map(d=><option key={d}>{d}</option>)}</select></label>)}
   {Object.entries(mapping).map(([sender,department])=><label key={sender} className="block break-all">{sender}<select className="ml-2 rounded border p-2" value={department} onChange={e=>setMapping(m=>({...m,[sender]:e.target.value}))}>{departments.map(d=><option key={d}>{d}</option>)}</select></label>)}
   <h3 className="font-bold">Resumen por departamento</h3>{Object.entries(result.counts).map(([d,n])=><p key={d}>{d}: {n}</p>)}
   <p className="rounded bg-amber-50 p-3 text-amber-900">Importación a la base de datos desactivada. No se han enviado datos al servidor.</p>
  </section>}
 </main>
}
