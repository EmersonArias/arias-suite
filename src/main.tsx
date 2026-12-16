// Preview-only entry point: actual hotel data under the signed-in user's existing RLS.
import React, { useEffect, useState } from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes, Link, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './features/auth/context/AuthProvider'
import LoginPage from './features/auth/pages/LoginPage'
import { ariasAuth } from './core/auth/authService'
import { isDemoUser } from './core/access/demoReadOnly'
import { supabase } from './lib/supabase'
import { PamDashboard, PamErrorBoundary } from './features/maintenance/pages/PamDashboard'
import { load, loadCounts } from './features/maintenance/pages/MaintenancePamPage'
import PumpUnitManager from './features/technicalbooks/PumpUnitManager'
import './index.css'

type Hotel = { id:string; name:string; code:string }
function ReviewPam({pumps=false}:{pumps?:boolean}) {
  const {session,loading}=useAuth()
  const [hotels,setHotels]=useState<Hotel[]>([])
  const [hotelId,setHotelId]=useState('')
  const [error,setError]=useState('')
  const [checking,setChecking]=useState(true)
  const userId=session?.user.id
  useEffect(()=>{
    let active=true
    setHotels([]);setHotelId('');setError('');setChecking(true)
    if(!userId){setChecking(false);return}
    if(isDemoUser(userId)){setError('La cuenta PRUEBA no tiene acceso a los datos del PAM.');setChecking(false);return}
    async function check(){
      const access=await supabase.rpc('has_suite_access')
      if(access.error||access.data!==true)throw new Error('No se pudo verificar el acceso autorizado a Arias Suite.')
      const list=await supabase.from('hotels').select('id,name,code').eq('active',true).order('name')
      if(list.error)throw new Error(list.error.message)
      const visible=(await Promise.all((list.data||[]).map(async (h:Hotel)=>{
        const permission=await supabase.rpc('has_hotel_permission',{target_hotel_id:h.id,permission_code:'maintenance.view'})
        return !permission.error&&permission.data===true?h:null
      }))).filter((h):h is Hotel=>h!==null)
      const current=await supabase.rpc('get_active_hotel')
      const currentId=current.error?undefined:(current.data?.[0]??current.data)?.id
      if(!visible.length)throw new Error('No hay hoteles con permiso de consulta de mantenimiento.')
      if(active){setHotels(visible);setHotelId(visible.find(h=>h.id===currentId)?.id||visible[0].id)}
    }
    check().catch(e=>{if(active)setError(e instanceof Error?e.message:'No se pudo consultar el hotel.')}).finally(()=>{if(active)setChecking(false)})
    return ()=>{active=false}
  },[userId])
  if(loading)return <p role="status" className="p-6">Comprobando sesión…</p>
  if(!session)return <Navigate to="/login" replace />
  const hotel=hotels.find(h=>h.id===hotelId)||null
  return <main className="min-h-screen bg-slate-100">
    <div className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <div><strong>PRUEBAS · DATOS REALES · SOLO CONSULTA</strong><p className="text-xs">No se permiten cambios en los registros. Producción no está siendo modificada.</p></div>
      <div className="flex items-center gap-3">{hotels.length>1&&<select aria-label="Seleccionar hotel" className="rounded border bg-white p-2" value={hotelId} onChange={e=>setHotelId(e.target.value)}>{hotels.map(h=><option key={h.id} value={h.id}>{h.name}</option>)}</select>}<button type="button" className="rounded-lg border border-amber-300 bg-white px-3 py-2 font-semibold" onClick={()=>void ariasAuth.signOut('local').then(()=>window.location.replace('/login'))}>Cerrar sesión</button></div>
    </div>
    {checking?<p role="status" className="p-6">Verificando permisos del hotel…</p>:error?<div role="alert" className="m-4 rounded-xl border bg-white p-5">{error}</div>:hotel&&<PamErrorBoundary key={userId+':'+hotel.id}>{pumps?<PumpUnitManager hotelId={hotel.id} hotelName={hotel.name} preview/>:<PamDashboard hotel={hotel} loadDataset={load} loadCounts={loadCounts} />}</PamErrorBoundary>}
  </main>
}
function Restricted(){const {session,loading}=useAuth();const location=useLocation();if(loading)return <p role="status" className="p-6">Comprobando sesión…</p>;if(!session)return <Navigate to="/login" replace />;return <section className="mx-auto max-w-xl rounded-xl bg-white p-6 text-slate-800"><h1 className="text-xl font-bold">Vista de consulta del PAM</h1><p className="mt-2">Los detalles editables y demás módulos están deshabilitados en este entorno. No se pueden guardar revisiones ni modificar planes.</p><p className="mt-2 text-xs text-slate-500">{location.pathname}</p><Link to="/maintenance/pam" className="mt-4 inline-block rounded-lg bg-sky-800 px-4 py-2 text-white">Volver al PAM</Link></section>}
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><BrowserRouter><AuthProvider><Routes>
  <Route path="/login" element={<LoginPage/>}/>
  <Route path="/" element={<Navigate to="/maintenance/pam" replace />}/>
  <Route path="/maintenance" element={<Navigate to="/maintenance/pam" replace />}/>
  <Route path="/maintenance/pam" element={<ReviewPam/>}/>
  <Route path="/registros-tecnicos/libros/bombas" element={<ReviewPam pumps/>}/>
  <Route path="/registros-tecnicos/catalogo/bombas" element={<ReviewPam pumps/>}/>
  <Route path="/registros-tecnicos/libros/plan-anual" element={<ReviewPam/>}/>
  <Route path="*" element={<Restricted/>}/>
</Routes></AuthProvider></BrowserRouter></React.StrictMode>)
