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