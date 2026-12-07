import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { existsSync,readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
registerHooks({
 resolve(specifier,context,nextResolve){
  if(specifier.startsWith('.')&&context.parentURL?.startsWith('file:')&&!/\.[a-z]+$/i.test(specifier)){
   for(const ext of ['.ts','.tsx']){
    const candidate=new URL(specifier+ext,context.parentURL)
    if(existsSync(fileURLToPath(candidate)))return nextResolve(candidate.href,context)
   }
  }
  return nextResolve(specifier,context)
 },
 load(url,context,nextLoad){
  if(url.endsWith('.tsx')){
   const source=ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
   return {format:'module',source,shortCircuit:true}
  }
  return nextLoad(url,context)
 }
})
const {default:Calendar}=await import('../src/features/staff/StaffCalendar.tsx')
const {hotelDay}=await import('../src/shared/maintenance/preventiveSchedule.ts')
const today=hotelDay()
const year=Number(today.slice(0,4))
const people=[{id:'one',display_name:'Uno',active:true},{id:'two',display_name:'Dos',active:true}]
const base={year,operators:people,days:[],holidays:[],operatorId:'ALL',onYearChange(){},onEditDay(){},setMode(){},setFocusDate(){},focusDate:today}
const render=(mode,extra={})=>renderToStaticMarkup(React.createElement(Calendar,{...base,mode,...extra}))
const count=html=>(html.match(/aria-current="date"/g)||[]).length
test('daily, weekly, monthly and yearly views mark exactly one current date',()=>{
 for(const mode of ['DIA','SEMANA','MES','ANO'])assert.equal(count(render(mode)),1,mode)
})
test('other years and months do not show today; holiday retains blue background',()=>{
 assert.equal(count(render('MES',{year:year-1,focusDate:(year-1)+today.slice(4)})),0)
 assert.equal(count(render('ANO',{year:year-1,focusDate:(year-1)+today.slice(4)})),0)
 const html=render('MES',{holidays:[today]})
 assert.match(html,/aria-current="date"[^>]+bg-blue-700[^>]+ring-amber-500/)
})
test('today highlights both staff cells without replacing status tones',()=>{
 const html=render('MES')
 for(const name of ['Uno','Dos']){
  const cell=html.match(new RegExp('aria-label="'+name+', '+today+'[^"]*"[^>]*>'))?.[0]
  assert.ok(cell,name);assert.ok(cell.includes('ring-amber-500'),name)
 }
})
test('hotel day respects Madrid midnight in summer and winter',()=>{
 assert.equal(hotelDay(new Date('2026-12-07T23:30:00Z')),'2026-12-08')
 assert.equal(hotelDay(new Date('2026-06-07T22:30:00Z')),'2026-06-08')
})

test('partial recovery displays work and recovery durations without changing the shift',()=>{
 const date='2026-05-26'
 const shift={id:'s',hotel_id:'h',operator_id:'one',work_date:date,state:'SHIFT',start_time:'10:00',end_time:'18:00',planned_minutes:480}
 const overtime=[{id:'e',hotel_id:'h',operator_id:'one',entry_date:'2026-04-02',entry_type:'EARNED',minutes:120},{id:'r',hotel_id:'h',operator_id:'one',entry_date:date,entry_type:'REST_TAKEN',minutes:120,compensates_entry_id:'e',linked_schedule_entry_id:null}]
 const html=render('MES',{year:2026,focusDate:date,days:[shift],overtime})
 const cell=html.match(/aria-label="Uno, 2026-05-26:[^"]*"[^>]*>[^]*?<\/button>/)?.[0]
 assert.ok(cell,"Antonio fixture date cell missing"); assert.match(cell,/10:00[-–]18:00/); assert.match(cell,/6 h de turno \+ R 2 h/)
 assert.match(html,/R 2 h/)
 const daily=render('DIA',{year:2026,focusDate:date,days:[shift],overtime})
 assert.match(daily,/6 h de turno \+ R 2 h/)
})

test('a newly saved partial recovery shows work and recovery durations in every calendar mode',()=>{
 const date='2026-05-26'
 const shift={id:'s',hotel_id:'h',operator_id:'one',work_date:date,state:'SHIFT',start_time:'10:00',end_time:'18:00',planned_minutes:480,comp_rest_minutes:120}
 const overtime=[{id:'e',hotel_id:'h',operator_id:'one',entry_date:'2026-04-02',entry_type:'EARNED',minutes:120},{id:'r',hotel_id:'h',operator_id:'one',entry_date:date,entry_type:'REST_TAKEN',minutes:120,compensates_entry_id:'e',linked_schedule_entry_id:'s'}]
 for(const mode of ['DIA','SEMANA','MES','ANO']){
  const html=render(mode,{year:2026,focusDate:date,days:[shift],overtime})
  assert.match(html,/6 h de turno \+ R 2 h/,mode)
 }
})