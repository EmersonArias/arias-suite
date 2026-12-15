import { createClient } from '@supabase/supabase-js'
import { createDemoReadOnlyFetch } from '../core/access/demoReadOnly'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
let currentUserId: string | null = null

// Preview-only client guard. RLS and normal session authorization remain in force.
// The preview itself cannot send mutations to hotel tables, storage or business RPCs.
const backend = new URL(supabaseUrl).origin
const readRpc = new Set(['has_suite_access','has_hotel_permission','get_active_hotel','is_platform_admin'])
const previewFetch: typeof fetch = async (input, init) => {
  const request = input instanceof Request ? input : null
  const url = new URL(request?.url ?? String(input), window.location.origin)
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
  if (url.origin === backend) {
    const path = url.pathname
    const rpc = path.match(/^\/rest\/v1\/rpc\/([^/]+)$/)?.[1]
    const allowed = rpc ? readRpc.has(rpc)
      : path.startsWith('/rest/v1/') ? ['GET','HEAD','OPTIONS'].includes(method)
      : path === '/functions/v1/auth-login' ? method === 'POST'
      : path === '/auth/v1/token' || path === '/auth/v1/logout' ? method === 'POST'
      : path === '/auth/v1/user' && method === 'GET'
    if (!allowed) return new Response(JSON.stringify({code:'PREVIEW_READ_ONLY',message:'Vista de pruebas: operaciones de escritura deshabilitadas.'}),{status:403,headers:{'Content-Type':'application/json'}})
  }
  return globalThis.fetch(input,init)
}
export const supabase = createClient(
  supabaseUrl,
  supabaseAnonKey,
  {
    global: { fetch: createDemoReadOnlyFetch(supabaseUrl, previewFetch, () => currentUserId) },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: window.localStorage,
    },
  },
)

supabase.auth.onAuthStateChange((_event, session) => { currentUserId = session?.user.id ?? null })
