import test from 'node:test'
import assert from 'node:assert/strict'
import { roomNumber,roomAncestor,resolveRoom,maxPriority } from '../src/features/maintenance/workshopRooms.ts'
const loc=new Map([
 ['floor',{id:'floor',name:'Planta 14',location_type:'PLANTA',parent_location_id:null}],
 ['room',{id:'room',name:'Habitación 14-05',location_type:'HABITACION',parent_location_id:'floor'}],
 ['bath',{id:'bath',name:'Baño',location_type:'UBICACION',parent_location_id:'room'}]
])
test('normaliza códigos reales sin confundir texto libre',()=>{
 assert.equal(roomNumber('Habitación 14-05'),'1405')
 assert.equal(roomNumber('1405'),'1405')
 assert.equal(roomNumber('5-01'),'501')
 assert.equal(roomNumber('fuga 1405'),null)
})
test('asocia sububicación a su habitación y prefiere ID',()=>{
 assert.equal(roomAncestor('bath',loc),'room')
 assert.equal(resolveRoom(['bath'],['1305'],loc),'room')
 assert.equal(resolveRoom([],['1405'],loc),'room')
 assert.equal(resolveRoom([],['1305'],loc),null)
})
test('prioridad máxima por habitación',()=>{
 assert.equal(maxPriority([{priority:'LOW'},{priority:'CRITICAL'},{priority:'NORMAL'}]),'CRITICAL')
 assert.equal(maxPriority([]),null)
})
