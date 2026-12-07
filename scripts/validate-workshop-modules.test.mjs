import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeWorkshopModules,workshopTiles,workshopGridClass,workshopModules} from '../src/features/maintenance/workshopModules.ts'
test('empty configuration shows no tiles',()=>{assert.deepEqual(normalizeWorkshopModules([]),[]);assert.deepEqual(workshopTiles([]),[])})
test('unrecognized module or malformed payload is rejected',()=>{for(const value of [null,{},['UNKNOWN'],[null]])assert.throws(()=>normalizeWorkshopModules(value))})
test('catalog normalizes order and deduplicates',()=>{assert.deepEqual(normalizeWorkshopModules(['LED','LOG','LED']),['LOG','LED'])})
test('diary and messages independently enabled; combined only when both active',()=>{assert.deepEqual(workshopTiles(['LOG']).map(x=>x.id),['LOG']);assert.deepEqual(workshopTiles(['MESSAGES']).map(x=>x.id),['MESSAGES']);assert.deepEqual(workshopTiles(['LOG','MESSAGES']).map(x=>x.name),['Bitácora y mensajes'])})
test('all 256 combinations show only selected modules, with no gaps or duplicate message tiles',()=>{for(let mask=0;mask<256;mask++){const ids=workshopModules.filter((_,i)=>mask&(1<<i)).map(x=>x.id);const tiles=workshopTiles(ids);assert.ok(tiles.every(x=>ids.includes(x.id)));assert.equal(tiles.length,ids.length-Number(ids.includes('TEAM'))-Number(ids.includes('LOG')&&ids.includes('MESSAGES')));assert.equal(new Set(tiles.map(x=>x.id)).size,tiles.length)}})
test('layout adapts to number of visible tiles',()=>{assert.match(workshopGridClass(1),/grid-cols-1/);assert.match(workshopGridClass(2),/grid-cols-2/);assert.match(workshopGridClass(3),/sm:grid-cols-3/);assert.match(workshopGridClass(4),/lg:grid-cols-4/);assert.match(workshopGridClass(7),/lg:grid-cols-4/)})
