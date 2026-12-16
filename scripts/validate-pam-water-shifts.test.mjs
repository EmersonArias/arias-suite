import test from 'node:test'
import assert from 'node:assert/strict'
import { waterBook, encodeSample, decodeSample, waterShiftForTime, waterShiftStatus } from '../src/features/waterquality/waterBooks.ts'
const day='2026-12-16'
const row=(book_id,time,status='FINAL',date=day)=>({book_id,time,status,date})
test('two planned shifts use actual Madrid time; 12:00 belongs to afternoon',()=>{assert.equal(waterShiftForTime('11:59'),'morning');assert.equal(waterShiftForTime('12:00'),'afternoon');assert.equal(waterShiftForTime('24:00'),null)})
test('two morning samples cannot satisfy afternoon',()=>{const rows=[row('pool','08:00'),row('pool','10:00')];assert.equal(waterShiftStatus(rows,'pool',day,'morning').status,'Registrada');assert.equal(waterShiftStatus(rows,'pool',day,'afternoon').status,'Pendiente')})
test('draft does not complete a shift',()=>assert.equal(waterShiftStatus([row('spa','16:00','DRAFT')],'spa',day,'afternoon').status,'Borrador'))
test('other installation and day cannot complete shift',()=>assert.equal(waterShiftStatus([row('spa','09:00'),row('pool','09:00','FINAL','2026-12-15')],'pool',day,'morning').status,'Pendiente'))
test('both installations retain separate morning and afternoon samples',()=>{const rows=['pool','spa'].flatMap(b=>[row(b,'08:00'),row(b,'16:00')]);for(const b of ['pool','spa'])for(const s of ['morning','afternoon'])assert.equal(waterShiftStatus(rows,b,day,s).status,'Registrada')})
test('pool and spa preserve codes and field definitions; bromine alternative retained',()=>{assert.equal(waterBook('pool').fields.length,10);assert.equal(waterBook('spa').fields.length,11);const b=waterBook('spa');const form={date:day,time:'15:30',technician:'Prueba aislada',notes:'',temperature:'34',freeChlorine:'',combinedChlorine:'',totalChlorine:'',bromine:'3',ph:'7.5',turbidity:'0.3',filteredWater:'20',transparency:true,filtersCleaned:true,disinfectant:'BROMINE'};const e=encodeSample({template:b},form);assert.equal(e.answers.freeChlorine.value,'NA');assert.equal(e.answers.bromine.value,'3');assert.equal(decodeSample(e).disinfectant,'BROMINE');assert.equal(decodeSample(e).time,'15:30')})
