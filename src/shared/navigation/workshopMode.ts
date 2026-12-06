export const workshopModules = [
  { id:'led', label:'LED de armario', href:'/maintenance/proyectos/led-armario' },
  { id:'fancoils', label:'Preventivos fancoil', href:'/maintenance/preventivos/fancoils' },
  { id:'records', label:'Registros técnicos', href:'/registros-tecnicos', extra:['/maintenance/record','/pools','/spa','/electricalpanels','/fireequipment'] },
  { id:'schedule', label:'Planificador horario', href:'/planificador-horario' },
  { id:'messages', label:'Bitácora del equipo', href:'/maintenance/bitacora' },
  { id:'rooms', label:'Estado de habitaciones', href:'/maintenance/habitaciones' },
  { id:'board', label:'Pizarra digital', href:'/maintenance/pizarra' },
  { id:'pending', label:'Trabajos pendientes', href:'/maintenance/pending' },
  { id:'tickets', label:'Órdenes de trabajo', href:'/maintenance/tickets' },
  { id:'materials', label:'Materiales y peticiones', href:'/materials' },
  { id:'deliveries', label:'Seguimiento de pedidos', href:'/maintenance/entregas' },
] as const
export const defaultWorkshopModules = workshopModules.map(m=>m.id)
export function initializeWorkshopMode(){
  try{
    if(new URLSearchParams(window.location.search).get('terminal')==='taller')sessionStorage.setItem('arias.workshop.view','1')
  }catch{/* session storage may be unavailable */}
}
export function isWorkshopMode(){
  try{return sessionStorage.getItem('arias.workshop.view')==='1'}catch{return false}
}
export function workshopPathAllowed(path:string,enabled:readonly string[]){
  if(path==='/')return true
  return workshopModules.some(m=>enabled.includes(m.id)&&[m.href,...('extra' in m?m.extra:[])].some(p=>path===p||path.startsWith(p+'/')))
}
