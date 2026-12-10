import { supabase } from '../../lib/supabase'
import { vacationOriginYear, type StaffDay, type StaffOvertime } from './staffModel'

type DayScope = {
  hotelId?: string
  operatorId?: string
  startDate: string
  endDate: string
}

// Fetch every page. PostgREST enforces a maximum row count per request;
// a single select silently truncates an annual multi-operator calendar.
export async function loadAllStaffDays(scope: DayScope) {
  const all: StaffDay[] = []
  const pageSize = 500
  for (let offset = 0; offset < 100000; offset += pageSize) {
    let request = supabase
      .from('staff_schedule_entries')
      .select('*')
      .gte('work_date', scope.startDate)
      .lte('work_date', scope.endDate)
    if (scope.hotelId) request = request.eq('hotel_id', scope.hotelId)
    if (scope.operatorId) request = request.eq('operator_id', scope.operatorId)
    const result = await request
      .order('work_date', { ascending: true })
      .order('operator_id', { ascending: true })
      .range(offset, offset + pageSize - 1)
    if (result.error) return { data: [] as StaffDay[], error: result.error }
    const page = (result.data ?? []) as StaffDay[]
    all.push(...page)
    if (page.length < pageSize) return { data: all, error: null }
  }
  return { data: [] as StaffDay[], error: new Error('Demasiados registros. Acota el período.') }
}

/** The opening balance requires every historical ledger page, not just the first 1000 rows. */
export async function loadAllStaffOvertime(hotelId:string,endDate:string){
  const all:StaffOvertime[]=[]
  const pageSize=500
  for(let offset=0;offset<100000;offset+=pageSize){
    const result=await supabase.from('staff_overtime_ledger').select('*').eq('hotel_id',hotelId)
      .lte('entry_date',endDate).order('entry_date',{ascending:false}).order('id',{ascending:true})
      .range(offset,offset+pageSize-1)
    if(result.error)return {data:[] as StaffOvertime[],error:result.error}
    const page=(result.data??[]) as StaffOvertime[]
    all.push(...page)
    if(page.length<pageSize)return {data:all,error:null}
  }
  return {data:[] as StaffOvertime[],error:new Error('Demasiados movimientos de horas. Revisa el histórico.')}
}
export type StaffPeriod = {
  start: string
  end: string
  state: string
  justification: string
  rows: StaffDay[]
}

export function groupConsecutiveDays(entries: StaffDay[]): StaffPeriod[] {
  const sorted = [...entries].sort((a,b)=>a.work_date.localeCompare(b.work_date))
  const periods: StaffPeriod[] = []
  for (const day of sorted) {
    const last = periods[periods.length - 1]
    // Keep different absence types / justification levels separated.
    if (last && last.state === day.state && last.justification === day.justification &&
        toFollowingDate(last.end) === day.work_date) {
      last.end = day.work_date
      last.rows.push(day)
    } else {
      periods.push({start:day.work_date,end:day.work_date,state:day.state,
        justification:day.justification,rows:[day]})
    }
  }
  return periods
}
/** Agrupa por continuidad y por año de procedencia, aunque el estado pase de V a V anterior en enero. */
export function groupVacationPeriods(entries:StaffDay[]):StaffPeriod[] {
  const sorted=[...entries].sort((a,b)=>a.work_date.localeCompare(b.work_date))
  const periods:StaffPeriod[]=[]
  for(const day of sorted){
    const last=periods[periods.length-1]
    if(last && toFollowingDate(last.end)===day.work_date &&
      vacationOriginYear(last.rows[0])===vacationOriginYear(day)){
      last.end=day.work_date
      last.rows.push(day)
    } else {
      periods.push({start:day.work_date,end:day.work_date,state:day.state,
        justification:day.justification,rows:[day]})
    }
  }
  return periods
}

function toFollowingDate(value:string) {
  const date = new Date(value+'T12:00:00')
  date.setDate(date.getDate()+1)
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
}

/** Full report includes every future booking charged to this exercise, not only January. */
export async function loadVacationReportDays(hotelId:string,year:number){
  const all:StaffDay[]=[]
  const pageSize=500
  for(let offset=0;offset<100000;offset+=pageSize){
    const result=await supabase.from('staff_schedule_entries').select('*').eq('hotel_id',hotelId)
      .in('state',['VACATION','VACATION_PREVIOUS'])
      .or('vacation_origin_year.eq.'+year+',and(work_date.gte.'+year+'-01-01,work_date.lte.'+year+'-12-31)')
      .order('work_date',{ascending:true}).order('operator_id',{ascending:true})
      .range(offset,offset+pageSize-1)
    if(result.error)return {data:[] as StaffDay[],error:result.error}
    const rows=(result.data??[]) as StaffDay[]
    all.push(...rows)
    if(rows.length<pageSize)return {data:all,error:null}
  }
  return {data:[] as StaffDay[],error:new Error('Demasiados registros de vacaciones.')}
}
