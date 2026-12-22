import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { memoryRooms, serve } from './supabase/functions/family-game/service.js'
import { createReadStream, cpSync, existsSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectDir = fileURLToPath(new URL('.', import.meta.url))

const GAME_MIME = {
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'family-game-dev',
      configureServer(server) {
        const rooms = memoryRooms()
        server.middlewares.use('/api/family-game', async (req, res) => {
          if (req.method !== 'POST') return res.writeHead(405).end()
          let body = ''
          req.setEncoding('utf8')
          for await (const chunk of req) {
            body += chunk
            if (body.length > 8192) return res.writeHead(413).end()
          }
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(await serve(rooms, body)))
        })
      },
    },
    {
      name: 'game-assets',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const rawUrl = req.url ?? ''
          // Vite asset imports use ?import — must not serve raw files for those URLs
          if (rawUrl.includes('?')) return next()

          const url = rawUrl.split('?')[0]
          if (!url.startsWith('/game/')) return next()

          const filePath = resolve(projectDir, url.slice(1))
          if (!existsSync(filePath)) return next()

          const mime = GAME_MIME[extname(filePath)]
          if (mime) res.setHeader('Content-Type', mime)
          createReadStream(filePath).pipe(res)
        })
      },
      closeBundle() {
        cpSync(resolve(projectDir, 'game'), resolve(projectDir, 'dist/game'), { recursive: true })
      },
    },
  ],
})
