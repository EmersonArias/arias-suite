import { useHotelScope } from '../../../shared/context/HotelScopeContext'
import { supabase } from '../../../lib/supabase'
import { PamDashboard, PamErrorBoundary } from './PamDashboard'
import type { Plan, Asset, Job, Execution, Binding, SourceLink, Provider, Dataset } from './PamDashboard'

type QueryPage<T> = { data: T[] | null; error: {message:string} | null }
async function pages<T>(get:(from:number,to:number)=>PromiseLike<QueryPage<T>>) {
  const all:T[]=[]
  for(let offset=0;;offset+=500){const r=await get(offset,offset+499);if(r.error)throw new Error(r.error.message);const rows=r.data||[];all.push(...rows);if(rows.length<500)return all}
}
export async function load(hotelId:string):Promise<Dataset> {
  const [plans,assets,jobs,bindings]=await Promise.all([
    pages<Plan>((a,b)=>supabase.from('maintenance_plans').select('id,apparatus_registry_id,code,name,maintenance_type,external_company,provider_id,periodicity_value,periodicity_unit,next_due_date,start_date,booking_required,schedule_notes').eq('hotel_id',hotelId).eq('active',true).order('id').range(a,b)),
    pages<Asset>((a,b)=>supabase.from('apparatus_registry').select('id,source_id,code,name,plant,location,maintenance').eq('hotel_id',hotelId).order('id').range(a,b)),
    pages<Job>((a,b)=>supabase.from('maintenance_scheduled_jobs').select('id,maintenance_plan_id,scheduled_date,plan_year,month_number,week_slot,status').eq('hotel_id',hotelId).order('id').range(a,b)),
    pages<Binding>((a,b)=>supabase.from('technical_book_plan_bindings').select('plan_id,book_id').eq('hotel_id',hotelId).order('plan_id').order('book_id').range(a,b))
  ])
  const ids=plans.map(p=>p.id), providerIds=[...new Set(plans.flatMap(p=>p.provider_id?[p.provider_id]:[]))]
  const chunks:string[][]=[];for(let i=0;i<ids.length;i+=75)chunks.push(ids.slice(i,i+75))
  const [executionGroups,linkGroups,providers]=await Promise.all([
    Promise.all(chunks.map(part=>pages<Execution>((a,b)=>supabase.from('maintenance_executions').select('id,maintenance_plan_id,scheduled_date,executed_at,result').in('maintenance_plan_id',part).order('id').range(a,b)))),
    Promise.all(chunks.map(part=>pages<SourceLink>((a,b)=>supabase.from('pam_maintenance_plan_links').select('id,maintenance_plan_id,mark_code,plan_year').in('maintenance_plan_id',part).order('id').range(a,b)))),
    providerIds.length ? pages<Provider>((a,b)=>supabase.from('providers').select('id,trade_name,legal_name').in('id',providerIds).order('id').range(a,b)) : Promise.resolve([] as Provider[])
  ])
  return {plans,assets,jobs,bindings,executions:executionGroups.flat(),links:linkGroups.flat(),providers}
}


export default function MaintenancePamPage() {
  const {hotel}=useHotelScope()
  return <PamErrorBoundary key={hotel?.id || 'no-hotel'}><PamDashboard hotel={hotel} loadDataset={load} /></PamErrorBoundary>
}
