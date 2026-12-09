import {supabase} from '../../lib/supabase'

// Always ask the server about the current authenticated user. Never infer
// platform administration from a login name or from a terminal's local state.
export async function checkPlatformAdmin(userId:string){
 const first=await supabase.rpc('is_platform_admin')
 if(!first.error)return {allowed:first.data===true,error:null}
 const fallback=await supabase.from('platform_admins').select('active').eq('user_id',userId).maybeSingle()
 if(fallback.error)return {allowed:false,error:fallback.error}
 return {allowed:fallback.data?.active===true,error:null}
}
