import { isVacationState, vacationOriginYear, type StaffDay, type StaffVacation } from './staffModel'

export function vacationStatement(days:StaffDay[], balance:StaffVacation|undefined, operatorId:string, year:number, today:string){
  const calendarStart=year+'-01-01', calendarEnd=year+'-12-31'
  const own=days.filter(d=>d.operator_id===operatorId&&isVacationState(d.state))
  const relevant=own.filter(d=>vacationOriginYear(d)===year ||
    (d.work_date>=calendarStart&&d.work_date<=calendarEnd))
  const status=(d:StaffDay)=>d.vacation_taken_confirmed&&d.work_date<=today?'Disfrutadas':
    d.work_date<today?'Por confirmar':'Programadas'
  const periods:{origin:number|null;start:string;end:string;count:number;status:string}[]=[]
  for(const d of [...relevant].sort((a,b)=>a.work_date.localeCompare(b.work_date))){
    const origin=vacationOriginYear(d), state=status(d), last=periods.at(-1)
    const previous=last?new Date(last.end+'T00:00:00Z'):null
    if(previous)previous.setUTCDate(previous.getUTCDate()+1)
    if(last&&previous?.toISOString().slice(0,10)===d.work_date&&last.origin===origin&&last.status===state){
      last.end=d.work_date;last.count++
    }else periods.push({origin,start:d.work_date,end:d.work_date,count:1,status:state})
  }
  const annual=relevant.filter(d=>vacationOriginYear(d)===year)
  const taken=annual.filter(d=>status(d)==='Disfrutadas').length
  const future=annual.filter(d=>status(d)==='Programadas')
  const scheduled=future.length, unverified=annual.length-taken-scheduled
  const assigned=balance?.entitlement_days==null?null:balance.entitlement_days+balance.adjustment_days
  const pending=assigned===null?null:assigned-taken
  const unplanned=pending===null?null:pending-scheduled-unverified
  const byYear:Record<string,number>={}
  for(const d of future){const y=d.work_date.slice(0,4);byYear[y]=(byYear[y]??0)+1}
  const priorTaken=relevant.filter(d=>vacationOriginYear(d)!==null&&vacationOriginYear(d)!<year&&status(d)==='Disfrutadas').length
  const unknown=relevant.filter(d=>vacationOriginYear(d)===null).length
  return {periods,assigned,taken,pending,scheduled,unplanned,unverified,byYear,priorTaken,unknown,carry:balance?.carryover_days??0}
}
