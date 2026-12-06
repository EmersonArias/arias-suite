// Pure local parser. No network, persistence, or access to report URLs.
export type ReportRow = Record<string,string>
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')
const aliases={
 reference:['numticket','numeroticket','referencia','ticket','idticket','numerodeticket','numdeticket','ticketnumero','ticketreference','ticketnumber','nroticket','noticket','numerotique','ticnumero','ticnumticket','ticreferencia','ticnumeroticket'],
 category:['categoria','category','catnombre','nombrecategoria','categorianombre','catanombre'],
 subcategory:['subcategoria','subcategory','scanombre','nombresubcategoria','subcategorianombre'],
 source:['creadopor','createdby','origen','usuario','usuariocreador','emailcreador','creadoporemail'],
 status:['estado','estadodescripcion','descripcionestado','status','nombreestado','estnombre'],
 priority:['criticidad','prioridad','priority'],
 created:['fechacreacion','fechadecreacion','fechaalta','fecha','createdat','createddate'],
 changed:['fechaultimocambio','fechaultimoestado','fechaultimaactualizacion','updatedat'],
 description:['ticdescripcion','descripcion','description']
}
function headerMatches(header:string,keys:string[]){const n=norm(header);return keys.includes(n)||(['tic','ticket','tblticket'].some(prefix=>n.startsWith(prefix)&&keys.includes(n.slice(prefix.length))))}
function value(row:ReportRow,keys:string[]){return Object.entries(row).find(([k])=>headerMatches(k,keys))?.[1]?.trim()??''}
export function normalizeSender(s:string){return s.trim().toLowerCase()}
export const departments=['Pisos','Supervisión de Pisos','Recepción','Dirección','Control de calidad','Cocina','Restauración','Spa','Mantenimiento','Otros']
export function inferDepartment(sender:string){
 const [local,domain='']=normalizeSender(sender).split('@')
 const alias=local.replace(/[. _-]/g,'').replace(/(?:zero|cero|0)$/,'')
 const known:Record<string,string>={calidad:'Control de calidad',cocina:'Cocina',hck:'Pisos',hsk:'Pisos',pisos:'Pisos',recepcion:'Recepción',reception:'Recepción',gm:'Dirección',direccion:'Dirección',espacio:'Spa',spa:'Spa',supporthsk:'Supervisión de Pisos',supervisionpisos:'Supervisión de Pisos',restaurante:'Restauración',mantenimiento:'Mantenimiento'}
 if(alias==='hsk'&&domain.startsWith('support.'))return 'Supervisión de Pisos'
 return Object.hasOwn(known,alias)?known[alias]:'Sin identificar'
}
export function ticketDepartment(sender:string,mapping:Record<string,string>){
 return sender&&Object.hasOwn(mapping,sender)?mapping[sender]:inferDepartment(sender)
}
export function parseReportDate(input:string){
 const value=input.trim()
 let y:number,m:number,d:number
 const iso=value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s]|$)/)
 const european=value.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:[T\s]|$)/)
 if(iso){y=Number(iso[1]);m=Number(iso[2]);d=Number(iso[3])}
 else if(european){d=Number(european[1]);m=Number(european[2]);y=Number(european[3])}
 else return ''
 const dt=new Date(Date.UTC(y,m-1,d))
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===m-1&&dt.getUTCDate()===d?dt.toISOString().slice(0,10):''
}
export type DateRange='ALL'|'DAY'|'WEEK'|'MONTH'|'CUSTOM'
export function dateBounds(range:DateRange,anchor:string,start:string,end:string):[string,string]{
 if(range==='ALL')return ['','']
 if(range==='CUSTOM')return [start,end]
 const valid=parseReportDate(anchor)
 if(!valid)return ['','']
 if(range==='DAY')return [valid,valid]
 const dt=new Date(valid+'T00:00:00Z')
 if(range==='WEEK'){
  dt.setUTCDate(dt.getUTCDate()-((dt.getUTCDay()+6)%7))
  const first=dt.toISOString().slice(0,10);dt.setUTCDate(dt.getUTCDate()+6)
  return [first,dt.toISOString().slice(0,10)]
 }
 return [valid.slice(0,7)+'-01',new Date(Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth()+1,0)).toISOString().slice(0,10)]
}
export function listTickets(rows:ReportRow[],mapping:Record<string,string>){
 const seen=new Set<string>()
 return rows.flatMap(row=>{
  const reference=value(row,aliases.reference)
  if(!reference||seen.has(reference.toUpperCase()))return []
  seen.add(reference.toUpperCase())
  return [{reference,category:value(row,aliases.category),subcategory:value(row,aliases.subcategory),department:ticketDepartment(normalizeSender(value(row,aliases.source)),mapping),status:value(row,aliases.status)||'Sin estado',priority:value(row,aliases.priority)||'Sin criticidad',date:parseReportDate(value(row,aliases.created)),changed:parseReportDate(value(row,aliases.changed)),description:value(row,aliases.description)}]
 })
}
export function summarizeReport(rows:ReportRow[],mapping:Record<string,string>){
 const refs=new Set<string>(),unknown=new Set<string>(),counts:Record<string,number>=Object.create(null)
 let duplicates=0,invalid=0
 for(const row of rows){
  const ref=value(row,aliases.reference)
  if(!ref){invalid++;continue}
  if(refs.has(ref.toUpperCase())){duplicates++;continue}
  refs.add(ref.toUpperCase())
  const sender=normalizeSender(value(row,aliases.source))
  const department=ticketDepartment(sender,mapping)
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
  const index=grid.slice(0,40).findIndex(r=>r.some(h=>headerMatches(h,aliases.reference))&&r.length>=2)
  if(index<0)continue
  const headers=grid[index].map(h=>h.trim())
  if(new Set(headers.map(norm)).size!==headers.length)throw Error('Hay encabezados duplicados en el informe.')
  return grid.slice(index+1).map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]??''])))
 }
 // Some SSRS exports use generic Textbox names rather than visible captions.
 // Infer a reference only when exactly one column matches a known ticket pattern.
 for(const sep of [',',';','\t']){
  let grid:string[][]
  try{grid=tokenize(input,sep)}catch{continue}
  for(let i=0;i<Math.min(grid.length-1,40);i++){
   const headers=grid[i].map(h=>h.trim())
   if(headers.length<2||new Set(headers.map(norm)).size!==headers.length)continue
   const samples=grid.slice(i+1,i+21).filter(row=>row.length===headers.length)
   if(!samples.length)continue
   const candidates=headers.map((_,col)=>col).filter(col=>{
    const values=samples.map(row=>row[col]?.trim()).filter(Boolean)
    return values.length>=2&&values.every(v=>/^[A-Z]{1,5}\d{2,4}-\d{3,12}$/i.test(v))
   })
   if(candidates.length!==1)continue
   const col=candidates[0]
   if(/^[A-Z]{1,5}\d{2,4}-\d{3,12}$/i.test(headers[col]))continue
   headers[col]='Referencia'
   return grid.slice(i+1).filter(row=>row.length===headers.length).map(row=>Object.fromEntries(headers.map((h,j)=>[h,row[j]??''])))
  }
 }
 throw Error('No se reconoce la columna de referencia. Comprueba los encabezados del CSV en el Bloc de notas. Solo necesitamos los nombres de las columnas, no las filas de datos.')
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
export const demoTicketCsv='Num Ticket,Categoría,Sub Categoría,Creado Por,Fecha Creacion,Estado,Criticidad,TIC Descripción\nDEMO-001,Planta 14,1405,hck0@example.invalid,06/12/2026,Pendiente,Alta,Revisar grifo\nDEMO-002,Planta 12,1203,recepcion.0@example.invalid,05/12/2026,En curso,Media,Revisar iluminación\nDEMO-003,Cocina,Cocina,cocina0@example.invalid,01/12/2026,Pendiente,Baja,Revisar puerta\nDEMO-004,Planta 14,1406,hsk@support.example.invalid,25/11/2026,Cerrado,Media,Revisión de armario\nDEMO-001,Planta 14,1405,hck0@example.invalid,06/12/2026,Pendiente,Alta,Revisar grifo'
