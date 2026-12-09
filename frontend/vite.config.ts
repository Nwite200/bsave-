import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const proxy = {
  '/api': { target: 'http://127.0.0.1:8000', changeOrigin: false },
  '/sanctum': { target: 'http://127.0.0.1:8000', changeOrigin: false },
  '/storage': { target: 'http://127.0.0.1:8000', changeOrigin: false },
}

/** Security headers for the compiled app shell served by `vite preview`. */
function appSecurityHeaders(): Plugin {
  return {
    name: 'app-security-headers',
    configurePreviewServer(server) {
      server.middlewares.use((_req, res, next) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('X-Frame-Options', 'DENY')
        res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
        res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()')
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https: wss:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
        )
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), appSecurityHeaders()],
  build: { outDir: 'dist/customer', emptyOutDir: true, rollupOptions: { input: 'index.html' } },
  server: {
    port: 5173,
    // Let the Laravel API answer its own CORS preflights through the proxy.
    cors: false,
    // Cloudflare Quick Tunnels use random trycloudflare.com hostnames.
    allowedHosts: ['.trycloudflare.com'],
    proxy,
  },
  preview: {
    cors: false,
    allowedHosts: ['.trycloudflare.com'],
    proxy,
  },
})
