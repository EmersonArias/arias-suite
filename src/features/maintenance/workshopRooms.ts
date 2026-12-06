export const priorities=['CRITICAL','HIGH','NORMAL','LOW'] as const
export type Priority=typeof priorities[number]
export const priorityLabels:Record<Priority,string>={CRITICAL:'Crítica',HIGH:'Alta',NORMAL:'Media',LOW:'Baja'}
export const priorityClasses:Record<Priority,string>={CRITICAL:'bg-red-100 text-red-900 border-red-500',HIGH:'bg-orange-100 text-orange-900 border-orange-400',NORMAL:'bg-blue-100 text-blue-900 border-blue-400',LOW:'bg-slate-100 text-slate-700 border-slate-400'}
export type Location={id:string;parent_location_id:string|null;location_type:string;name:string;sort_order:number}
export function roomNumber(name:string){
 const m=name.trim().match(/^(?:habitaci[oó]n\s*)?(\d{1,2})[- ]?(\d{2})$/i)
 return m?String(Number(m[1]))+m[2]:null
}
export function roomAncestor(id:string|null|undefined,locations:Map<string,Location>){
 const visited=new Set<string>()
 let current=id
 while(current&&!visited.has(current)){
  visited.add(current)
  const l=locations.get(current)
  if(!l)return null
  if(l.location_type==='HABITACION')return l.id
  current=l.parent_location_id
 }
 return null
}
export function resolveRoom(ids:(string|null|undefined)[],labels:(string|null|undefined)[],locations:Map<string,Location>){
 for(const id of ids){const room=roomAncestor(id,locations);if(room)return room}
 for(const label of labels){
  if(!label)continue
  const exact=roomNumber(label)
  if(!exact)continue
  const matches=[...locations.values()].filter(l=>l.location_type==='HABITACION'&&roomNumber(l.name)===exact)
  if(matches.length===1)return matches[0].id
 }
 return null
}
export function maxPriority(items:{priority:Priority}[]):Priority|null{
 return priorities.find(p=>items.some(i=>i.priority===p))??null
}
