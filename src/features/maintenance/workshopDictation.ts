const months = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']
const normalized=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es')
const localISO=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
export function parseWorkshopSpeech(text:string,workers:string[],now=new Date()){
 const clean=text.trim()
 const plain=normalized(clean)
 const condition=clean.match(/\bcuando\s+(.+)$/i)?.[1]?.trim()??''
 const phone=clean.match(/\b(?:telefono|teléfono|llamar al numero|llamar al número)\s*[: ]?([+\d][\d\s-]{6,19})/i)?.[1]?.trim()??''
 const assignee=workers.find(w=>{
  const first=normalized(w).split(/\s+/)[0]
  return first&&new RegExp('(?:^|\\s)(?:a|para)\\s+'+first.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:\\b|$)').test(plain)
 })??''
 const priority=/\b(urgente|critico|inmediato)\b/.test(plain)?'CRITICAL':/\bprioridad alta\b/.test(plain)?'HIGH':'NORMAL'
 const kind=condition?'CONDITIONAL':/\b(llamar|llamada|telefono)\b/.test(plain)?'CALL':/\b(pedir|comprar|materiales|repuestos)\b/.test(plain)?'MATERIAL':/\b(inspeccion|revision|visita|programar)\b/.test(plain)?'SCHEDULED':/\b(relevo|turno)\b/.test(plain)?'HANDOVER':/\b(aviso|avisar)\b/.test(plain)?'NOTICE':'REMINDER'
 let due_at=''
 let day:Date|null=null
 const m=plain.match(/\b(\d{1,2})\s+de\s+(\w+)(?:\s+de\s+(\d{4}))?\b/)
 if(m&&months.includes(m[2])){
  const month=months.indexOf(m[2]);let year=m[3]?Number(m[3]):now.getFullYear()
  const date=new Date(year,month,Number(m[1]),9,0,0,0)
  if(!m[3]&&date.getTime()<new Date(now.getFullYear(),now.getMonth(),now.getDate()).getTime()){year++;date.setFullYear(year)}
  if(date.getMonth()===month&&date.getDate()===Number(m[1]))day=date
 }else if(/\bpasado manana\b/.test(plain)){day=new Date(now.getFullYear(),now.getMonth(),now.getDate()+2,9)}
 else if(/\bmanana\b/.test(plain)){day=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,9)}
 else if(/\bhoy\b/.test(plain)){day=new Date(now.getFullYear(),now.getMonth(),now.getDate(),9)}
 const time=plain.match(/\ba las\s+(\d{1,2})(?:[:.](\d{2}))?\b/)
 if(day){if(time&&Number(time[1])<24&&Number(time[2]??0)<60)day.setHours(Number(time[1]),Number(time[2]??0));due_at=localISO(day)}
 return {title:clean.slice(0,300),details:clean.length>300?clean:'',kind,assignee,priority,condition_text:condition,phone,due_at} as const
}
