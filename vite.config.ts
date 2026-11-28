import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'

// Dev only: where the Vite dev server forwards /api. Not exposed to the bundle
// (no VITE_ prefix). Set DEV_API_TARGET in .env.local if the backend runs elsewhere.
const devEnv = loadEnv('development', process.cwd(), 'DEV_')
const devApiTarget = devEnv.DEV_API_TARGET || 'http://localhost:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    vueDevTools(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    proxy: {
      '/api': { target: devApiTarget, changeOrigin: true },
    },
  },
})
