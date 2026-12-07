import { plannedMinutes, type StaffDay, type StaffOvertime } from './staffModel'

/** Partial recoveries already deducted in the ledger. Match by operator,
 * hotel and date, retaining the original shift and never creating a second debit. */
export function partialRecoveryByDay(days:StaffDay[],ledger:StaffOvertime[]){
 const result=new Map<string,StaffOvertime[]>()
 const credits=new Map(ledger.filter(e=>['EARNED','ADJUSTMENT_PLUS'].includes(e.entry_type)).map(e=>[e.id,e]))
 const groups=new Map<string,StaffOvertime[]>()
 const dayCounts=new Map<string,number>()
 const key=(hotel:string,operator:string,date:string)=>hotel+'|'+operator+'|'+date
 for(const day of days){const k=key(day.hotel_id,day.operator_id,day.work_date);dayCounts.set(k,(dayCounts.get(k)??0)+1)}
 for(const e of ledger){
   if(e.entry_type!=='REST_TAKEN')continue
   const k=key(e.hotel_id,e.operator_id,e.entry_date)
   groups.set(k,[...(groups.get(k)??[]),e])
 }
 for(const day of days){
   if(day.state!=='SHIFT')continue
   const k=key(day.hotel_id,day.operator_id,day.work_date)
   const rows=groups.get(k)??[]
   if(dayCounts.get(k)!==1||!rows.length)continue
   if(rows.some(e=>{
     const source=credits.get(e.compensates_entry_id??'')
     return (e.linked_schedule_entry_id!=null&&e.linked_schedule_entry_id!==day.id)||!source||source.operator_id!==day.operator_id||
       source.hotel_id!==day.hotel_id||source.entry_date>e.entry_date||e.minutes<=0
   }))continue
   const minutes=rows.reduce((n,e)=>n+e.minutes,0)
   if(minutes<plannedMinutes(day)&& (rows.every(e=>e.linked_schedule_entry_id==null) || (rows.every(e=>e.linked_schedule_entry_id===day.id)&&day.comp_rest_minutes===minutes)))result.set(day.id,rows)
 }
 return result
}
export type UnlinkedRest={day:StaffDay;historicalMovements:StaffOvertime[]}
export function auditCompensatoryRest(days:StaffDay[],ledger:StaffOvertime[],operatorId:string,year:number){
 const earnedById=new Map(ledger.filter(e=>e.operator_id===operatorId&&
   ['EARNED','ADJUSTMENT_PLUS'].includes(e.entry_type)).map(e=>[e.id,e]))
 const partialByDay=partialRecoveryByDay(days,ledger)
 const restDays=days.filter(d=>d.operator_id===operatorId&&(d.state==='COMP_REST'||partialByDay.has(d.id))&&
   d.work_date.startsWith(String(year)))
 const linked=ledger.filter(e=>e.operator_id===operatorId&&e.entry_type==='REST_TAKEN'&&
   e.linked_schedule_entry_id!==null)
 const consumedBySchedule=new Map<string,StaffOvertime[]>()
 for(const movement of linked){
   const key=movement.linked_schedule_entry_id!
   consumedBySchedule.set(key,[...(consumedBySchedule.get(key)??[]),movement])
 }
 for(const day of restDays){const partial=partialByDay.get(day.id);if(partial)consumedBySchedule.set(day.id,partial)}
 const unlinked:UnlinkedRest[]=restDays.filter(d=>!consumedBySchedule.has(d.id)).map(day=>({
   day,historicalMovements:ledger.filter(e=>e.operator_id===operatorId&&
     e.entry_type==='REST_TAKEN'&&e.compensates_entry_id===null&&
     e.linked_schedule_entry_id===null&&e.entry_date===day.work_date),
 }))
 // The ledger includes carry-over from earlier years; audit only this year's recoveries.
 const restDayIds=new Set(restDays.map(d=>d.id))
 const issues=linked.filter(e=>e.entry_date.startsWith(String(year))||restDayIds.has(e.linked_schedule_entry_id!)).filter(e=>{
   const source=e.compensates_entry_id?earnedById.get(e.compensates_entry_id):null
   const day=restDays.find(d=>d.id===e.linked_schedule_entry_id)
   return !source||!day||e.entry_date!==day.work_date
 })
 return {restDays,linked,unlinked,issues,partialByDay,
   generated:ledger.filter(e=>e.operator_id===operatorId&&['EARNED','ADJUSTMENT_PLUS'].includes(e.entry_type))
     .reduce((n,e)=>n+e.minutes,0),
   compensated:ledger.filter(e=>e.operator_id===operatorId&&e.entry_type==='REST_TAKEN')
     .reduce((n,e)=>n+e.minutes,0),
   movementsByDay:consumedBySchedule,
   earnedById}
}
