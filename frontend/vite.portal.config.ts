import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const proxy = {
  '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false },
  '/sanctum': { target: 'http://127.0.0.1:8000', changeOrigin: false },
  '/storage': { target: 'http://127.0.0.1:8000', changeOrigin: false },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: 'dist/portal', emptyOutDir: true, rollupOptions: { input: { index: 'portal.html' } } },
  server: { port: 5176, cors: false, allowedHosts: ['.trycloudflare.com'], proxy },
  preview: { port: 4176, cors: false, allowedHosts: ['.trycloudflare.com'], proxy },
})
