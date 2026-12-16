import { hotelDay } from './preventiveSchedule.ts'

type RecurrencePlan={periodicity_unit:string|null;periodicity_value:number|null;start_date:string|null;next_due_date:string|null}
type Mark={plan_year:number;month_number:number;scheduled_date:string|null}
type Review={scheduled_date:string|null;executed_at:string|null;result:string}
export type PamCycle={state:string;window:string;next:string|null;precision:'day'|'month'|'none';note:string}
const completed=new Set(['COMPLETED','COMPLETED_WITH_ISSUES','NOT_CONFORM'])
const validMonth=(m:number)=>Number.isInteger(m)&&m>=1&&m<=12
const isoMonth=(index:number)=>String(Math.floor(index/12)).padStart(4,'0')+'-'+String(index%12+1).padStart(2,'0')
const monthIndex=(day:string)=>Number(day.slice(0,4))*12+Number(day.slice(5,7))-1
const dayValid=(day:string|null):day is string=>!!day&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&!Number.isNaN(Date.parse(day+'T12:00:00Z'))
const unknown=(note:string):PamCycle=>({state:'Sin calendario confirmado',window:'',next:null,precision:'none',note})
function executionIn(reviews:Review[],matches:(day:string)=>boolean,today:string){
  return reviews.filter(r=>r.executed_at&&completed.has(r.result)&&!Number.isNaN(Date.parse(r.executed_at))&&hotelDay(new Date(r.executed_at))<=today&&matches(r.scheduled_date||hotelDay(new Date(r.executed_at))))
    .sort((a,b)=>(b.executed_at||'').localeCompare(a.executed_at||''))[0]
}
function doneLabel(review:Review){return review.result==='COMPLETED'?'Registrada':review.result==='COMPLETED_WITH_ISSUES'?'Registrada con incidencias':'Registrada no conforme'}

// Read-only projection. Imported week-slot dates are not deadlines.
// Respect explicit operational dates; otherwise project only supported calendar months.
export function pamCycle(plan:RecurrencePlan, marks:Mark[], reviews:Review[],today:string):PamCycle{
  if(!dayValid(today))return unknown('Fecha de consulta inválida.')
  const unit=plan.periodicity_unit,value=plan.periodicity_value||0
  if(unit==='VARIABLE')return {state:'Según necesidad',window:'',next:null,precision:'none',note:''}
  if(!Number.isInteger(value)||value<1)return unknown('Intervalo no definido.')
  if(dayValid(plan.next_due_date)){
    const due=plan.next_due_date
    const review=executionIn(reviews,d=>d===due,today)
    return {state:review?doneLabel(review):due<today?'Vencida':due===today?'Toca hoy':'Programada',window:due,next:due,precision:'day',note:'Fecha operativa registrada; no se desplaza por una ejecución tardía.'}
  }
  if(dayValid(plan.start_date)&&plan.start_date>today&&unit==='DAY')return {state:'Programada',window:plan.start_date,next:plan.start_date,precision:'day',note:'Fecha inicial del plan.'}
  if(unit==='DAY'&&value===1){
    const review=executionIn(reviews,d=>d===today,today)
    return {state:review?doneLabel(review):'Pendiente hoy',window:today,next:today,precision:'day',note:'Ciclo diario actual; no se reconstruyen días anteriores sin evidencia.'}
  }
  const step=unit==='MONTH'?value:unit==='YEAR'?value*12:0
  if(!step||step>12||12%step!==0)return unknown('Hace falta una fecha de referencia operativa para este intervalo.')
  const usable=marks.filter(m=>Number.isInteger(m.plan_year)&&m.plan_year>=1900&&m.plan_year<=9999&&validMonth(m.month_number))
  const byYear=new Map<number,Set<number>>()
  for(const m of usable){const set=byYear.get(m.plan_year)||new Set<number>();set.add(m.month_number);byYear.set(m.plan_year,set)}
  const completeYears=[...byYear].filter(([year,months])=>year<=Number(today.slice(0,4))&&months.size===12/step).sort((a,b)=>b[0]-a[0])
  if(!completeYears.length)return unknown('No hay un año de origen con todos los meses previstos para este intervalo.')
  const [baseYear,baseMonths]=completeYears[0]
  const first=Math.min(...baseMonths)
  const expected=Array.from({length:12/step},(_,i)=>first+i*step)
  if(expected.some(m=>!baseMonths.has(m)||m>12)||usable.some(m=>m.plan_year>=baseYear&&!expected.includes(m.month_number)))return unknown('Las marcas de calendario no coinciden con el intervalo; revisar antes de programar.')
  const now=monthIndex(today),anchor=baseYear*12+first-1
  if(now<anchor)return {state:'Programada',window:isoMonth(anchor),next:isoMonth(anchor),precision:'month',note:'Mes previsto en el PAM; día pendiente de concretar.'}
  const index=anchor+Math.floor((now-anchor)/step)*step
  const window=isoMonth(index),next=isoMonth(index+step)
  const review=executionIn(reviews,d=>d.slice(0,7)===window,today)
  return {state:review?doneLabel(review):index===now?'Pendiente este mes':'Periodo anterior sin registro PAM',window,next,precision:'month',note:'Mes previsto según recurrencia del PAM. No acredita vencimiento de un día concreto.'}
}
