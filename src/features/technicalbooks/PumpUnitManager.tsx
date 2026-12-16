import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { loadBookCatalog, locationPath } from './bookCatalog'
import { loadBookRecords } from './bookRepository'
import type { BookEntry } from './types'
import { addPeriod, hotelDay } from '../../shared/maintenance/preventiveSchedule'
import type { BookCatalog, CatalogUnit, CatalogAsset } from './bookCatalog'

const input='mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm'
const btn='rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold disabled:opacity-40'
const known:Record<string,[number,string]>={'RA-0035':[2,'Primario ACS -1'],'RA-0091':[4,'Clima calor -1'],'RA-0180':[2,'Secundario ACS -1'],'RA-0196':[4,'Clima frío -1'],'RA-0072':[2,'Jets piscina SPA'],'RA-0117':[2,'Bombas fecales -2'],'RA-0084':[3,'Grupo AFSCH'],'RA-0101':[1,'Bomba jockey']}
export function previewPumpUnits(catalog:BookCatalog):CatalogUnit[]{
  return catalog.assets.filter(a=>a.active&&a.location_id&&known[a.code]).flatMap(a=>{
    const existing=catalog.units.filter(u=>u.book_id==='bombas'&&u.equipment_id===a.id)
    if(existing.length)return existing
    const [qty,title]=known[a.code]
    return Array.from({length:qty},(_,i)=>({id:'preview:'+a.id+':'+(i+1),book_id:'bombas',code:a.code+'-'+(i+1),name:title+' · Bomba '+(i+1),equipment_id:a.id,location_id:a.location_id,active:true,verified:false,metadata:{ordinal:String(i+1),configuration:a.code==='RA-0035'?'gemela':'',paired_code:a.code==='RA-0035'?a.code+'-'+(2-i):''}}))
  })
}
type PlanLink={equipment_id:string;plan_id:string}
type Plan={id:string;code:string;periodicity_value:number;periodicity_unit:string}
const labelPeriod=(p:Plan)=>p.periodicity_unit==='MONTH'&&p.periodicity_value===6?'Semestral':p.periodicity_value+' '+({DAY:'día(s)',WEEK:'semana(s)',MONTH:'mes(es)',YEAR:'año(s)'}[p.periodicity_unit]||p.periodicity_unit)
export default function PumpUnitManager({hotelId,hotelName,preview=false}:{hotelId:string;hotelName:string;preview?:boolean}){
  const [catalog,setCatalog]=useState<BookCatalog>({locations:[],assets:[],units:[]})
  const [links,setLinks]=useState<PlanLink[]>([]),[plans,setPlans]=useState<Plan[]>([])
  const [records,setRecords]=useState<BookEntry[]>([])
  const [draft,setDraft]=useState<CatalogUnit|null>(null),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[allowed,setAllowed]=useState(false),[query,setQuery]=useState('')
  useEffect(()=>{let active=true;setLoading(true);setError('');setDraft(null)
    Promise.all([loadBookCatalog(hotelId),supabase.from('technical_book_plan_bindings').select('equipment_id,plan_id').eq('hotel_id',hotelId).eq('book_id','bombas'),supabase.from('maintenance_plans').select('id,code,periodicity_value,periodicity_unit').eq('hotel_id',hotelId).eq('active',true),supabase.rpc('has_hotel_permission',{target_hotel_id:hotelId,permission_code:'maintenance.update'}),loadBookRecords(hotelId,'bombas')]).then(([data,b,p,permission,history])=>{
      if(!active)return
      if(b.error||p.error)throw new Error(b.error?.message||p.error?.message)
      setCatalog(preview?{...data,units:[...data.units.filter(u=>u.book_id!=='bombas'),...previewPumpUnits(data),...data.units.filter(u=>u.book_id==='bombas'&&!data.assets.some(a=>known[a.code]&&a.id===u.equipment_id))]}:data)
      setLinks(b.data||[]);setPlans(p.data||[]);setRecords(history);setAllowed(preview||(!permission.error&&permission.data===true))
    }).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)})
    return()=>{active=false}
  },[hotelId,preview])
  const groups=catalog.assets.filter(a=>a.active&&/BOMBA|BOMBEO/i.test(a.name)&&!/CUADRO/i.test(a.name)).sort((a,b)=>a.code.localeCompare(b.code,'es',{numeric:true}))
  const units=catalog.units.filter(u=>u.book_id==='bombas')
  const period=(id:string)=>plans.filter(p=>links.some(l=>l.equipment_id===id&&l.plan_id===p.id)).map(p=>labelPeriod(p)+' · '+p.code).join(' / ')||'Sin plan vinculado'
  function inspection(u:CatalogUnit){
    const last=records.filter(r=>r.targetKey==='unit:'+u.id&&r.status==='FINAL').map(r=>r.date).sort().at(-1)
    if(!last)return 'Sin revisión registrada'
    const plan=plans.find(p=>links.some(l=>l.equipment_id===u.equipment_id&&l.plan_id===p.id))
    const next=plan?.periodicity_unit==='MONTH'&&plan.periodicity_value===6?addPeriod(last,{value:6,unit:'MONTH'}):null
    return 'Última: '+last.split('-').reverse().join('/')+(next?' · '+(next<=hotelDay()?'Pendiente desde ':'Próxima: ')+next.split('-').reverse().join('/'):'')
  }
  function add(a:CatalogAsset){
    const used=new Set(units.filter(u=>u.equipment_id===a.id).map(u=>u.code))
    let i=1;while(used.has(a.code+'-'+i))i++
    setDraft({id:'',book_id:'bombas',code:a.code+'-'+i,name:a.name.replace(/\s*\(\d+\)\s*$/,'')+' · Bomba '+i,equipment_id:a.id,location_id:a.location_id,active:true,verified:false,metadata:{ordinal:String(i)}})
  }
  async function save(){
    if(!draft||!allowed||busy)return
    if(!draft.name.trim()||!draft.location_id){setError('Indica la denominación y ubicación de la unidad.');return}
    const parent=groups.find(a=>a.id===draft.equipment_id)
    if(!parent){setError('Grupo no disponible.');return}
    if(draft.metadata.paired_code&&(draft.metadata.paired_code===draft.code||!units.some(u=>u.active&&u.equipment_id===draft.equipment_id&&u.code===draft.metadata.paired_code))){setError('Selecciona una bomba asociada válida del mismo grupo.');return}
    setBusy(true);setError('');setNotice('')
    try{
      if(preview){const next={...draft,id:draft.id||'preview:new:'+crypto.randomUUID()};setCatalog(old=>({...old,units:[...old.units.filter(u=>u.id!==next.id),next]}));setNotice('Cambio simulado en esta pantalla. No guardado en el hotel.')}
      else{
        const data={name:draft.name.trim(),location_id:draft.location_id,metadata:draft.metadata,active:draft.active,verified:draft.verified}
        const result=draft.id?await supabase.from('technical_book_units').update(data).eq('hotel_id',hotelId).eq('book_id','bombas').eq('id',draft.id).select('id').single():await supabase.from('technical_book_units').insert({...data,hotel_id:hotelId,book_id:'bombas',equipment_id:draft.equipment_id,source_key:'pump:'+draft.equipment_id+':'+draft.metadata.ordinal,code:draft.code}).select('id').single()
        if(result.error)throw new Error(result.error.message)
        setCatalog(await loadBookCatalog(hotelId));setNotice('Unidad guardada.')
      }
      setDraft(null)
    }catch(e){setError(e instanceof Error?e.message:'No se pudo guardar.')}finally{setBusy(false)}
  }
  const meta=(key:string,value:string)=>setDraft(d=>d?{...d,metadata:{...d.metadata,[key]:value}}:d)
  if(loading)return <p className="p-5">Cargando inventario de bombas…</p>
  return <main className="mx-auto max-w-6xl space-y-4 p-4 text-slate-900">
    <header className="rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><div><h1 className="text-xl font-bold">Identificación individual de bombas</h1><p className="text-sm text-slate-600">{hotelName}</p></div><Link className={btn} to={preview?'/maintenance/pam':'/registros-tecnicos/libros/bombas'}>{preview?'Volver al PAM':'Volver a revisión de bombas'}</Link></div>{preview&&<p className="mt-2 text-sm font-semibold text-amber-900">PRUEBAS · inventario real, unidades propuestas · cambios simulados sin guardar.</p>}<input className={input} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar código, bomba o planta"/></header>
    {error&&<p role="alert" className="rounded border bg-rose-50 p-3">{error}</p>}{notice&&<p role="status" className="rounded border bg-emerald-50 p-3">{notice}</p>}
    {draft&&<section className="rounded-xl border border-sky-300 bg-white p-4"><h2 className="font-bold">Ficha de identificación · {draft.code}</h2><div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="text-sm">Código interno permanente<input className={input} disabled value={draft.code}/></label>
      <label className="text-sm">Denominación<input className={input} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
      {([['physical_code','Código físico del hotel'],['manufacturer','Fabricante'],['model','Modelo'],['serial_number','Número de serie'],['bms_code','Referencia Sauter'],['hydraulic_role','Función hidráulica']] as const).map(([k,l])=><label key={k} className="text-sm">{l}<input className={input} value={draft.metadata[k]||''} onChange={e=>meta(k,e.target.value)} maxLength={150}/></label>)}
      <label className="text-sm">Configuración<select className={input} value={draft.metadata.configuration||''} onChange={e=>meta('configuration',e.target.value)}><option value="">Por comprobar</option><option value="gemela">Gemela</option><option value="individual">Individual</option><option value="grupo">Grupo</option></select></label>
      <label className="text-sm">Bomba asociada<select className={input} value={draft.metadata.paired_code||''} onChange={e=>meta('paired_code',e.target.value)}><option value="">Por comprobar</option>{units.filter(u=>u.equipment_id===draft.equipment_id&&u.active&&u.code!==draft.code).map(u=><option key={u.id}>{u.code}</option>)}</select></label>
      <label className="text-sm">Ubicación<select className={input} value={draft.location_id||''} onChange={e=>setDraft({...draft,location_id:e.target.value})}><option value="">Seleccionar</option>{catalog.locations.filter(l=>l.active).map(l=><option key={l.id} value={l.id}>{locationPath(catalog.locations,l.id)}</option>)}</select></label>
      <label className="text-sm">Periodicidad PAM<input className={input} disabled value={period(draft.equipment_id)}/></label>
      <label><input type="checkbox" checked={draft.verified} onChange={e=>setDraft({...draft,verified:e.target.checked})}/> Identificación física comprobada</label>
      <label><input type="checkbox" checked={draft.active} onChange={e=>setDraft({...draft,active:e.target.checked})}/> Unidad activa</label>
    </div><div className="mt-4 flex gap-2"><button type="button" className={btn+' border-sky-600 text-sky-900'} disabled={busy||!allowed} onClick={()=>void save()}>{preview?'Simular guardado':'Guardar identificación'}</button><button type="button" className={btn} onClick={()=>setDraft(null)}>Cancelar</button></div></section>}
    {groups.filter(a=>(a.code+' '+a.name+' '+a.plant+' '+units.filter(u=>u.equipment_id===a.id).map(u=>u.code+' '+u.metadata.physical_code).join(' ')).toLowerCase().includes(query.toLowerCase())).map(a=>{const children=units.filter(u=>u.equipment_id===a.id).sort((x,y)=>x.code.localeCompare(y.code,'es',{numeric:true}));return <section key={a.id} className="rounded-xl border bg-white p-4"><div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-bold">{a.code} · {a.name}</h2><p className="text-sm text-slate-600">{a.plant} · {a.location} · {period(a.id)}</p></div><button className={btn} disabled={!allowed} onClick={()=>add(a)}>Añadir bomba</button></div>{!children.length?<p className="mt-3 text-sm text-amber-900">Cantidad pendiente de comprobar. Añade las unidades según la instalación real.</p>:<div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-100"><tr>{['Código interno','Código físico','Unidad','Estado identificación','Revisión registrada','Acción'].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{children.map(u=><tr key={u.id} className="border-t"><td className="p-2 font-semibold">{u.code}</td><td className="p-2">{u.metadata.physical_code||'Por identificar'}</td><td className="p-2">{u.name}</td><td className="p-2">{!u.active?'Inactiva':u.verified?'Comprobada':'Por comprobar'}</td><td className="p-2">{inspection(u)}</td><td className="p-2"><div className="flex flex-wrap gap-2"><button className={btn} disabled={!allowed} onClick={()=>setDraft(structuredClone(u))}>Editar identificación</button>{!preview&&u.active&&<Link className={btn+' border-sky-600 text-sky-900'} to={'/registros-tecnicos/libros/bombas?unit='+encodeURIComponent(u.id)}>Realizar revisión</Link>}</div></td></tr>)}</tbody></table></div>}</section>})}
  </main>
}
