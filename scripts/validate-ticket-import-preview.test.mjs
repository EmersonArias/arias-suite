import test from 'node:test'
import assert from 'node:assert/strict'
import {parseTicketCsv,summarizeReport,readTicketPreview,demoTicketCsv,inferDepartment,parseReportDate,dateBounds,listTickets} from '../src/features/maintenance/ticketImportPreview.ts'
test('demo y deduplicación',()=>{
 const r=summarizeReport(parseTicketCsv(demoTicketCsv),{'pisos@example.invalid':'Pisos','recepcion@example.invalid':'Recepción'})
 assert.equal(r.unique,4);assert.equal(r.duplicates,1);assert.equal(r.counts.Pisos,1);assert.equal(r.counts['Supervisión de Pisos'],1);assert.equal(r.unknown.length,0)
})
test('CSV delimitado por punto y coma con descripción entre comillas',()=>{
 const rows=parseTicketCsv('Num Ticket;Creado Por;Descripción\r\nDEMO-1;ORIGEN@EXAMPLE.INVALID;"texto; con\n salto"')
 assert.equal(rows[0]['Descripción'],'texto; con\n salto')
 assert.deepEqual(summarizeReport(rows,{}).unknown,['origen@example.invalid'])
})
test('archivo atomsvc no provoca conexión',async()=>{
 await assert.rejects(readTicketPreview(new File(['https://example.invalid'], 'test.atomsvc')),/no los tickets/)
})
test('rechaza CSV sin referencia',()=>assert.throws(()=>parseTicketCsv('Nombre,Otro\nA,B'),/referencia/))

test('clasificación de orígenes sin almacenar correos en resultado',()=>{
 for(const [sender,expected] of [
 ['calidad@example.invalid','Control de calidad'],['Cocina0@example.invalid','Cocina'],['hck.0@example.invalid','Pisos'],['recepcion.0@example.invalid','Recepción'],['gm@example.invalid','Dirección'],['espacio@example.invalid','Spa'],['support.hsk@example.invalid','Supervisión de Pisos'],['hsk@support.example.invalid','Supervisión de Pisos'],['desconocido@example.invalid','Sin identificar']])assert.equal(inferDepartment(sender),expected)
 const row=listTickets(parseTicketCsv(demoTicketCsv),{'hck0@example.invalid':'Otros'})[0]
 assert.equal(row.department,'Otros');assert.equal(Object.hasOwn(row,'sender'),false)
})
test('fechas españolas, validación y periodos naturales',()=>{
 assert.equal(parseReportDate('06/12/2026 10:20:30'),'2026-12-06')
 assert.equal(parseReportDate('2026-12-06T10:20:30'),'2026-12-06')
 assert.equal(parseReportDate('31/02/2026'),'')
 assert.deepEqual(dateBounds('DAY','2026-12-06','',''),['2026-12-06','2026-12-06'])
 assert.deepEqual(dateBounds('WEEK','2026-12-06','',''),['2026-11-30','2026-12-06'])
 assert.deepEqual(dateBounds('MONTH','2026-12-06','',''),['2026-12-01','2026-12-31'])
 assert.deepEqual(dateBounds('CUSTOM','2026-12-06','2026-11-01','2026-12-06'),['2026-11-01','2026-12-06'])
 const rows=listTickets(parseTicketCsv(demoTicketCsv),{})
 assert.equal(rows.filter(r=>r.date==='2026-12-06').length,1)
 assert.equal(rows.filter(r=>r.date>='2026-11-30'&&r.date<='2026-12-06').length,3)
})
