import { createReadStream, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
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

/** Force the QA APK to download with the Android package MIME type. */
function apkDownload(): Plugin {
  const candidates = [
    fileURLToPath(new URL('./dist/BudgetS-Bank-QA.apk', import.meta.url)),
    fileURLToPath(new URL('./public/BudgetS-Bank-QA.apk', import.meta.url)),
  ]
  const serve = (req: { url?: string; method?: string }, res: { setHeader: (name: string, value: string | number) => void; end: () => void; statusCode: number }, next: () => void) => {
    const pathname = (req.url ?? '').split('?')[0]
    if (pathname !== '/BudgetS-Bank-QA.apk') {
      next()
      return
    }
    const file = candidates.find((candidate) => existsSync(candidate))
    if (!file) {
      next()
      return
    }
    const size = statSync(file).size
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/vnd.android.package-archive')
    res.setHeader('Content-Disposition', 'attachment; filename="BudgetS-Bank-QA.apk"')
    res.setHeader('Content-Length', size)
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    createReadStream(file).pipe(res as unknown as NodeJS.WritableStream)
  }
  return {
    name: 'apk-download',
    configureServer(server) { server.middlewares.use(serve as never) },
    configurePreviewServer(server) { server.middlewares.use(serve as never) },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), appSecurityHeaders(), apkDownload()],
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
