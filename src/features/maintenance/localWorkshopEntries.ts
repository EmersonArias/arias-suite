export type WorkshopKind='BOARD'|'LOG'
export type WorkshopPriority='NORMAL'|'HIGH'|'CRITICAL'
export type WorkshopEntry={id:string;kind:WorkshopKind;title:string;body:string;assignee:string;priority:WorkshopPriority;due:string;createdAt:string;updatedAt:string;done:boolean}
export function localWorkshopKey(hotel:string,user:string){return 'arias-workshop-local-v1:'+hotel+':'+user}
export function parseWorkshopEntries(raw:string|null):WorkshopEntry[]{
 if(raw===null)return []
 const items:unknown=JSON.parse(raw)
 if(!Array.isArray(items)||items.length>2000)throw Error('Registro local no válido')
 const ids=new Set<string>()
 return items.map(x=>{
  if(!x||typeof x!=='object'||!['BOARD','LOG'].includes(x.kind)||!['NORMAL','HIGH','CRITICAL'].includes(x.priority)||typeof x.done!=='boolean'||!['id','title','body','assignee','due','createdAt','updatedAt'].every(k=>typeof x[k]==='string')||!x.id||ids.has(x.id)||!x.title.trim()||x.title.length>160||x.body.length>4000||!Number.isFinite(Date.parse(x.createdAt))||!Number.isFinite(Date.parse(x.updatedAt)))throw Error('Registro local no válido')
  ids.add(x.id)
  return x as WorkshopEntry
 })
}
export function addWorkshopEntry(items:WorkshopEntry[],entry:WorkshopEntry){
 if(items.length>=2000)throw Error('Se alcanzó el límite local de anotaciones.')
 if(items.some(x=>x.id===entry.id))throw Error('La anotación ya existe.')
 return parseWorkshopEntries(JSON.stringify([entry,...items]))
}
export function toggleWorkshopEntry(items:WorkshopEntry[],id:string,now:string){
 return items.map(x=>x.id===id&&x.kind==='BOARD'?{...x,done:!x.done,updatedAt:now}:x)
}
export function filterWorkshopEntries(items:WorkshopEntry[],kind:WorkshopKind,status:'OPEN'|'DONE'|'ALL',search:string){
 const needle=search.trim().toLocaleLowerCase('es')
 return items.filter(x=>x.kind===kind&&(kind==='LOG'||status==='ALL'||x.done===(status==='DONE'))&&(!needle||[x.title,x.body,x.assignee].some(v=>v.toLocaleLowerCase('es').includes(needle))))
}
