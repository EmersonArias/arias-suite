import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const version=process.env.VERCEL_GIT_COMMIT_SHA||'local-'+Date.now()
export default defineConfig({
  define:{__ARIAS_BUILD_VERSION__:JSON.stringify(version)},
  plugins: [
    react(),
    tailwindcss(),
    {name:'arias-build-version',apply:'build',generateBundle(){this.emitFile({type:'asset',fileName:'arias-build-version.json',source:JSON.stringify({version})})}},
  ],
})