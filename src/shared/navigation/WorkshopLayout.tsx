import { useEffect, useState } from 'react'
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Home } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useHotelScope } from '../context/HotelScopeContext'
import { ariasAuth } from '../../core/auth/authService'
import { canNavigateInSuite } from './navigationGuard'
import WorkshopMessages from '../../features/maintenance/components/WorkshopMessages'
import WorkshopDashboard from './WorkshopDashboard'
import { defaultWorkshopModules, workshopModules, workshopPathAllowed } from './workshopMode'

export default function WorkshopLayout(){
 const {hotel}=useHotelScope()
 const location=useLocation()
 const navigate=useNavigate()
 const [settings,setSettings]=useState<{hotelId:string;enabled:string[];error:string}|null>(null)
 useEffect(()=>{
  let active=true
  const hotelId=hotel?.id
  if(!hotelId)return
  async function load(){
   const r=await supabase.from('workshop_settings').select('enabled_modules').eq('hotel_id',hotelId!).maybeSingle()
   if(active)setSettings({hotelId:hotelId!,enabled:r.error?[]:(r.data?.enabled_modules??defaultWorkshopModules),error:r.error?'No se pudo consultar la configuración del taller.':''})
  }
  void load()
  const timer=window.setInterval(()=>void load(),60000)
  return()=>{active=false;window.clearInterval(timer)}
 },[hotel?.id])
 const data=settings?.hotelId===hotel?.id?settings:null
 const enabled=data?.enabled??[]
 if(data&&!data.error&&!workshopPathAllowed(location.pathname,enabled))return <Navigate to="/" replace/>
 return <div className="workshop-terminal">
  <header className="workshop-header"><Link to="/" className="workshop-action" onClick={e=>{if(!canNavigateInSuite())e.preventDefault()}}><Home size={24}/> Inicio</Link><strong>Arias Suite · Taller</strong><button className="workshop-action" onClick={()=>{if(canNavigateInSuite())void ariasAuth.signOut().then(()=>navigate('/login',{replace:true}))}}>Cerrar sesión</button></header>
  {enabled.includes('messages')&&<WorkshopMessages bannerOnly/>}
  {!data?<main className="p-6" role="status">Cargando configuración del terminal…</main>:data.error?<main className="p-6" role="alert">{data.error}</main>:location.pathname==='/'?<main className="workshop-home"><h1>Centro de mantenimiento</h1><div className="workshop-grid">{workshopModules.filter(m=>enabled.includes(m.id)).map(m=><Link className="workshop-tile" key={m.id} to={m.href}>{m.label}</Link>)}</div>{(enabled.includes('tickets')||enabled.includes('board'))&&<WorkshopDashboard enabled={enabled}/>} {enabled.includes('messages')&&<WorkshopMessages/>}</main>:<main id="suite-content" tabIndex={-1} className="workshop-content"><Outlet/></main>}
 </div>
}
