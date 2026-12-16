import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { supabase } from '../../../lib/supabase'
import { PamDashboard, PamErrorBoundary } from './PamDashboard'
import type { Plan, Asset, Job, Execution, Binding, SourceLink, Provider, Dataset, PamCount } from './PamDashboard'
import { hotelDay } from '../../../shared/maintenance/preventiveSchedule'
import type { WaterSampleSummary } from '../../waterquality/waterBooks'

type QueryPage<T> = { data: T[] | null; error: {message:string} | null }
async function pages<T>(get:(from:number,to:number)=>PromiseLike<QueryPage<T>>) {
  const all:T[]=[]
  for(let offset=0;;offset+=500){const r=await get(offset,offset+499);if(r.error)throw new Error(r.error.message);const rows=r.data||[];all.push(...rows);if(rows.length<500)return all}
}
export async function load(hotelId:string,frequency='Diario',today=hotelDay()):Promise<Dataset> {
  const criteria:Record<string,[string,number]>={'Diario':['DAY',1],'Semanal':['WEEK',1],'Quincenal':['WEEK',2],'Mensual':['MONTH',1],'Bimensual':['MONTH',2],'Trimestral':['MONTH',3],'Semestral':['MONTH',6],'Anual':['YEAR',1]}
  const period=criteria[frequency]
  const plans=await pages<Plan>((a,b)=>{
    let q=supabase.from('maintenance_plans').select('id,apparatus_registry_id,code,name,maintenance_type,external_company,provider_id,periodicity_value,periodicity_unit,next_due_date,start_date,booking_required,schedule_notes').eq('hotel_id',hotelId).eq('active',true)
    if(period)q=q.eq('periodicity_unit',period[0]).eq('periodicity_value',period[1])
    else if(frequency==='Según necesidad')q=q.eq('periodicity_unit','VARIABLE')
    return q.order('id').range(a,b)
  })
  const selected=frequency==='Otra / sin definir'?plans.filter(p=>p.periodicity_unit!=='VARIABLE'&&!Object.values(criteria).some(([u,v])=>p.periodicity_unit===u&&p.periodicity_value===v)):plans
  const ids=selected.map(p=>p.id),assetIds=[...new Set(selected.flatMap(p=>p.apparatus_registry_id?[p.apparatus_registry_id]:[]))],providerIds=[...new Set(selected.flatMap(p=>p.provider_id?[p.provider_id]:[]))]
  const chunks=(values:string[])=>Array.from({length:Math.ceil(values.length/75)},(_,i)=>values.slice(i*75,i*75+75))
  const collect=async<T,>(values:string[],fetch:(part:string[],a:number,b:number)=>PromiseLike<QueryPage<T>>)=> (await Promise.all(chunks(values).map(part=>pages<T>((a,b)=>fetch(part,a,b))))).flat()
  const [assets,jobs,bindings,executions,links,providers]=await Promise.all([
    collect<Asset>(assetIds,(part,a,b)=>supabase.from('apparatus_registry').select('id,source_id,code,name,plant,location,maintenance').eq('hotel_id',hotelId).in('id',part).order('id').range(a,b)),
    collect<Job>(ids,(part,a,b)=>supabase.from('maintenance_scheduled_jobs').select('id,maintenance_plan_id,scheduled_date,plan_year,month_number,week_slot,status').eq('hotel_id',hotelId).in('maintenance_plan_id',part).order('id').range(a,b)),
    collect<Binding>(ids,(part,a,b)=>supabase.from('technical_book_plan_bindings').select('plan_id,book_id').eq('hotel_id',hotelId).in('plan_id',part).order('plan_id').order('book_id').range(a,b)),
    collect<Execution>(ids,(part,a,b)=>supabase.from('maintenance_executions').select('id,maintenance_plan_id,scheduled_date,executed_at,result').in('maintenance_plan_id',part).order('id').range(a,b)),
    collect<SourceLink>(ids,(part,a,b)=>supabase.from('pam_maintenance_plan_links').select('id,maintenance_plan_id,mark_code,plan_year').in('maintenance_plan_id',part).order('id').range(a,b)),
    collect<Provider>(providerIds,(part,a,b)=>supabase.from('providers').select('id,trade_name,legal_name').in('id',part).order('id').range(a,b))
  ])
  const water=frequency==='Diario'||frequency==='ALL'?await pages<WaterSampleSummary>((a,b)=>supabase.from('technical_book_records').select('book_id,date:payload->>date,time:payload->>time,status:payload->>status').eq('hotel_id',hotelId).in('book_id',['pool','spa']).eq('payload->>date',today).order('id').range(a,b)).then(records=>({records,error:''})).catch((e:unknown)=>({records:[] as WaterSampleSummary[],error:e instanceof Error?e.message:'No se pudieron consultar las muestras'})):undefined
  return {plans:selected,assets,jobs,bindings,executions,links,providers,water}
}

export async function loadCounts(hotelId:string):Promise<PamCount[]> {
 const rows=await pages<Pick<Plan,'id'|'periodicity_unit'|'periodicity_value'>>((a,b)=>supabase.from('maintenance_plans').select('id,periodicity_unit,periodicity_value').eq('hotel_id',hotelId).eq('active',true).order('id').range(a,b))
 const counts:Record<string,number>={}
 for(const r of rows){
   const u=r.periodicity_unit,v=r.periodicity_value
   const f=u==='DAY'&&v===1?'Diario':u==='WEEK'&&v===1?'Semanal':u==='WEEK'&&v===2?'Quincenal':u==='MONTH'?({1:'Mensual',2:'Bimensual',3:'Trimestral',6:'Semestral'} as Record<number,string>)[v||0]:u==='YEAR'&&v===1?'Anual':u==='VARIABLE'?'Según necesidad':undefined
   counts[f||'Otra / sin definir']=(counts[f||'Otra / sin definir']||0)+1
 }
 return Object.entries(counts).map(([frequency,count])=>({frequency,count}))
}

export default function MaintenancePamPage() {
  const {hotel}=useHotelScope()
  return <PamErrorBoundary key={hotel?.id || 'no-hotel'}><PamDashboard hotel={hotel} loadDataset={load} loadCounts={loadCounts} /></PamErrorBoundary>
}
