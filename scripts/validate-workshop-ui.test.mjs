import test from 'node:test'
import assert from 'node:assert/strict'
import { workshopPathAllowed, defaultWorkshopModules } from '../src/shared/navigation/workshopMode.ts'
import { parseWorkshopSpeech } from '../src/features/maintenance/workshopDictation.ts'
test('el modo taller solo admite rutas de módulos habilitados',()=>{
 assert.equal(workshopPathAllowed('/',[]),true)
 assert.equal(workshopPathAllowed('/maintenance/pizarra',['board']),true)
 assert.equal(workshopPathAllowed('/maintenance/pizarra-extra',['board']),false)
 assert.equal(workshopPathAllowed('/maintenance/configuration/terminal',defaultWorkshopModules),false)
 assert.equal(workshopPathAllowed('/users',defaultWorkshopModules),false)
 assert.equal(workshopPathAllowed('/admin/accesos',defaultWorkshopModules),false)
 assert.equal(workshopPathAllowed('/maintenance/tickets/abc',['tickets']),true)
 assert.equal(workshopPathAllowed('/maintenance/tickets',[]),false)
 assert.equal(workshopPathAllowed('/pools',['records']),true)
 assert.equal(workshopPathAllowed('/pools',[]),false)
})
test('dictado de trabajo condicionado con operario',()=>{
 const r=parseWorkshopSpeech('Asignar a Antonio sustituir las llaves de la habitación 1405 cuando haya corte de agua',['Antonio','Diego'])
 assert.equal(r.assignee,'Antonio')
 assert.equal(r.kind,'CONDITIONAL')
 assert.equal(r.condition_text,'haya corte de agua')
 assert.match(r.title,/1405/)
})
test('dictado de fecha y hora y llamada',()=>{
 const now=new Date(2026,11,6,12)
 const r=parseWorkshopSpeech('Llamar a proveedor el lunes 14 de diciembre a las 10:30 teléfono 600123456',[],now)
 assert.equal(r.kind,'CALL')
 assert.equal(r.due_at,'2026-12-14T10:30')
 assert.equal(r.phone,'600123456')
 assert.equal(parseWorkshopSpeech('Inspección el 31 de febrero',[],now).due_at,'')
})
test('mañana y prioridad no guardan nada por sí mismos',()=>{
 const r=parseWorkshopSpeech('Aviso urgente para Miguel mañana',['Miguel'],new Date(2026,11,6,12))
 assert.equal(r.assignee,'Miguel')
 assert.equal(r.priority,'CRITICAL')
 assert.equal(r.due_at,'2026-12-07T09:00')
})
