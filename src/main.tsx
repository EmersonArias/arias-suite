// PREVIEW-ONLY entry point. No auth provider, production router, Supabase or hotel data.
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Link, Route, Routes, Navigate, useLocation } from 'react-router-dom'
import { PamDashboard, PamErrorBoundary } from './features/maintenance/pages/PamDashboard'
import type { Dataset, Plan } from './features/maintenance/pages/PamDashboard'
import { hotelDay } from './shared/maintenance/preventiveSchedule'
import './index.css'

const hotel = { id: 'preview-only', name: 'Hotel Demostración · Datos ficticios' }
const dayOffset=(n:number)=>{const d=new Date();d.setDate(d.getDate()+n);return hotelDay(d)}
type Sample = {name:string;equipment:string;plant:string;place:string;unit:string;value:number;action:string;book?:string;company?:string}
const examples:Sample[]=[
  {name:'Preventivo diario',equipment:'Piscina de muestra',plant:'P-01',place:'Zona de aguas',unit:'DAY',value:1,action:'F',book:'pool'},
  {name:'Bombas',equipment:'Bomba de circulación',plant:'P-01',place:'Sala técnica',unit:'MONTH',value:6,action:'F',book:'bombas'},
  {name:'Cuadros eléctricos BT',equipment:'Cuadro de distribución',plant:'P00',place:'Sala eléctrica',unit:'YEAR',value:1,action:'F',book:'cuadros-bt'},
  {name:'Ascensores',equipment:'Ascensor de muestra',plant:'P00',place:'Vestíbulo',unit:'MONTH',value:1,action:'EXT',company:'Elevadores Ejemplo'},
  {name:'Calibraciones',equipment:'Sonda de temperatura',plant:'P03',place:'Sala de climatización',unit:'MONTH',value:3,action:'F',book:'calibraciones'},
  {name:'Climatizadores',equipment:'Unidad de tratamiento de aire',plant:'P05',place:'Cubierta',unit:'MONTH',value:6,action:'F',book:'climatizadores'},
  {name:'Campanas de extracción',equipment:'Campana de cocina',plant:'P01',place:'Cocina',unit:'YEAR',value:1,action:'EXT',company:'Extracciones Ejemplo'},
  {name:'Limpieza de filtros',equipment:'Unidad de ventilación',plant:'P04',place:'Pasillo',unit:'MONTH',value:3,action:'LF'},
  {name:'Autocontrol de legionela',equipment:'Circuito ACS de muestra',plant:'P-01',place:'Sala técnica',unit:'MONTH',value:1,action:'F',book:'legionella'},
  {name:'Luces de emergencia',equipment:'Luminaria de muestra',plant:'P07',place:'Escalera',unit:'MONTH',value:3,action:'F',book:'luces-emergencia'},
  {name:'Grupo electrógeno',equipment:'Generador de muestra',plant:'P-02',place:'Sala técnica',unit:'YEAR',value:1,action:'EXT'},
  {name:'Revisión general',equipment:'Puerta automática de muestra',plant:'P00',place:'Acceso',unit:'WEEK',value:1,action:'RG'},
]
async function loadSample(_hotelId:string):Promise<Dataset> {
  const year=Number(hotelDay().slice(0,4))
  const result:Dataset={plans:[],assets:[],jobs:[],bindings:[],links:[],executions:[],providers:[]}
  for(let i=0;i<48;i++){
    const e=examples[i%examples.length],id='sample-plan-'+i,assetId='sample-asset-'+i,n=String(i+1).padStart(3,'0')
    const p:Plan={id,apparatus_registry_id:assetId,code:'DEMO-PAM-'+n,name:e.name,maintenance_type:e.action==='EXT'?'EXTERNAL':'INTERNAL',external_company:e.company??null,provider_id:null,periodicity_value:e.value,periodicity_unit:e.unit,next_due_date:i%5===0?null:i%5===1?dayOffset(-4):i%5===2?dayOffset(0):dayOffset(7+i),start_date:year+'-01-01',booking_required:e.action==='EXT',schedule_notes:'Ejemplo inventado, no es una revisión real.'}
    result.plans.push(p)
    result.assets.push({id:assetId,source_id:i+1,code:'DEMO-'+n,name:e.equipment+' '+n,plant:e.plant,location:e.place,maintenance:e.company||'SSTT'})
    result.links.push({id:'link-'+i,maintenance_plan_id:id,mark_code:e.action,plan_year:year})
    if(e.book)result.bindings.push({plan_id:id,book_id:e.book})
    const slots=e.unit==='YEAR'?[i%12+1]:e.unit==='MONTH'&&e.value===6?[i%6+1,i%6+7]:e.unit==='MONTH'&&e.value===3?[1,4,7,10]:Array.from({length:12},(_,j)=>j+1)
    for(const m of slots){
      const times=e.unit==='DAY'?4:e.unit==='WEEK'?2:1
      for(let s=0;s<times;s++)result.jobs.push({id:id+'-'+m+'-'+s,maintenance_plan_id:id,scheduled_date:year+'-'+String(m).padStart(2,'0')+'-'+String(3+s*7).padStart(2,'0'),plan_year:year,month_number:m,week_slot:s+1,status:'PENDING'})
    }
    if(i%11===0)result.executions.push({id:'execution-'+i,maintenance_plan_id:id,scheduled_date:dayOffset(0),executed_at:dayOffset(0)+'T10:00:00+01:00',result:'COMPLETED'})
  }
  return result
}
function PamPreview(){return <PamErrorBoundary><PamDashboard hotel={hotel} loadDataset={loadSample} preview /></PamErrorBoundary>}
function PreviewUnavailable(){
  const path=useLocation().pathname
  return <main className="mx-auto max-w-2xl p-6 text-slate-900"><section className="rounded-2xl border bg-white p-5"><p className="text-sm font-bold text-amber-800">MUESTRA AISLADA · SIN DATOS REALES</p><h1 className="mt-2 text-xl font-bold">Este módulo todavía no está incluido en la muestra</h1><p className="mt-2 text-sm">La previsualización actual permite comprobar la interfaz del PAM. Los libros, detalles de los planes y operaciones reales no están conectados a ningún servidor.</p><p className="mt-3 break-all text-xs text-slate-500">{path}</p><Link to="/maintenance/pam" className="mt-4 inline-flex rounded-lg bg-sky-800 px-4 py-2 font-semibold text-white">Volver a la muestra del PAM</Link></section></main>
}
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter><Routes>
  <Route path="/" element={<Navigate to="/maintenance/pam" replace />} />
  <Route path="/maintenance" element={<Navigate to="/maintenance/pam" replace />} />
  <Route path="/maintenance/pam" element={<PamPreview />} />
  <Route path="/registros-tecnicos/libros/plan-anual" element={<PamPreview />} />
  <Route path="*" element={<PreviewUnavailable />} />
</Routes></BrowserRouter></React.StrictMode>)
