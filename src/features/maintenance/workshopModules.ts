// The TPV catalog is independent of the administrator's normal Suite shortcuts.
export const workshopModules = [
 {id:'TEAM',name:'Equipo y turnos de hoy',icon:'worker',description:'Tarjetas de los operarios y horarios previstos.'},
 {id:'BOARD',name:'Pizarra digital',icon:'board',description:'Notas y recordatorios locales, sin conexión exterior.'},
 {id:'LOG',name:'Bitácora del equipo',icon:'log',description:'Diario de relevos guardado solo en el TPV.'},
 {id:'MESSAGES',name:'Mensajes del equipo',icon:'log',description:'Comunicación compartida entre el móvil y el TPV.'},
 {id:'LED',name:'LED de armarios',icon:'led',description:'Consulta técnica, sin modificar.'},
 {id:'FAN',name:'Preventivos fancoil',icon:'fan',description:'Consulta técnica, sin modificar.'},
 {id:'SCHEDULE',name:'Planificador horario',icon:'calendar',description:'Consulta de horarios, sin modificar.'},
 {id:'RECORDS',name:'Registros técnicos',icon:'registers',description:'Consulta resumida, sin modificar.'},
] as const
export type WorkshopModuleId=(typeof workshopModules)[number]['id']
export type WorkshopTileId=Exclude<WorkshopModuleId,'TEAM'>
export function normalizeWorkshopModules(raw:unknown):WorkshopModuleId[]{
 if(!Array.isArray(raw))throw Error('Configuración del TPV no válida.')
 if(raw.some(x=>typeof x!=='string'||!workshopModules.some(m=>m.id===x)))throw Error('Configuración del TPV no válida.')
 return workshopModules.filter(m=>raw.includes(m.id)).map(m=>m.id)
}
export function workshopTiles(enabled:WorkshopModuleId[]){
 return workshopModules.filter(m=>m.id!=='TEAM'&&enabled.includes(m.id)&&!(m.id==='MESSAGES'&&enabled.includes('LOG'))).map(m=>({id:m.id as WorkshopTileId,name:m.id==='LOG'&&enabled.includes('MESSAGES')?'Bitácora y mensajes':m.name,icon:m.icon}))
}
export function workshopGridClass(count:number){
 if(count<=1)return 'grid-cols-1 max-w-md mx-auto'
 if(count===2)return 'grid-cols-2 max-w-3xl mx-auto'
 if(count===3)return 'grid-cols-2 sm:grid-cols-3 max-w-5xl mx-auto'
 if(count===4)return 'grid-cols-2 lg:grid-cols-4'
 return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4'
}
