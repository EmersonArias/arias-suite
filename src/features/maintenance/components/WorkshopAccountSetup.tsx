
import {useEffect,useState} from 'react'
import {Link} from 'react-router-dom'
import {KeyRound,UserRoundPlus} from 'lucide-react'
import {supabase} from '../../../lib/supabase'
const action='inline-flex min-h-11 items-center gap-2 justify-center rounded-lg border bg-white px-3 py-2 font-semibold text-slate-800'
export default function WorkshopAccountSetup({hotelId,hotelName}:{hotelId:string;hotelName:string}){
 const [status,setStatus]=useState<'LOADING'|'ABSENT'|'EXISTS'|'ERROR'>('LOADING')
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[code,setCode]=useState('')
 useEffect(()=>{
  let active=true
  setCode('');setError('');setStatus('LOADING')
  void supabase.from('profiles').select('id').eq('login_identifier','TALLER').maybeSingle().then(r=>{if(active)setStatus(r.error?'ERROR':r.data?'EXISTS':'ABSENT')})
  return()=>{active=false}
 },[hotelId])
 async function create(){
  if(busy||status!=='ABSENT')return
  setBusy(true);setError('')
  try{
   const role=await supabase.from('roles').select('id').eq('code','TERMINAL_TALLER').eq('active',true).single()
   if(role.error||!role.data)throw Error('El rol Terminal Taller todavía no está disponible.')
   const {data,error:err}=await supabase.functions.invoke('admin-create-user',{body:{full_name:'Taller',login_identifier:'TALLER',assignments:[{hotel_id:hotelId,role_id:role.data.id}]}})
   if(err||!data?.id||!data?.activation_code)throw Error('No se pudo confirmar la creación. Comprueba el usuario en Administración antes de repetir.')
   setCode(data.activation_code);setStatus('EXISTS')
  }catch(e){setError(e instanceof Error?e.message:'No se pudo crear la cuenta.');setStatus('ERROR')}
  finally{setBusy(false)}
 }
 return <section data-workshop-update-hold={busy||!!code?"true":undefined} className="rounded-xl border bg-white p-3 space-y-2">
 <div className="flex items-center justify-between flex-wrap gap-2"><h2 className="flex items-center gap-2 font-bold"><KeyRound size={20}/>Cuenta del TPV</h2>{status==='ABSENT'?<button className={action} disabled={busy} onClick={()=>void create()}><UserRoundPlus size={20}/>{busy?'Creando…':'Crear cuenta TALLER'}</button>:status==='EXISTS'||status==='ERROR'?<Link className={action} to="/users">Administrar usuarios</Link>:<span className="text-sm">Comprobando cuenta…</span>}</div>
 <p className="text-sm text-slate-600">Usuario: <strong>TALLER</strong> · {hotelName}. Solo consulta de turnos, pizarra y bitácora; sin acceso a administración. El PIN individual para escribir sigue pendiente.</p>
 {code&&<div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 space-y-2"><strong>Cuenta creada. Código de activación de un solo uso:</strong><code className="block break-all select-all text-lg font-bold">{code}</code><p className="text-sm">Guárdalo de forma privada. Abre Arias Suite en una ventana privada o en otro dispositivo sin sesión iniciada, pulsa Activar usuario, introduce TALLER, este código y la contraseña que tú elijas. No uses Activar usuario desde tu sesión de administrador.</p><button className={action} onClick={()=>setCode('')}>Ocultar código</button></div>}
 {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 {status==='EXISTS'&&!code&&<p className="text-sm">Para configurar o recuperar la contraseña utiliza Administración de usuarios y Generar código de acceso. La contraseña existente no se muestra.</p>}
 </section>
}
