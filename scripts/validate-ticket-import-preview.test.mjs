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

test('encabezados internos SSRS y alias con zero o cero',()=>{
 const rows=parseTicketCsv('TIC_Referencia,CAT_Nombre,SCA_Nombre,TIC_CreadoPor,TIC_FechaCreacion,TIC_EstadoDescripcion\nDEMO-1,Planta 14,1405,hsk.zero@example.invalid,06/12/2026,Asignado')
 const items=listTickets(rows,{})
 assert.equal(items[0].reference,'DEMO-1')
 assert.equal(items[0].category,'Planta 14')
 assert.equal(items[0].subcategory,'1405')
 assert.equal(items[0].department,'Pisos')
 assert.equal(items[0].date,'2026-12-06')
 assert.equal(items[0].status,'Asignado')
 assert.equal(inferDepartment('reception.zero@example.invalid'),'Recepción')
 assert.equal(inferDepartment('support.hsk.zero@example.invalid'),'Supervisión de Pisos')
 assert.equal(inferDepartment('cocina.cero@example.invalid'),'Cocina')
})
test('CSV con columna genérica SSRS y referencias reconocibles',()=>{
 const rows=parseTicketCsv('Textbox1,TIC_CreadoPor,Estado\nM26-001234,pisos@example.invalid,Asignado\nM26-001235,pisos@example.invalid,Pendiente')
 assert.equal(listTickets(rows,{})[0].reference,'M26-001234')
 assert.equal(listTickets(rows,{}).length,2)
})
test('no adivina entre dos columnas con posibles referencias',()=>{
 assert.throws(()=>parseTicketCsv('Textbox1,Textbox2\nM26-001234,M26-004567\nM26-001235,M26-004568'),/referencia/)
})
