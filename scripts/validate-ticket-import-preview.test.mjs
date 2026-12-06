import test from 'node:test'
import assert from 'node:assert/strict'
import {parseTicketCsv,summarizeReport,readTicketPreview,demoTicketCsv,inferDepartment,parseReportDate,dateBounds,listTickets,inspectTicketFiles,recommendFile} from '../src/features/maintenance/ticketImportPreview.ts'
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

import {zipSync,strToU8} from 'fflate'
function sampleWorkbook(){
 const data={
  '[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':'<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Tickets" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml':'<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+[
   ['TICKETING MANTENIMIENTO'],
   ['Num Ticket','Centro','Categoría','Sub Categoría','Creado Por','TIC Descripción','Fecha Creacion','Estado','Ubicación'],
   ['M26-000001','Hotel de prueba','Planta 14','1405','hsk.zero@example.invalid','Revisar grifo','06/12/2026','Asignado','Baño'],
   ['M26-000002','Hotel de prueba','Planta 15','1502','gm@example.invalid','Revisar puerta','05/12/2026','Pendiente','Entrada']
  ].map((row,i)=>'<row r="'+(i+1)+'">'+row.map((cell,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t>'+cell+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>'
 }
 return new File([zipSync(Object.fromEntries(Object.entries(data).map(([k,v])=>[k,strToU8(v)])))],'tickets-prueba.xlsx')
}
test('Excel real con encabezado de informe, referencias y ubicación',async()=>{
 const rows=await readTicketPreview(sampleWorkbook())
 const items=listTickets(rows,{})
 assert.equal(items.length,2)
 assert.equal(items[0].reference,'M26-000001')
 assert.equal(items[0].subcategory,'1405')
 assert.equal(items[0].location,'Baño')
 assert.equal(items[0].center,'Hotel de prueba')
 assert.equal(items[0].description,'Revisar grifo')
 assert.equal(items[0].department,'Pisos')
 assert.equal(items[0].date,'2026-12-06')
})
test('selección múltiple clasifica Excel, CSV y fuente sin conectar ni mezclar',async()=>{
 const files=await inspectTicketFiles([sampleWorkbook(),new File([demoTicketCsv],'tickets.csv'),new File(['no abrir enlace'],'tickets.atomsvc')])
 assert.deepEqual(files.map(f=>f.kind),['data','data','source'])
 assert.equal(files[2].rows.length,0)
 assert.ok([0,1].includes(recommendFile(files)))
 assert.equal(listTickets(files[0].rows,{}).length,2)
 assert.equal(listTickets(files[1].rows,{}).length,4)
})
test('conserva referencia y ubicación; omite origen y enmascara correo en descripción',()=>{
 const row=listTickets(parseTicketCsv('Num Ticket,Sub Categoría,Ubicación,Creado Por,TIC Descripción,Adjuntos\nM26-000123,0501,Baño,gm@example.invalid,Revisar con contacto@example.invalid,privado'),{})[0]
 assert.equal(row.reference,'M26-000123');assert.equal(row.subcategory,'0501');assert.equal(row.location,'Baño')
 assert.equal(row.description,'Revisar con [correo omitido]');assert.equal(Object.hasOwn(row,'sender'),false);assert.equal(Object.hasOwn(row,'Adjuntos'),false)
})
