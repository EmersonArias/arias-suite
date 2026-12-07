import {useEffect,useRef,useState} from 'react'
import {supabase} from '../../../lib/supabase'
import WorkshopColorIcon from './WorkshopColorIcon'
import {normalizeWorkshopModules,workshopModules,workshopTiles,workshopGridClass,type WorkshopModuleId} from '../workshopModules'
const action='min-h-12 rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold disabled:opacity-50'
export default function WorkshopModuleSetup({hotelId,hotelName}:{hotelId:string;hotelName:string}){
 const [saved,setSaved]=useState<WorkshopModuleId[]>([]),[draft,setDraft]=useState<WorkshopModuleId[]>([])
 const [ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reload,setReload]=useState(0)
 const mounted=useRef(false),lock=useRef(false)
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[])
 useEffect(()=>{let active=true;setReady(false);setError('');setNotice('')
  void supabase.rpc('workshop_terminal_get_modules',{target_hotel_id:hotelId}).then(r=>{
   if(!active)return
   if(r.error){setError('Configuración del TPV aún no disponible o sin permiso.');return}
   try{const x=normalizeWorkshopModules(r.data);setSaved(x);setDraft(x);setReady(true)}catch{setError('No se pudo interpretar la configuración.')}
  },()=>{if(active)setError('No se pudo conectar. Reintenta.')})
  return()=>{active=false}
 },[hotelId,reload])
 const dirty=JSON.stringify(saved)!==JSON.stringify(draft)
 function toggle(id:WorkshopModuleId){setNotice('');setDraft(old=>normalizeWorkshopModules(old.includes(id)?old.filter(x=>x!==id):[...old,id]))}
 async function save(){if(!ready||!dirty||lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('')
  try{const r=await supabase.rpc('workshop_terminal_set_modules',{target_hotel_id:hotelId,enabled_modules:draft,expected_modules:saved})
   if(r.error)throw Error(r.error.code==='40001'?'Otro administrador cambió los módulos. Recarga antes de guardar.':'No se confirmó el guardado. No se aplicará ningún cambio local.')
   const next=normalizeWorkshopModules(r.data);if(mounted.current){setSaved(next);setDraft(next);setNotice('Configuración guardada. El TPV la consultará automáticamente.')}
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:'No se pudo guardar.')}
  finally{lock.current=false;if(mounted.current)setBusy(false)}
 }
 const tiles=workshopTiles(draft)
 return <section data-workshop-update-hold={dirty||busy?'true':undefined} className="space-y-4 rounded-xl border border-teal-300 bg-white p-4">
 <h2 className="text-xl font-bold text-teal-900">Configurar módulos del TPV</h2><p className="text-sm">{hotelName} · Los módulos comienzan desactivados. Activa únicamente los que necesite el taller. No modifica los accesos normales de administración.</p>
 {error&&<p role="alert" className="rounded bg-red-50 p-3 text-red-800">{error}</p>}
 {notice&&<p role="status" className="rounded bg-teal-50 p-3">{notice}</p>}
 {!ready?<button className={action} onClick={()=>setReload(n=>n+1)}>Consultar configuración</button>:<>
 <div className="grid gap-2 sm:grid-cols-2">{workshopModules.map(m=><label key={m.id} className="flex min-h-16 cursor-pointer items-center justify-between gap-3 rounded-lg border p-3"><span><strong>{m.name}</strong><small className="block text-slate-600">{m.description}</small></span><input type="checkbox" className="h-7 w-7 shrink-0 accent-teal-700" checked={draft.includes(m.id)} disabled={busy} onChange={()=>toggle(m.id)}/></label>)}</div>
 <div className="flex flex-wrap gap-2"><button className={action} disabled={busy||draft.length===0} onClick={()=>setDraft([])}>Desactivar todos</button><button className={action} disabled={busy||!dirty} onClick={()=>setDraft(saved)}>Cancelar cambios</button><button className={action+' bg-teal-700 text-white'} disabled={busy||!dirty} onClick={()=>void save()}>{busy?'Guardando…':'Guardar configuración'}</button></div>
 <p className="text-sm">{draft.length} de {workshopModules.length} módulos seleccionados · {dirty?'Cambios sin guardar':'Configuración guardada'}</p>
 <div className="rounded-lg border bg-slate-100 p-3"><h3 className="mb-3 font-semibold">Vista previa del TPV</h3>{draft.includes('TEAM')&&<p className="mb-3 rounded border bg-white p-3 text-center">Equipo y turnos de hoy</p>}{tiles.length===0?<p className="rounded border bg-white p-4 text-center">{draft.length?'Sin accesos adicionales.':'Ningún módulo activo.'}</p>:<div className={'grid gap-2 '+workshopGridClass(tiles.length)}>{tiles.map(m=><div key={m.id} className="flex min-w-0 flex-col items-center justify-center rounded-lg border bg-white p-2 text-center"><WorkshopColorIcon name={m.icon}/><strong className="break-words text-sm">{m.name}</strong></div>)}</div>}</div>
 </>}
 </section>
}
