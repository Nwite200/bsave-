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
  build: { outDir: 'dist/website', emptyOutDir: true, rollupOptions: { input: { index: 'website.html' } } },
  server: { port: 5175, cors: false, allowedHosts: ['.trycloudflare.com'], proxy },
  preview: { port: 4175, cors: false, allowedHosts: ['.trycloudflare.com'], proxy },
})
