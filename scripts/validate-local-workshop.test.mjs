import test from 'node:test'
import assert from 'node:assert/strict'
import {localWorkshopKey,parseWorkshopEntries,addWorkshopEntry,toggleWorkshopEntry,filterWorkshopEntries} from '../src/features/maintenance/localWorkshopEntries.ts'
const timestamp='2026-12-06T12:00:00Z'
const entry={id:'test-id',kind:'BOARD',title:'Test',body:'',assignee:'',priority:'NORMAL',due:'',createdAt:timestamp,updatedAt:timestamp,done:false}
test('local notes are scoped to account and hotel',()=>{assert.notEqual(localWorkshopKey('h1','u1'),localWorkshopKey('h2','u1'));assert.notEqual(localWorkshopKey('h1','u1'),localWorkshopKey('h1','u2'));assert.deepEqual(parseWorkshopEntries(null),[])})
test('persistence round trip and board completion',()=>{const entries=addWorkshopEntry([],entry);const read=parseWorkshopEntries(JSON.stringify(entries));assert.deepEqual(read,entries);const closed=toggleWorkshopEntry(read,entry.id,timestamp);assert.equal(filterWorkshopEntries(closed,'BOARD','OPEN','').length,0);assert.equal(filterWorkshopEntries(closed,'BOARD','DONE','test').length,1);assert.equal(toggleWorkshopEntry(closed,entry.id,timestamp)[0].done,false)})
test('log entries are independent and cannot be marked complete',()=>{const log={...entry,id:'log-id',kind:'LOG',title:'Log'};const entries=addWorkshopEntry([entry],log);assert.equal(filterWorkshopEntries(entries,'LOG','ALL','').length,1);assert.equal(filterWorkshopEntries(entries,'BOARD','ALL','').length,1);assert.deepEqual(toggleWorkshopEntry(entries,log.id,timestamp),entries)})
test('invalid or duplicate local records are not overwritten',()=>{assert.throws(()=>parseWorkshopEntries('{'));assert.throws(()=>parseWorkshopEntries('[{}]'));assert.throws(()=>addWorkshopEntry([entry],entry))})
