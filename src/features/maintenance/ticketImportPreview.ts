// Pure local parser. No network, persistence, or access to report URLs.
export type ReportRow = Record<string,string>
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')
const aliases={
 reference:['numticket','numeroticket','referencia','ticket','idticket'],
 category:['categoria','category'],
 subcategory:['subcategoria','subcategory'],
 source:['creadopor','createdby','origen','usuario'],
 status:['estado','estadodescripcion','status'],
 priority:['criticidad','prioridad','priority']
}
function value(row:ReportRow,keys:string[]){return Object.entries(row).find(([k])=>keys.includes(norm(k)))?.[1]?.trim()??''}
export function normalizeSender(s:string){return s.trim().toLowerCase()}
export function summarizeReport(rows:ReportRow[],mapping:Record<string,string>){
 const refs=new Set<string>(),unknown=new Set<string>(),counts:Record<string,number>=Object.create(null)
 let duplicates=0,invalid=0
 for(const row of rows){
  const ref=value(row,aliases.reference)
  if(!ref){invalid++;continue}
  if(refs.has(ref.toUpperCase())){duplicates++;continue}
  refs.add(ref.toUpperCase())
  const sender=normalizeSender(value(row,aliases.source))
  const department=sender&&Object.hasOwn(mapping,sender)?mapping[sender]:'Sin identificar'
  if(sender&&department==='Sin identificar')unknown.add(sender)
  counts[department]=(counts[department]??0)+1
 }
 return {total:rows.length,unique:refs.size,duplicates,invalid,unknown:[...unknown].sort(),counts}
}
function tokenize(input:string,delimiter:string){
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false
 const text=input.replace(/^\uFEFF/,'')
 for(let i=0;i<text.length;i++){
  const c=text[i]
  if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++}else if(quoted||!field)quoted=!quoted;else field+=c}
  else if(!quoted&&c===delimiter){row.push(field);field=''}
  else if(!quoted&&(c==='\r'||c==='\n')){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(v=>v.trim()))rows.push(row);row=[];field=''}
  else field+=c
 }
 if(quoted)throw Error('El CSV contiene una comilla sin cerrar.')
 row.push(field);if(row.some(v=>v.trim()))rows.push(row)
 return rows
}
export function parseTicketCsv(input:string):ReportRow[]{
 for(const sep of [',',';','\t']){
  let grid:string[][]
  try{grid=tokenize(input,sep)}catch{continue}
  const index=grid.slice(0,20).findIndex(r=>r.some(h=>aliases.reference.includes(norm(h)))&&r.length>=2)
  if(index<0)continue
  const headers=grid[index].map(h=>h.trim())
  if(new Set(headers.map(norm)).size!==headers.length)throw Error('Hay encabezados duplicados en el informe.')
  return grid.slice(index+1).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])))
 }
 throw Error('No se encuentra una columna de referencia o número de ticket. Exporta el informe en CSV.')
}
export function parseTicketXml(input:string):ReportRow[]{
 if(/<!DOCTYPE|<!ENTITY/i.test(input))throw Error('XML con declaración externa no admitido.')
 const doc=new DOMParser().parseFromString(input,'application/xml')
 if(doc.querySelector('parsererror'))throw Error('El XML no es válido.')
 if(doc.documentElement.localName==='service'||Array.from(doc.getElementsByTagName('*')).some(e=>e.localName==='collection'&&e.hasAttribute('href')))throw Error('Es una definición de fuente de datos, no un informe exportado. No se realizará ninguna conexión.')
 const rows:ReportRow[]=[]
 for(const e of Array.from(doc.getElementsByTagName('*'))){
  const values:ReportRow=Object.fromEntries(Array.from(e.attributes).map(a=>[a.localName,a.value]))
  for(const child of Array.from(e.children))if(child.children.length===0)values[child.localName]=child.textContent??''
  if(value(values,aliases.reference))rows.push(values)
 }
 if(!rows.length)throw Error('No se han localizado registros con referencia. Exporta el informe en CSV.')
 return rows
}
export async function readTicketPreview(file:File){
 if(file.size>15*1024*1024)throw Error('El archivo supera el límite local de 15 MB.')
 const ext=file.name.split('.').pop()?.toLowerCase()
 if(ext==='atomsvc')throw Error('Un archivo .atomsvc contiene la conexión al informe, no los tickets. Exporta CSV o XML con datos.')
 if(ext!=='csv'&&ext!=='xml')throw Error('Formato no disponible en esta primera vista previa. Utiliza CSV o XML.')
 const bytes=await file.arrayBuffer()
 const b=new Uint8Array(bytes)
 const encoding=b[0]===255&&b[1]===254?'utf-16le':b[0]===254&&b[1]===255?'utf-16be':'utf-8'
 let input=new TextDecoder(encoding).decode(bytes)
 if(encoding==='utf-8'&&input.includes('\uFFFD'))input=new TextDecoder('windows-1252').decode(bytes)
 return ext==='csv'?parseTicketCsv(input):parseTicketXml(input)
}
export const demoTicketCsv='Num Ticket,Categoría,Sub Categoría,Creado Por,Estado\nDEMO-001,Planta 14,1405,pisos@example.invalid,Pendiente\nDEMO-002,Planta 12,1203,recepcion@example.invalid,En curso\nDEMO-001,Planta 14,1405,pisos@example.invalid,Pendiente'
