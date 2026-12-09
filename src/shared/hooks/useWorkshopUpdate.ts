import { useEffect,useState } from 'react'
import { supabase } from '../../lib/supabase'
declare const __ARIAS_BUILD_VERSION__:string
export function useWorkshopUpdate(enabled:boolean){
 const [nextVersion,setNextVersion]=useState('')
 const [updating,setUpdating]=useState(false)
 useEffect(()=>{
  if(!enabled)return
  let active=true,busy=false
  async function check(){
   if(busy)return
   busy=true
   try{
    const response=await fetch('/arias-build-version.json',{cache:'no-store',credentials:'same-origin'})
    if(!response.ok)return
    const data=await response.json() as {version?:unknown}
    if(active&&typeof data.version==='string'&&/^[a-zA-Z0-9._-]{1,100}$/.test(data.version)&&data.version!==__ARIAS_BUILD_VERSION__)setNextVersion(data.version)
   }catch{/* Offline or older release: do not reload or disturb the session. */}
   finally{busy=false}
  }
  void check()
  const timer=window.setInterval(()=>void check(),60000)
  return()=>{active=false;window.clearInterval(timer)}
 },[enabled])
 useEffect(()=>{
  if(!enabled||!nextVersion)return
  let active=true
  // Only the dashboard uses this hook; never reload a draft form.
  const key='arias:workshop-auto-reload:'+nextVersion
  const timer=window.setTimeout(async()=>{
   try{
    if(window.sessionStorage.getItem(key)||document.querySelector('[data-workshop-update-hold="true"]'))return
    const {data,error}=await supabase.auth.getSession()
    if(!active||error||!data.session||!data.session.user.id)return
    // Ensure the next navigation will have a usable session.
    const verified=await supabase.auth.getUser()
    if(!active||verified.error||verified.data.user?.id!==data.session.user.id||document.querySelector('[data-workshop-update-hold="true"]'))return
    window.sessionStorage.setItem(key,'1')
    setUpdating(true)
    window.location.reload()
   }catch{/* Leave the touch refresh control available. */}
  },12000)
  return()=>{active=false;window.clearTimeout(timer)}
 },[enabled,nextVersion])
 return {nextVersion,updating}
}
