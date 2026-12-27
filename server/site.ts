import express from 'express'
import type { Chain } from './chainTypes.ts'
import { coinCards, coinsRouter, type Games } from './coins.ts'
import type { CoinStore } from './coinStore.ts'
import { creationsRouter, type Badges, type Store } from './creations.ts'
import { openDesk, type DeskOptions } from './desk.ts'
import { signedIn } from './identity.ts'
import { itemCards, itemsRouter } from './items.ts'
import { pages, type PageOptions } from './pages.ts'
import { painter } from './painter.ts'
import { postsRouter, type PostStore } from './posts.ts'
import { referee } from './replay.ts'

export interface Site extends Pick<DeskOptions, 'authenticate' | 'prove' | 'person' | 'patience'>, Omit<PageOptions, 'game' | 'badges' | 'painter' | 'coins'> {
  posts?: PostStore
  creations?: Store
  coins?: CoinStore
  chain?: Chain
  secret: string
  session?: typeof signedIn
  // The built app. In development Vite serves it instead.
  dist?: string
}

// Every route the app has, in one place, so what the tests run is what people get.
export function mount(app: express.Express, { posts, creations, coins, chain, secret, origin, authenticate, session, prove, person, patience, dist, ...page }: Site) {
  const judge = referee(), brush = painter()
  const game: Games = async (target, actor) => creations ? (await creations({ action: 'one', actor, target, content: '', doc: '', parent: null, page: 0 }))[0] : undefined
  const badges: Badges = async games => {
    const read = (action: 'of' | 'stocked') => coins ? coins({ action, actor: '', id: '', args: { games } }) : [], [tokens, shops] = await Promise.all([read('of'), read('stocked')])
    return { coins: tokens, shops }
  }
  const desk = openDesk({ chain, secret, ready: !!(coins && creations), authenticate, prove, person, patience, bind: async (id, actor) => String((await coins!({ action: 'bind', actor, id, args: {} }))[0].actor) })
  const items = itemsRouter(desk, { store: coins, chain, games: game, origin })
  app.use('/api/posts', postsRouter(posts, authenticate, session))
  app.use('/api/creations', creationsRouter(creations, authenticate, badges))
  app.use('/api/coins', coinsRouter(desk, { store: coins, chain, origin, referee: judge, games: game, wearing: items.wearing }))
  app.use('/api/items', items.router)
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'This endpoint is disabled.' }) })
  // Pictures first: /t/ID.png is a token's picture, /t/ID its details.
  pages(app, { ...page, origin, coins, badges, painter: brush, game: id => game(id, '') })
  app.use('/t', coinCards(coins, origin))
  app.use(itemCards(coins, origin))
  // Framed games may run without an origin of their own, so files that are the same for everyone can be read from anywhere.
  if (dist) app.use(express.static(dist, { index: false, setHeaders: (res, path) => {
    if (!path.endsWith('.html')) res.setHeader('Access-Control-Allow-Origin', '*')
    if (/[\/]assets[\/]/.test(path)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  } }))
  return { close: async () => { await Promise.all([judge.close(), brush.close()]) } }
}
