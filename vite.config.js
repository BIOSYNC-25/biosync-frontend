import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const academicTarget = process.env.ACADEMIC_DEV_PROXY_TARGET || 'http://127.0.0.1:8000'
const academicAuthProxyEntry = {
  target: academicTarget,
  changeOrigin: true,
  timeout: 0,
  proxyTimeout: 0,
}

const proxyConfig = {
  '/__hostel_api': {
    target: process.env.HOSTEL_DEV_PROXY_TARGET || 'http://127.0.0.1:8001',
    changeOrigin: true,
    timeout: 0,
    proxyTimeout: 0,
    rewrite: (path) => path.replace(/^\/__hostel_api/, ''),
    configure: (proxy) => {
      proxy.on('proxyReq', (proxyReq) => {
        // Keep backend :8001 strictly locked to production public CORS origins while
        // letting local Vite dev/preview authenticate via same-origin proxy.
        proxyReq.removeHeader('origin')
      })
      proxy.on('proxyRes', (proxyRes) => {
        const ct = String(proxyRes.headers['content-type'] || '')
        if (ct.includes('text/event-stream')) {
          proxyRes.headers['cache-control'] = 'no-cache, no-transform'
          proxyRes.headers['x-accel-buffering'] = 'no'
        }
      })
    },
  },
  '/admin/login': academicAuthProxyEntry,
  '/department/login': academicAuthProxyEntry,
  '/parent/login': academicAuthProxyEntry,
  '/auth': academicAuthProxyEntry,
  '/api/hoi/v1/auth': academicAuthProxyEntry,
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: proxyConfig,
  },
  preview: {
    proxy: proxyConfig,
  },
})
