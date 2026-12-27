import {localPosts,supabasePosts} from './posts.ts'
import {localCreations,supabaseCreations} from './creations.ts'
import {mount} from './site.ts'
import {appId} from '../shared/privy.ts'
import {localCoins,supabaseCoins} from './coinStore.ts'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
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
      'Content-Security-Policy': "default-src 'self'; frame-src https://*.privy.io https://*.privy.systems https://challenges.cloudflare.com https://verify.walletconnect.com https://verify.walletconnect.org; connect-src 'self' https://*.privy.io https://*.privy.systems wss://*.privy.io https://api.devnet.solana.com wss://api.devnet.solana.com wss://relay.walletconnect.com wss://relay.walletconnect.org https://explorer-api.walletconnect.com https://api.web3modal.org https://pulse.walletconnect.org; script-src 'self' 'wasm-unsafe-eval' https://challenges.cloudflare.com; worker-src 'self' blob:; img-src 'self' data: blob: https://*.privy.io https://explorer-api.walletconnect.com https://api.web3modal.org; manifest-src 'self'; font-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    })
    next()
  })
}
function stores(){
  const {SUPABASE_URL:url,SUPABASE_SECRET_KEY:key}=process.env
  if(url||key)return {posts:supabasePosts(url||'',key||''),creations:supabaseCreations(url||'',key||''),coins:supabaseCoins(url||'',key||'')}
  if(dev){
    mkdirSync(resolve(dir,'data'),{recursive:true})
    const db=new DatabaseSync(resolve(dir,'data/posts.sqlite'))
    return {posts:localPosts(db),creations:localCreations(db),coins:localCoins(db)}
  }
  return {}
}
// Every player pool is opened with this secret. Losing it locks them for good, so production never makes one up.
function rewardSecret(){
  if(process.env.REWARD_SECRET||!dev)return process.env.REWARD_SECRET||''
  const file=resolve(dir,'data/reward-secret')
  if(!existsSync(file))writeFileSync(file,randomBytes(32).toString('hex'),{mode:0o600})
  return readFileSync(file,'utf8').trim()
}
const {posts,creations,coins}=stores()
const port=Number(process.env.PORT||5173)
const origin=(process.env.PUBLIC_ORIGIN||(fly?`https://${process.env.FLY_APP_NAME}.fly.dev`:dev?`http://127.0.0.1:${port}`:'')).replace(/\/$/,'')
// A token's web address is written into it for good, so there has to be a real one first.
const secret=coins&&origin?rewardSecret():''
const chain=secret?(await import('./chain.ts')).openChain({rpc:process.env.SOLANA_RPC_URL||'https://api.devnet.solana.com',secret,...(dev&&process.env.LOCAL_CHAIN?{genesis:null}:{})}):undefined
// Privy only allows logging in with an outside wallet once it is switched on in its dashboard. The page has to know before it offers it.
let privy:{at:number,on:Promise<boolean>}|undefined
const walletLogin=()=>{
  if(!privy||Date.now()-privy.at>600_000)privy={at:Date.now(),on:fetch('https://auth.privy.io/api/v1/apps/'+appId,{headers:{'privy-app-id':appId,origin},signal:AbortSignal.timeout(3000)}).then(async r=>!!(await r.json()).solana_wallet_auth)}
  return privy.on
}
let html=async(file:string,_url:string)=>readFileSync(resolve(dir,'dist',file),'utf8')
const site=()=>mount(app,{posts,creations,coins,chain,secret,origin,dist:dev?undefined:resolve(dir,'dist'),html:(file,url)=>html(file,url),walletLogin,xPlayer:process.env.X_PLAYER_CARD==='on',telegram:process.env.TELEGRAM_APP||''})
if (dev) {
  const { createServer: createViteServer } = await import('vite')
  const vite = await createViteServer({ server: { middlewareMode: true, hmr: { server } } })
  html=async(file,url)=>vite.transformIndexHtml(url,readFileSync(resolve(dir,'client',file),'utf8'))
  site()
  app.use(vite.middlewares)
} else {
  site()
  const shutdown = () => server.close()
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

const host = process.env.HOST || (process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1')
server.listen(port, host, () => {
  const bound = server.address()
  const listening = bound && typeof bound !== 'string' ? bound.port : port
  if(chain)console.log(`Starter wallet: ${chain.starter}. Send it Devnet SOL and new players get some for free.`)
  console.log(`BlockTok: http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${listening}`)
  if (host === '0.0.0.0' && !fly) {
    for (const addr of Object.values(networkInterfaces()).flat()) {
      if (addr?.family === 'IPv4' && !addr.internal) console.log(`On your Wi-Fi: http://${addr.address}:${listening}`)
    }
  }
})
