import {localPosts,postsRouter,supabasePosts} from './posts.ts'
import {creationsRouter,localCreations,supabaseCreations} from './creations.ts'
import {mkdirSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import { accessSync } from 'node:fs'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { resolve } from 'node:path'
import express from 'express'
const dir = resolve(import.meta.dirname, '..')
const dev = process.argv.includes('--dev')
const fly = !!process.env.FLY_APP_NAME
if (fly && dev) throw new Error('Public hosting requires the production build.')
if (!dev) accessSync(resolve(dir, 'dist/index.html'))
const app = express()
app.disable('x-powered-by')
const server = createServer(app)
app.get('/healthz', (_req, res) => {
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
      'Content-Security-Policy': "default-src 'self'; frame-src https://*.privy.io https://*.privy.systems https://challenges.cloudflare.com; connect-src 'self' https://*.privy.io https://*.privy.systems wss://*.privy.io https://api.devnet.solana.com wss://api.devnet.solana.com; script-src 'self' 'wasm-unsafe-eval' https://challenges.cloudflare.com; worker-src 'self' blob:; img-src 'self' data: blob: https://*.privy.io; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    })
    next()
  })
}
// This edition has no server-side balances, guest identities or treasury endpoints.
function stores(){
  const {SUPABASE_URL:url,SUPABASE_SECRET_KEY:key}=process.env
  if(url||key)return {posts:supabasePosts(url||'',key||''),creations:supabaseCreations(url||'',key||'')}
  if(dev){
    mkdirSync(resolve(dir,'data'),{recursive:true})
    const db=new DatabaseSync(resolve(dir,'data/posts.sqlite'))
    return {posts:localPosts(db),creations:localCreations(db)}
  }
  return {}
}
const {posts,creations}=stores()
app.use('/api/posts',postsRouter(posts))
app.use('/api/creations',creationsRouter(creations))
app.use('/api', (_req,res)=>{ res.status(404).json({error:'This endpoint is disabled.'}) })

if (dev) {
  const { createServer: createViteServer } = await import('vite')
  const vite = await createViteServer({ server: { middlewareMode: true, hmr: { server } } })
  app.use(vite.middlewares)
} else {
  app.use(express.static(resolve(dir, 'dist')))
  const shutdown = () => server.close()
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

const host = process.env.HOST || (process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1')
const port = Number(process.env.PORT || 5173)
server.listen(port, host, () => {
  const bound = server.address()
  const listening = bound && typeof bound !== 'string' ? bound.port : port
  console.log(`BlockTok: http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${listening}`)
  if (host === '0.0.0.0' && !fly) {
    for (const addr of Object.values(networkInterfaces()).flat()) {
      if (addr?.family === 'IPv4' && !addr.internal) console.log(`On your Wi-Fi: http://${addr.address}:${listening}`)
    }
  }
})
