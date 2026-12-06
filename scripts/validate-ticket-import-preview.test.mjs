import test from 'node:test'
import assert from 'node:assert/strict'
import {parseTicketCsv,summarizeReport,readTicketPreview,demoTicketCsv} from '../src/features/maintenance/ticketImportPreview.ts'
test('demo y deduplicación',()=>{
 const r=summarizeReport(parseTicketCsv(demoTicketCsv),{'pisos@example.invalid':'Pisos','recepcion@example.invalid':'Recepción'})
 assert.equal(r.unique,2);assert.equal(r.duplicates,1);assert.equal(r.counts.Pisos,1);assert.equal(r.unknown.length,0)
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
