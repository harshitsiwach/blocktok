import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { inkable, SOL } from '../shared/coin.ts'
import { isArt, perks, type Gear, type Item, type Perk } from '../shared/items.ts'
import type { Chain, Outcome } from './chainTypes.ts'
import type { Games } from './coins.ts'
import type { Action, CoinStore, Row } from './coinStore.ts'
import { ADDRESS, clean, fresh, ID, Refused, short, whole, type Desk } from './desk.ts'

export interface ItemOptions { store: CoinStore; chain: Chain; games: Games; origin: string }
const NUMBER = /^[1-9]\d{0,14}$/

// Creators open a shop in their game and sell things. Every sale is one transaction between player and creator: BlockTok never holds the money.
export function itemsRouter(desk: Desk, options: Partial<ItemOptions>) {
  const router = express.Router(), { store, chain, games, origin } = options as ItemOptions, { on, offer } = desk, bags = new Map<string, { at: number; list: Row[] }>()
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  router.use(rateLimit({ windowMs: 60_000, limit: 240 }), express.json({ limit: '8kb' }), desk.guard)
  const ask = (action: Action, actor: string, id = '', args: Row = {}) => store({ action, actor, id, args })

  // What a wallet really owns right now, whoever it was bought from.
  async function bag(wallet: string, age = 20_000) {
    const old = bags.get(wallet)
    if (old && Date.now() - old.at < age) return old.list
    const found = await chain.items(wallet), list = found.length ? await ask('assets', '', '', { list: found.slice(0, 500) }) : []
    if (bags.size > 5000) bags.clear()
    bags.set(wallet, { at: Date.now(), list })
    return list
  }
  const wearing = async (wallet: string, game: number): Promise<Gear[]> => {
    const own = (await bag(wallet)).filter(r => Number(r.game) === game), seen = new Set<unknown>()
    return own.filter(r => !seen.has(r.id) && seen.add(r.id)).map(r => ({ perk: r.perk as Perk, art: String(r.art) }))
  }
  const card = (r: Row, owned = 0): Item => ({
    id: String(r.id), game: Number(r.game), title: String(r.title), name: String(r.name), about: String(r.about), art: String(r.art), tint: String(r.tint), price: Number(r.price), supply: Number(r.supply), sold: Number(r.sold ?? 0),
    perk: r.perk as Perk, need: Number(r.need), selling: !!r.selling, mine: !!r.mine, by: short(r.creator), owned,
  })
  const viewer = (req: express.Request, proved: string) => proved || (ADDRESS.test(String(req.query.wallet)) ? String(req.query.wallet) : '')

  router.get('/', on(async (req, _res, actor, proved) => {
    const game = String(req.query.game ?? ''), wallet = viewer(req, proved)
    if (!NUMBER.test(game)) throw new Refused(400, 'Choose a game.')
    const [rows, own] = await Promise.all([ask('items', actor || (ADDRESS.test(String(req.query.owner)) ? String(req.query.owner) : ''), '', { game: Number(game) }), wallet ? bag(wallet).catch(() => []) : []])
    return { items: rows.map(r => card(r, own.filter(o => o.id === r.id).length)) }
  }))
  router.get('/gear/:wallet/:game', on(async req => {
    const wallet = String(req.params.wallet), game = String(req.params.game)
    if (!ADDRESS.test(wallet) || !NUMBER.test(game)) throw new Refused(400, 'Choose a game and a wallet.')
    return { gear: await wearing(wallet, Number(game)) }
  }))
  router.get('/bag/:wallet', on(async req => {
    const wallet = String(req.params.wallet)
    if (!ADDRESS.test(wallet)) throw new Refused(400, 'Choose a wallet.')
    return { items: (await bag(wallet, 5000)).map(r => ({ ...card(r, 1), serial: Number(r.serial), address: r.address })) }
  }))

  const paced = rateLimit({ windowMs: 60_000, limit: 30, message: { error: 'Slow down for a minute, then try again.' } })
  const owned = async (game: unknown, actor: string) => {
    const id = whole(game, 1, 1e15), row = id ? await games(String(id), actor) : undefined
    if (!id || !row || row.author !== actor) throw new Refused(403, 'Only the creator can add items to this game.')
    return { id, row }
  }
  // Opened once per game, on Solana. After that, new items cost the creator nothing.
  router.post('/shop', paced, on(async (req, _res, actor, wallet) => {
    const { id: game, row } = await owned(req.body?.game, actor), [shop] = await ask('open', actor, '', { game }), address = chain.shopOf(game)
    if (!shop?.live && await chain.exists(address)) await ask('opened', actor, '', { game, address })
    else if (!shop?.live) return offer('shop', String(game), actor, wallet, await chain.shop({ game, payer: wallet, name: `${String(row.title).slice(0, 24)} items`, uri: `${origin}/s/${game}` }))
    return { done: true }
  }))
  router.post('/', paced, on(async (req, _res, actor, wallet) => {
    const b = req.body ?? {}, { id: game } = await owned(b.game, actor), name = clean(b.name), about = clean(b.about), price = whole(b.price, 0, 100 * SOL), supply = whole(b.supply, 1, 10_000), need = whole(b.need, 0, 1e9)
    if (!name || name.length > 24) throw new Refused(400, 'Give the item a name of up to 24 letters.')
    if (about.length > 100 || price === undefined || !supply || need === undefined || !isArt(b.art) || !inkable.includes(b.tint) || !Object.hasOwn(perks, b.perk)) throw new Refused(400, 'Something in the form is missing.')
    if (price > 0 && price < 1_000_000) throw new Refused(400, 'The lowest price is 0.001 SOL. Set it to 0 to give the item away.')
    if (need && !(await ask('of', actor, '', { games: [game] })).length) throw new Refused(400, 'Items that need a score only work once the game has a token, because that is when scores are checked.')
    if (!(await ask('open', actor, '', { game }))[0]?.live) throw new Refused(409, 'Open the shop for this game first.')
    const [item] = await ask('add', actor, fresh(), { game, payee: wallet, name, about, art: b.art, tint: b.tint, price, supply, perk: b.perk, need })
    if (!item) throw new Refused(409, 'A game can have up to 30 items.')
    return { item: card(item) }
  }))
  desk.kinds.set('shop', { keys: t => [`shop ${t.id}`], after: async (t, outcome) => { if (outcome === 'done') await ask('opened', t.actor, '', { game: Number(t.id), address: chain.shopOf(Number(t.id)) }) } })

  router.post('/:id/selling', paced, on(async (req, _res, actor) => {
    if (!ID.test(String(req.params.id)) || !(await ask('selling', actor, String(req.params.id), { on: req.body?.on ? 1 : 0 })).length) throw new Refused(403, 'Only the creator can do that.')
    return { done: true }
  }))
  router.post('/:id/get', paced, on(async (req, _res, actor, wallet) => {
    const id = String(req.params.id), [item] = ID.test(id) ? await ask('item', actor, id) : []
    if (!item || !item.selling) throw new Refused(404, 'That item is no longer for sale.')
    const game = Number(item.game), [shop] = await ask('open', actor, '', { game })
    if (!shop?.live) throw new Refused(409, 'This shop is not open yet. The creator still has to finish setting it up.')
    if (item.need) {
      const [token] = await ask('of', actor, '', { games: [game] }), [mine] = token ? (await ask('best', actor, String(token.id))) : []
      if (Number(mine?.score ?? 0) < Number(item.need)) throw new Refused(409, `Score ${Number(item.need).toLocaleString('en-US')} in ${item.title} to unlock this. Your best checked score is ${Number(mine?.score ?? 0).toLocaleString('en-US')}.`)
    }
    const [place] = await ask('reserve', actor, id, { mint: fresh(), now: Date.now() })
    if (!place) throw new Refused(404, 'That item is no longer for sale.')
    if (place.full) throw new Refused(409, place.full === 'mine' ? 'You already have this one. It is one per player.' : 'Sold out.')
    const serial = Number(place.serial)
    try { return { serial, ...offer('item', id, actor, wallet, await chain.sell({ game, item: id, serial, buyer: wallet, payee: String(item.payee), price: Number(item.price), name: `${item.name} #${serial}`, uri: `${origin}/n/${id}/${serial}` }), JSON.stringify({ mint: place.id, serial, game })) } } catch (e) {
      await ask('minted', actor, String(place.id), { state: 'void', from: 'open' })
      throw e
    }
  }))
  // Items belong to their owner, so they can be handed to anyone.
  router.post('/give', paced, on(async (req, _res, actor, wallet) => {
    const address = String(req.body?.address), to = String(req.body?.to ?? '').trim(), item = ADDRESS.test(address) ? (await bag(wallet, 0)).find(r => r.address === address) : undefined
    if (!item) throw new Refused(404, 'That item is not in this wallet any more.')
    if (!ADDRESS.test(to) || to === wallet) throw new Refused(400, 'Enter the wallet address of the person you are giving it to.')
    return offer('give', address, actor, wallet, await chain.give({ address, game: Number(item.game), from: wallet, to }), to)
  }))
  desk.kinds.set('give', { after: async t => { bags.delete(t.wallet); bags.delete(t.mark) } })
  const read = (mark: string) => JSON.parse(mark) as { mint: string; serial: number; game: number }, close = (actor: string, mint: string, outcome: Outcome) => ask('minted', actor, mint, { state: outcome === 'done' ? 'done' : 'void', from: 'sent' })
  desk.kinds.set('item', {
    keys: t => { const { serial, game } = read(t.mark); return [`keeper ${game}`, `item ${t.id} ${serial}`] },
    known: async t => { const [m] = await ask('mint', t.actor, read(t.mark).mint); return m?.state === 'done' || m?.state === 'sent' ? { signature: String(m.signature), done: m.state === 'done' } : undefined },
    before: async (t, signature) => { const { mint, serial } = read(t.mark); if (!(await ask('named', t.actor, mint, { signature, last: t.last, address: chain.itemOf(t.id, serial) })).length) throw new Refused(409, 'That took too long, so the item went back on the shelf. Try again.') },
    undo: t => ask('minted', t.actor, read(t.mark).mint, { state: 'void', from: 'sent' }),
    after: async (t, outcome) => { await close(t.actor, read(t.mark).mint, outcome); bags.delete(t.wallet) },
  })
  router.use((_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(400).json({ error: 'That request could not be read.' }) })
  return { router, wearing }
}

// The details wallets and marketplaces show. Their addresses are written into every item for good.
export function itemCards(store: CoinStore | undefined, origin: string) {
  const router = express.Router(), limit = rateLimit({ windowMs: 60_000, limit: 240 }), open = { 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' }
  const item = async (id: string) => store && ID.test(id) ? (await store({ action: 'item', actor: '', id, args: {} }).catch(() => []))[0] : undefined
  router.get('/n/:id/:serial', limit, async (req, res) => {
    const row = await item(String(req.params.id)), serial = Number(req.params.serial)
    if (!row || !Number.isSafeInteger(serial) || serial < 1 || serial > Number(row.supply)) return void res.status(404).json({ error: 'Not found' })
    const [title, effect] = perks[row.perk as Perk]
    res.set(open).json({
      name: `${row.name} #${serial}`, description: `${row.about || effect} From ${row.title} on BlockTok. Test network only, no real value.`, image: `${origin}/n/${row.id}.png`, external_url: `${origin}/play/${row.game}`,
      attributes: [{ trait_type: 'Game', value: row.title }, { trait_type: 'Effect', value: title }, { trait_type: 'Number', value: serial }, { trait_type: 'Made', value: Number(row.supply) }],
    })
  })
  router.get('/s/:game', limit, async (req, res) => {
    if (!NUMBER.test(String(req.params.game))) return void res.status(404).json({ error: 'Not found' })
    res.set(open).json({ name: 'BlockTok game items', description: 'Items players own and use in a game on BlockTok. Test network only, no real value.', image: `${origin}/cover/${req.params.game}.png`, external_url: `${origin}/play/${req.params.game}` })
  })
  return router
}
