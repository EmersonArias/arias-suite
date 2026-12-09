import {shortcutCatalog,suiteAreas} from '../../../shared/navigation/suiteNavigation'
export type WorkshopIconName='led'|'fan'|'registers'|'calendar'|'pending'|'materials'|'board'|'log'|'rooms'|'delivery'|'worker'
const shortcut=(id:string)=>shortcutCatalog.find(item=>item.id===id)!.icon
// Identical files to Mis accesos; the new modules temporarily reuse related
// 3D assets from the existing catalogue rather than inventing flat icons.
export const workshopIconAssets:Record<Exclude<WorkshopIconName,'worker'>,string>={
 led:shortcut('led'),
 fan:shortcut('fancoils'),
 registers:shortcut('records'),
 calendar:shortcut('schedule'),
 pending:shortcut('pending-list'),
 materials:shortcut('materials'),
 board:shortcut('projects'),
 log:shortcut('daily'),
 rooms:suiteAreas.find(area=>area.id==='equipment')!.icon,
 delivery:shortcut('materials'),
}
export default function WorkshopColorIcon({name,workerIndex=0}:{name:WorkshopIconName;workerIndex?:number}){
 if(name!=='worker')return <img src={workshopIconAssets[name]} alt="" aria-hidden="true" width={512} height={512} draggable={false} className="h-20 w-20 shrink-0 object-contain motion-safe:group-hover:scale-105"/>
 const shirts=['#0D9488','#2563EB','#7C3AED','#D97706'],hair=['#49362B','#2B333C','#342B28','#5B4B38']
 const index=((workerIndex%4)+4)%4
 return <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className="h-16 w-16 shrink-0"><rect x="1" y="1" width="62" height="62" rx="14" fill="#E4EAF4"/><path d="M9 58c0-15 9-22 23-22s23 7 23 22Z" fill={shirts[index]}/><path d="m24 36 8 8 8-8-3 12H27Z" fill="#E7B58E"/><ellipse cx="32" cy="24" rx="15" ry="17" fill="#F4C7A1"/><path d="M17 25C10 2 44 1 48 20l-4 4-2-9c-9 5-16 5-24 0Z" fill={hair[index]}/><circle cx="26" cy="25" r="1.7" fill="#334155"/><circle cx="38" cy="25" r="1.7" fill="#334155"/><path d="M27 32q5 4 10 0" fill="none" stroke="#9A5E46" strokeWidth="1.8" strokeLinecap="round"/><path d="m25 41 7 6 7-6" fill="none" stroke="#FFFFFF" strokeWidth="2.5" opacity=".8"/></svg>
}
