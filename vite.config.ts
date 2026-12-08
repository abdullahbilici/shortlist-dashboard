import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readAppConfig, type AppConfig } from './app.config'

/** Puts the app name into index.html and writes the web manifest from the same settings. */
function branding(app: AppConfig): Plugin {
  const manifest = JSON.stringify(
    {
      name: app.name,
      short_name: app.name,
      start_url: '/',
      display: 'standalone',
      background_color: '#fbfbfa',
      theme_color: app.themeColor,
      icons: [
        { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
        { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
    null,
    2,
  )
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  return {
    name: 'branding',
    transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', escape(app.name)),
    configureServer(server) {
      server.middlewares.use('/manifest.webmanifest', (_req, res) => {
        res.setHeader('content-type', 'application/manifest+json')
        res.end(manifest)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifest })
    },
  }
}

export default defineConfig(({ mode }) => {
  const app = readAppConfig(loadEnv(mode, process.cwd(), 'VITE_'))
  return {
    plugins: [react(), branding(app)],
    build: { outDir: 'dist', emptyOutDir: true },
    server: { proxy: { '/api': 'http://localhost:8787' } },
  }
})
