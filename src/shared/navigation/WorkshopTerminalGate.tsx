
import {useEffect,useState,type ReactNode} from 'react'
import {Navigate,useLocation} from 'react-router-dom'
import {useAuth} from '../../features/auth/context/AuthProvider'
import {isDemoUser} from '../../core/access/demoReadOnly'
import {supabase} from '../../lib/supabase'
export default function WorkshopTerminalGate({children}:{children:ReactNode}){
 const {session,loading}=useAuth()
 const location=useLocation()
 const publicPath=['/login','/activate','/forgot-password','/update-password'].includes(location.pathname)
 const userId=session?.user.id
 const check=!!userId&&!isDemoUser(userId)&&!publicPath
 const [result,setResult]=useState<{userId:string;terminal:boolean|null}|null>(null)
 const [retry,setRetry]=useState(0)
 useEffect(()=>{
  if(!check||!userId)return
  let active=true
  void supabase.rpc('workshop_terminal_mode').then(r=>{if(active)setResult({userId,terminal:r.error?null:r.data===true})},()=>{if(active)setResult({userId,terminal:null})})
  return()=>{active=false}
 },[check,userId,retry])
 if(!check||loading)return children
 if(!result||result.userId!==userId)return <main className="p-6 text-center">Comprobando acceso…</main>
 if(result.terminal===null)return <main className="p-6 text-center space-y-3"><p>No se pudo verificar el acceso. La sesión se conserva.</p><button className="rounded-lg border bg-white px-4 py-3" onClick={()=>{setResult(null);setRetry(n=>n+1)}}>Reintentar</button></main>
 if(result.terminal&&location.pathname!=='/taller/terminal')return <Navigate to="/taller/terminal" replace/>
 if(!result.terminal&&location.pathname==='/taller/terminal')return <Navigate to="/taller" replace/>
 return children
}
