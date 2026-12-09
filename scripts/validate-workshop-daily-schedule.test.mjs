import fs from 'node:fs/promises'
import ts from 'typescript'
import test from 'node:test'
import assert from 'node:assert/strict'
const transpile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64')
const model=url(transpile(await fs.readFile('src/features/staff/staffModel.ts','utf8')))
const schedule=await import(url(transpile(await fs.readFile('src/features/maintenance/workshopDailySchedule.ts','utf8')).replace("'../staff/staffModel'",JSON.stringify(model)).replace('"../staff/staffModel"',JSON.stringify(model))))
const row=(state,start_time=null,end_time=null)=>({operator_id:'test',state,start_time,end_time})
test('Madrid day boundaries, including summer and winter',()=>{assert.equal(schedule.madridDay(new Date('2026-12-06T23:10:00Z')),'2026-12-07');assert.equal(schedule.madridDay(new Date('2026-07-01T22:10:00Z')),'2026-07-02')})
test('planned shifts and no fabricated times',()=>{assert.equal(schedule.workshopShift(row('SHIFT','07:00:00','15:00:00')).label,'07:00–15:00');assert.equal(schedule.workshopShift(row('SHIFT','09:00:00','19:00:00')).label,'09:00–13:00 / 15:00–19:00');assert.equal(schedule.workshopShift(row('SHIFT')).label,'Turno sin horas');assert.equal(schedule.workshopShift(undefined).label,'Sin horario asignado');assert.equal(schedule.workshopShift(undefined,true).label,'Horario no disponible')})
test('availability without disclosing medical or disciplinary reasons',()=>{assert.equal(schedule.workshopShift(row('REST')).label,'Descanso');assert.equal(schedule.workshopShift(row('COMP_REST')).label,'Recuperable');assert.equal(schedule.workshopShift(row('MEDICAL_LEAVE')).label,'No disponible');assert.equal(schedule.workshopShift(row('UNJUSTIFIED_ABSENCE')).label,'No disponible')})
