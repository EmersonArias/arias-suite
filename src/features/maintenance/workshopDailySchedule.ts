import { splitShiftLabel } from '../staff/staffModel'
export type WorkshopDay={operator_id:string;state:string;start_time:string|null;end_time:string|null}
export function madridDay(date=new Date()){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date)
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-')
}
export function workshopShift(day:WorkshopDay|undefined,failed=false){
 if(failed)return {label:'Horario no disponible',tone:'bg-slate-100 text-slate-700'}
 if(!day)return {label:'Sin horario asignado',tone:'bg-slate-100 text-slate-700'}
 if(day.state==='SHIFT')return day.start_time&&day.end_time?{label:splitShiftLabel(day.start_time,day.end_time),tone:'bg-emerald-100 text-emerald-900'}:{label:'Turno sin horas',tone:'bg-amber-100 text-amber-900'}
 const labels:Record<string,[string,string]>={REST:['Descanso','bg-slate-100 text-slate-800'],COMP_REST:['Recuperable','bg-sky-100 text-sky-900'],VACATION:['Vacaciones','bg-violet-100 text-violet-900'],VACATION_PREVIOUS:['Vacaciones','bg-violet-100 text-violet-900'],PUBLIC_HOLIDAY:['Festivo','bg-amber-100 text-amber-900'],TRAINING:['Formación','bg-teal-100 text-teal-900'],UNASSIGNED:['Sin horario asignado','bg-slate-100 text-slate-700']}
 const [label,tone]=labels[day.state]??['No disponible','bg-amber-100 text-amber-900']
 return {label,tone}
}
