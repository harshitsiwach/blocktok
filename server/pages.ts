import type express from 'express'
import { rateLimit } from 'express-rate-limit'
import type { Creation } from '../shared/maker/doc.ts'
import { inkable } from '../shared/coin.ts'
import { isOfficial, isSample, official, sampleOf } from '../shared/official.ts'
import type { CoinStore } from './coinStore.ts'
import type { Badges } from './creations.ts'
import { ID, short } from './desk.ts'
import type { Painter } from './painter.ts'

export interface PageOptions {
  html: (file: 'index.html' | 'play.html', url: string) => Promise<string>
  game: (id: string) => Promise<Record<string, unknown> | undefined>
  badges: Badges
  coins?: CoinStore
  painter: Painter
  origin: string
  walletLogin: () => Promise<boolean>
  // X can run a page inside a post with a player card, but its rules keep those for audio and video. Off unless the owner decides otherwise.
  xPlayer: boolean
  telegram: string
}
interface Shown { id: string; title: string; about: string; by: string; doc?: Creation; image?: string; made?: Record<string, unknown> }
const NUMBER = /^[1-9]\d{0,14}$/
const safe = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
export const TELEGRAM = "frame-ancestors https://web.telegram.org https://*.telegram.org"

export function pages(app: express.Express, { html, game, badges, coins, painter, origin, walletLogin, xPlayer, telegram }: PageOptions) {
  const limit = rateLimit({ windowMs: 60_000, limit: 240 })
  async function find(id: string): Promise<Shown | undefined> {
    if (isSample(id)) { const doc = sampleOf(id); return { id, title: doc.title, about: doc.about, by: 'BlockTok', doc } }
    if (isOfficial(id)) { const { name, about } = official[id as keyof typeof official]; return { id, title: name, about, by: 'BlockTok', image: id === 'nova' ? '/orbit.webp' : `/arcade/${id}.webp` } }
    const row = NUMBER.test(id) ? await game(id).catch(() => undefined) : undefined
    if (!row) return
    const doc = (typeof row.doc === 'string' ? JSON.parse(row.doc) : row.doc) as Creation, { coins, shops } = await badges([Number(id)]).catch(() => ({ coins: [], shops: [] })), by = short(row.author)
    return {
      id, title: String(row.title), about: doc.about, by, doc,
      made: { id: Number(id), author: by, title: row.title, doc, remix: null, created: row.created, likes: Number(row.likes), liked: false, players: Number(row.players), comments: Number(row.comments), mine: false, coin: coins[0] ?? null, items: Number(shops[0]?.items ?? 0) },
    }
  }
  const settings = async () => `<meta name="blocktok-wallet-login" content="${await walletLogin().catch(() => false) ? 'on' : 'off'}"/>${telegram ? `<meta name="blocktok-telegram" content="${safe(telegram)}"/>` : ''}<meta name="blocktok-origin" content="${safe(origin)}"/>`
  // Link previews are read by machines that never run our code, so the details have to be in the page they get.
  function dress(page: string, g: Shown) {
    const title = safe(g.title), about = safe(g.about || 'A game made on BlockTok. Play it right here, no download.'), url = `${origin}/play/${g.id}`, image = `${origin}/cover/${g.id}.png`
    const tags = { 'og:type': 'website', 'og:title': title, 'og:description': about, 'og:url': url, 'og:image': image, 'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': title }
    const card = { 'twitter:card': xPlayer ? 'player' : 'summary_large_image', 'twitter:title': title, 'twitter:description': about, 'twitter:image': image, ...(xPlayer ? { 'twitter:player': `${origin}/embed/${g.id}`, 'twitter:player:width': '480', 'twitter:player:height': '480' } : {}) }
    // The game travels inside its page, so it starts at once and keeps working without a connection.
    const data = g.made ? `<script type="application/json" id="game">${JSON.stringify(g.made).replace(/</g, '\\u003c')}</script>` : ''
    return page.replace(/<title>.*?<\/title>/s, () => `<title>${title} | BlockTok</title>`).replace(/(<meta name="description" content=")[^"]*/, (_all, start) => start + about).replace(/(<meta name="apple-mobile-web-app-title" content=")[^"]*/, (_all, start) => start + title)
      .replace(/<link rel="manifest"[^>]*>/, () => `<link rel="manifest" href="/play/${g.id}/app.webmanifest"/>`).replace(/<link rel="apple-touch-icon"[^>]*>/, () => `<link rel="apple-touch-icon" href="/play/${g.id}/icon-192.png"/>`)
      .replace('</head>', () => `${Object.entries(tags).map(([k, v]) => `<meta property="${k}" content="${v}"/>`).join('')}${Object.entries(card).map(([k, v]) => `<meta name="${k}" content="${v}"/>`).join('')}${data}</head>`)
  }
  const head = async (mode: string) => `<meta name="blocktok-mode" content="${mode}"/>${await settings()}</head>`
  const show = (mode: 'play' | 'embed' | 'telegram'): express.RequestHandler => async (req, res, next) => {
    try {
      const id = String(req.params.id ?? ''), found = id ? await find(id) : undefined, page = (await html('play.html', req.originalUrl)).replace('</head>', await head(mode))
      // Framed pages never offer a wallet, so there is nothing for a hostile site to trick anyone into approving.
      if (mode !== 'play') { const rule = mode === 'embed' ? 'frame-ancestors *' : TELEGRAM, old = String(res.getHeader('Content-Security-Policy') ?? ''); res.setHeader('Content-Security-Policy', old.includes('frame-ancestors') ? old.replace(/frame-ancestors [^;]*/, rule) : rule) }
      res.status(id && !found ? 404 : 200).set({ 'Cache-Control': 'no-cache' }).type('html').send(found ? dress(page, found) : page)
    } catch (e) { next(e) }
  }
  app.get('/play/:id', limit, show('play'))
  app.get('/embed/:id', limit, show('embed'))
  app.get('/tg', limit, show('telegram'))
  app.get(['/', '/index.html'], limit, async (req, res, next) => {
    try { res.set('Cache-Control', 'no-cache').type('html').send((await html('index.html', req.originalUrl)).replace('</head>', () => `<meta property="og:title" content="BlockTok: play games, make your own"/><meta property="og:description" content="Swipe through games made by players. Build your own without code, and give it a token people earn by playing."/><meta property="og:image" content="${origin}/cover/blocktok.png"/><meta property="og:video" content="${origin}/film/blocktok-wide.mp4"/><meta property="og:video:type" content="video/mp4"/><meta property="og:video:width" content="1280"/><meta property="og:video:height" content="720"/><meta name="twitter:card" content="summary_large_image"/></head>`).replace('</head>', await settings() + '</head>')) } catch (e) { next(e) }
  })
  // Every game can live on a home screen as its own app.
  app.get('/play/:id/app.webmanifest', limit, async (req, res) => {
    const g = await find(String(req.params.id))
    if (!g) return void res.sendStatus(404)
    res.set('Cache-Control', 'public, max-age=600').type('application/manifest+json').send(JSON.stringify({
      name: g.title, short_name: g.title.slice(0, 12), description: g.about, id: `/play/${g.id}`, start_url: `/play/${g.id}?app=1`, scope: `/play/${g.id}`, display: 'fullscreen', display_override: ['fullscreen', 'standalone'], background_color: '#080b14', theme_color: '#080b14', categories: ['games'],
      icons: [192, 512].flatMap(n => ['any', 'maskable'].map(purpose => ({ src: `/play/${g.id}/icon-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose }))),
    }))
  })
  const send = (res: express.Response, made: Promise<Buffer>) => made.then(png => { res.set({ 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' }).type('png').send(png) }).catch(() => { res.sendStatus(503) })
  app.get('/play/:id/:icon', limit, async (req, res) => {
    const size = { 'icon-192.png': 192, 'icon-512.png': 512 }[String(req.params.icon)], g = size ? await find(String(req.params.id)) : undefined
    if (!g || !size) return void res.sendStatus(404)
    const art = g.doc ? g.doc.hero.art.startsWith('p') && /^p\d$/.test(g.doc.hero.art) ? g.doc.pixels[Number(g.doc.hero.art[1])] : g.doc.hero.art : { strike: 'invader', powder: 'snowboarder', slice: 'watermelon', nova: 'rocket' }[g.id] ?? 'joystick'
    void send(res, painter.paint(`icon ${size} ${g.id} ${art}`, { kind: 'badge', art, tint: inkable[g.title.length % inkable.length], shape: 'card', size }))
  })
  app.get('/cover/:id.png', limit, async (req, res) => {
    const id = String(req.params.id)
    if (id === 'blocktok') return void send(res, painter.paint('blocktok', { kind: 'cover', title: 'Play it. Make it. Share it.', by: '', image: '/arcade/strike.webp' }))
    const g = await find(id)
    if (!g) return void res.sendStatus(404)
    void send(res, painter.paint(`cover ${id} ${g.title} ${JSON.stringify(g.doc ?? '').length}`, { kind: 'cover', title: g.title, by: g.by === 'BlockTok' ? '' : g.by, doc: g.doc, image: g.image }))
  })
  const badge = (action: 'one' | 'item', shape: 'coin' | 'card'): express.RequestHandler => async (req, res) => {
    const id = String(req.params.id), [row] = coins && ID.test(id) ? await coins({ action, actor: '', id, args: {} }).catch(() => []) : []
    if (!row) return void res.sendStatus(404)
    void send(res, painter.paint(`${shape} ${id} ${row.art}`, { kind: 'badge', art: String(row.art), tint: String(row.tint), shape }))
  }
  app.get('/t/:id.png', limit, badge('one', 'coin'))
  app.get('/n/:id.png', limit, badge('item', 'card'))
}
