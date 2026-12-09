import fs from 'node:fs/promises'
import path from 'node:path'
import ts from 'typescript'
import test from 'node:test'
import assert from 'node:assert/strict'
const toUrl=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64')
const transpile=s=>ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText
const nav=await fs.readFile('src/shared/navigation/suiteNavigation.ts','utf8')
const navUrl=toUrl(transpile(nav))
const catalog=await import(navUrl)
const source=await fs.readFile('src/features/maintenance/components/WorkshopColorIcon.tsx','utf8')
const assetModule=source.slice(0,source.indexOf('export default function WorkshopColorIcon')).replace("'../../../shared/navigation/suiteNavigation'",JSON.stringify(navUrl))
const {workshopIconAssets}=await import(toUrl(transpile(assetModule)))
test('Workshop uses the exact same original assets as home favorites',async()=>{
 for(const [name,id] of Object.entries({led:'led',fan:'fancoils',registers:'records',calendar:'schedule',pending:'pending-list',materials:'materials'})){
  assert.equal(workshopIconAssets[name],catalog.shortcutCatalog.find(item=>item.id===id).icon)
 }
 for(const icon of Object.values(workshopIconAssets)){
  assert.match(icon,/\/assets\/(?:maintenance|record)-icons-3d\/[^/]+\.webp$/)
  const data=await fs.readFile(path.join('public',icon))
  assert.equal(data.subarray(8,12).toString(),'WEBP')
 }
})
test('Admin check is authoritative and falls back only on errors',async()=>{
 const code=await fs.readFile('src/core/access/checkPlatformAdmin.ts','utf8')
 async function run(first,fallback){
  const mock='export const supabase={rpc:async()=>('+JSON.stringify(first)+'),from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>('+JSON.stringify(fallback)+')})})})};'
  const {checkPlatformAdmin}=await import(toUrl(transpile(code.replace("'../../lib/supabase'",JSON.stringify(toUrl(mock))))))
  return checkPlatformAdmin('user')
 }
 assert.equal((await run({data:true,error:null},{data:null,error:null})).allowed,true)
 assert.equal((await run({data:false,error:null},{data:{active:true},error:null})).allowed,false)
 assert.equal((await run({data:null,error:{message:'offline'}},{data:{active:true},error:null})).allowed,true)
 const denied=await run({data:null,error:{message:'offline'}},{data:null,error:{message:'offline'}})
 assert.equal(denied.allowed,false);assert.ok(denied.error)
})
test('Admin shortcuts remain admin-gated and terminal route separate',async()=>{
 const sidebar=await fs.readFile('src/shared/navigation/SuiteLayout.tsx','utf8')
 const home=await fs.readFile('src/pages/Books/BooksPage.tsx','utf8')
 const gate=await fs.readFile('src/shared/navigation/WorkshopTerminalGate.tsx','utf8')
 assert.match(sidebar,/\!hotelLoading && isPlatformAdmin && <div[\s\S]*?to="\/users"[\s\S]*?to="\/roles"/)
 assert.match(home,/\{isPlatformAdmin&&<>[\s\S]*?navigate\('\/users'\)[\s\S]*?navigate\('\/roles'\)/)
 assert.match(gate,/result\.terminal&&location\.pathname!==['"]\/taller\/terminal/)
})
