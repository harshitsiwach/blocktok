import { accessSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import express from 'express'
import { createApi } from './api.ts'
import { configuredTreasuries } from './treasury.ts'

const dir = resolve(import.meta.dirname, '..')
const dev = process.argv.includes('--dev')
const fly = !!process.env.FLY_APP_NAME
if (fly && dev) throw new Error('Public hosting requires the production build.')
if (!dev) accessSync(resolve(dir, 'dist/index.html'))
const data = resolve(process.env.DATA_DIR || resolve(dir, 'data'))
mkdirSync(data, { recursive: true })
const db = new DatabaseSync(resolve(data, 'nova.sqlite'))
const app = express()
app.disable('x-powered-by')
const server = createServer(app)
app.get('/healthz', (_req, res) => {
  db.prepare('SELECT 1 FROM players LIMIT 1').get()
  res.set('Cache-Control','no-store').json({ ok: true })
})
if (fly) {
  // Fly terminates TLS. Its forwarding chain also contains the app's edge IP;
  // give Express the client IP from Fly Proxy for per-player rate limiting.
  app.set('trust proxy', 1)
  app.use((req, res, next) => {
    const client = req.get('Fly-Client-IP')
    if (!client || !req.secure) return res.status(400).json({ error: 'Use the HTTPS arcade URL.' })
    req.headers['x-forwarded-for'] = client
    res.set({
      'Strict-Transport-Security': 'max-age=31536000',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    })
    next()
  })
}
app.use('/api', createApi(db, configuredTreasuries()))

if (dev) {
  const { createServer: createViteServer } = await import('vite')
  const vite = await createViteServer({ server: { middlewareMode: true, hmr: { server } } })
  app.use(vite.middlewares)
} else {
  app.use(express.static(resolve(dir, 'dist')))
  const shutdown = () => server.close(() => db.close())
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

const host = process.env.HOST || (process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1')
const port = Number(process.env.PORT || 5173)
server.listen(port, host, () => {
  const bound = server.address()
  const listening = bound && typeof bound !== 'string' ? bound.port : port
  console.log(`Orbital Arcade: http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${listening}`)
  if (host === '0.0.0.0' && !fly) {
    for (const addr of Object.values(networkInterfaces()).flat()) {
      if (addr?.family === 'IPv4' && !addr.internal) console.log(`On your Wi-Fi: http://${addr.address}:${listening}`)
    }
  }
})
