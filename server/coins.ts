import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { randomInt } from 'node:crypto'
import { crowds, inkable, NAME, paceOf, readPlan, shares, simplePlan, SOL, spans, splitDrop, SUPPLY, tickerProblem, UNIT, worth, type Crowd, type EarnPlan, type Market } from '../shared/coin.ts'
import { BOOST, equip, type Gear } from '../shared/items.ts'
import type { Creation } from '../shared/maker/doc.ts'
import { RATE } from '../shared/maker/engine.ts'
import { HEAVIEST } from '../shared/maker/replay.ts'
import { isSticker } from '../shared/maker/stickers.ts'
import type { Chain, Outcome } from './chainTypes.ts'
import { COINS, type Action, type CoinStore, type Row } from './coinStore.ts'
import { ADDRESS, clean, fresh, ID, Refused, short, today, whole, type Desk } from './desk.ts'
import type { Referee } from './replay.ts'

const STALE = 2 * 60 * 60_000, SLACK = 2500, WEEK = 7 * 86_400_000, WELCOME = 60_000_000, WELCOMES = 200
const parse = (doc: unknown) => (typeof doc === 'string' ? JSON.parse(doc) : doc) as Creation
export type Games = (target: string, actor: string) => Promise<Row | undefined>
export type Wearing = (wallet: string, game: number) => Promise<Gear[]>
export interface Options { store: CoinStore; chain: Chain; games: Games; referee: Referee; origin: string; wearing?: Wearing }

export function coinsRouter(desk: Desk, options: Partial<Options>) {
  const router = express.Router(), { store, chain, games, referee, origin, wearing = async () => [] } = options as Options, { on, offer } = desk
  const seen = new Map<string, { at: number; market: Market }>(), pools = new Map<string, { at: number; held: number }>(), checking = new Set<string>()
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  router.use(rateLimit({ windowMs: 60_000, limit: 300 }), express.json({ limit: HEAVIEST + 4000 }), desk.guard)

  const ask = (action: Action, actor: string, id = '', args: Row = {}) => store({ action, actor, id, args })
  const coin = async (req: express.Request, actor: string, live = true) => {
    const id = String(req.params.id), [row] = ID.test(id) ? await ask('one', actor, id) : []
    if (!row || (!row.live && (live || row.creator !== actor))) throw new Refused(404, 'That token could not be found.')
    return row
  }
  const planOf = (r: Row): EarnPlan => (r.plan ? readPlan(typeof r.plan === 'string' ? JSON.parse(r.plan) : r.plan) : undefined) ?? simplePlan
  const details = (r: Row) => JSON.stringify([r.payee, r.name, r.symbol, r.art, r.tint, Number(r.days), Number(r.goal), planOf(r)])
  // Drops have their own names on them, so they do not speed up the daily pace.
  const pace = (r: Row, held: number) => paceOf(held + Number(r.paid) - Number(r.dropped ?? 0), Number(r.days))

  async function markets(rows: Row[], age = 8000): Promise<(Market | null)[]> {
    const now = Date.now(), stale = rows.filter(r => r.live && now - (seen.get(String(r.mint))?.at ?? 0) > age)
    // Prices are nice to have. Solana being slow should not empty the page.
    if (stale.length) await chain.markets(stale.map(r => String(r.mint))).then(all => Promise.all(stale.map(r => {
      const market = all.get(String(r.mint))
      if (!market) return
      seen.set(String(r.mint), { at: now, market })
      return ask('sample', '', String(r.id), { now, price: market.price, cap: market.cap })
    }))).catch(() => {})
    return rows.map(r => seen.get(String(r.mint))?.market ?? null)
  }
  async function pool(id: string, age = 4000) {
    const old = pools.get(id)
    if (old && Date.now() - old.at < age) return old.held
    const held = await chain.pool(id)
    pools.set(id, { at: Date.now(), held })
    return held
  }
  const card = (r: Row, market: Market | null = null) => ({
    id: r.id, game: Number(r.game), title: r.title, name: r.name, symbol: r.symbol, art: r.art, tint: r.tint, mint: r.mint, days: Number(r.days), goal: Number(r.goal), plan: planOf(r),
    live: !!r.live, mine: !!r.mine, by: short(r.creator), launched: r.launched, market,
  })
  const purse = (r: Row) => ({ earned: Number(r.earned), unclaimed: Number(r.earned) - Number(r.claimed) - Number(r.moving), moving: Number(r.moving) })

  router.get('/', on(async (req, _res, actor) => {
    const n = Number(req.query.page ?? 0), rows = await ask('list', actor, '', { sort: req.query.sort === 'top' ? 'top' : 'new', find: clean(req.query.q).slice(0, NAME), page: Number.isSafeInteger(n) && n > 0 ? Math.min(n, 5000) : 0 })
    const page = rows.slice(0, COINS), prices = await markets(page)
    return { items: page.map((r, i) => card(r, prices[i])), more: rows.length > COINS }
  }))
  // Wallet holdings are public on Solana, so this can be read before anyone signs in.
  router.get('/wallet/:address', on(async req => {
    const address = String(req.params.address)
    if (!ADDRESS.test(address)) throw new Refused(400, 'Choose a wallet.')
    const wallet = ADDRESS.test(String(req.query.wallet)) ? String(req.query.wallet) : address
    const rows = (await ask('wallet', address)).filter(r => r.live), [prices, held] = await Promise.all([markets(rows), rows.length ? chain.held(wallet, rows.map(r => String(r.mint))).catch(() => new Map<string, number>()) : new Map<string, number>()])
    return { items: rows.map((r, i) => ({ ...card(r, prices[i]), ...purse(r), held: held.get(String(r.mint)) ?? 0 })) }
  }))

  // New players have no SOL and no idea where to get any. On a test network it costs nothing to help them, once each.
  router.post('/welcome', rateLimit({ windowMs: 60_000, limit: 5 }), on(async (_req, _res, actor, wallet) => {
    if (!(await ask('welcome', actor, '', { now: Date.now(), most: WELCOMES })).length) throw new Refused(409, 'You already got your free test SOL. Get more from the Solana faucet.')
    const sent = await chain.welcome(wallet, WELCOME).catch(() => undefined)
    if (!sent) { await ask('welcome', actor, 'undo'); throw new Refused(503, 'The free test SOL has run out for now. Get some from the Solana faucet instead.') }
    return { sent: WELCOME }
  }))

  const paced = rateLimit({ windowMs: 60_000, limit: 40, message: { error: 'Slow down for a minute, then try again.' } })
  // Everything the launch form needs: whether this game can have a token, what each option costs, and a fair target score.
  router.post('/plan', paced, on(async (req, _res, actor) => {
    const { doc } = await owned(Number(req.body?.game), actor), [par, ...costs] = await Promise.all([tested(doc), ...shares.map(percent => chain.price(SUPPLY / 100 * percent))])
    return { par: { best: par.best, typical: par.typical }, gives: doc.rules.some(rule => rule.then.some(then => then.do === 'gift')), costs: shares.map((percent, i) => ({ percent, cost: costs[i] })) }
  }))
  async function owned(game: number, actor: string) {
    const row = Number.isSafeInteger(game) && game > 0 ? await games(String(game), actor) : undefined
    if (!row || row.author !== actor) throw new Refused(403, 'Only the creator can launch a token for this game.')
    return { row, doc: parse(row.doc) }
  }
  async function tested(doc: Creation) {
    const par = await referee.par(doc).catch(() => null)
    if (!par || par.heavy) throw new Refused(422, 'Too much moves at once in this game to check every score. Remove some characters or waves, then publish it again.')
    return par
  }
  router.post('/', rateLimit({ windowMs: 60_000, limit: 12, skipFailedRequests: true, message: { error: 'Slow down for a minute, then try again.' } }), on(async (req, _res, actor, wallet) => {
    const b = req.body ?? {}, name = clean(b.name), symbol = clean(b.symbol).toUpperCase(), goal = whole(b.goal, 1, 1e9), days = spans.find(n => n === b.days), share = shares.find(n => n === b.share), plan = b.plan === undefined ? simplePlan : readPlan(b.plan)
    if (!name || name.length > NAME) throw new Refused(400, `Give your token a name of up to ${NAME} letters.`)
    if (tickerProblem(symbol)) throw new Refused(400, tickerProblem(symbol))
    if (!goal || !days || !share || !plan || !isSticker(b.art) || !inkable.includes(b.tint)) throw new Refused(400, 'Something in the form is missing.')
    await tested((await owned(Number(b.game), actor)).doc)
    const id = fresh(), [row] = await ask('draft', actor, id, { payee: wallet, game: Number(b.game), mint: chain.mintOf(id), name, symbol, art: b.art, tint: b.tint, days, goal, plan: JSON.stringify(plan) })
    if (!row) throw new Refused(409, 'This game already has a token.')
    const made = String(row.id)
    // A launch that landed while nobody was looking counts.
    if (await arrived(made, String(row.mint), actor)) throw new Refused(409, 'Your token is already live. Refresh to see it.')
    return { id: made, mint: row.mint, ...offer('launch', made, actor, wallet, await chain.launch({ id: made, creator: wallet, name, symbol, uri: `${origin}/t/${made}`, amount: SUPPLY / 100 * share }), details(row)) }
  }))
  async function arrived(id: string, mint: string, actor: string) {
    if (!(await chain.markets([mint])).has(mint)) return false
    await ask('live', actor, id)
    return true
  }
  const settled = (id: string) => { seen.delete(chain.mintOf(id)); pools.delete(id) }
  const conclude = async (claim: string, outcome: Outcome, actor: string) => { if (outcome !== 'pending') await ask('settle', actor, claim, { state: outcome === 'done' ? 'paid' : 'void', from: 'sent' }) }
  desk.kinds.set('launch', {
    keys: t => [`coin ${t.id}`],
    before: async (t, signature) => {
      // What goes on Solana has to be what BlockTok shows.
      const [row] = await ask('one', t.actor, t.id)
      if (!row || details(row) !== t.mark) throw new Refused(409, 'You changed the token after this was prepared. Launch it again.')
      await ask('launching', t.actor, t.id, { signature })
    },
    after: async (t, outcome) => { if (outcome === 'done') { await ask('live', t.actor, t.id); settled(t.id) } },
  })
  // The claim is on record as sent before the pool's signature exists anywhere, so it can never be paid twice.
  desk.kinds.set('claim', {
    keys: t => [`coin ${t.id}`],
    known: async t => { const [claim] = await ask('active', t.actor, t.id, { claim: t.mark }); return claim?.state === 'paid' || claim?.state === 'sent' ? { signature: String(claim.signature), done: claim.state === 'paid' } : undefined },
    before: async (t, signature) => { if (!(await ask('sent', t.actor, t.mark, { signature, last: t.last })).length) throw new Refused(409, 'A newer claim replaced this one. Try again.') },
    undo: t => ask('settle', t.actor, t.mark, { state: 'void', from: 'sent' }),
    after: async (t, outcome) => { await conclude(t.mark, outcome, t.actor); settled(t.id) },
  })
  const plain = { after: async (t: { id: string }) => settled(t.id) }
  for (const kind of ['trade', 'deposit', 'graduate', 'collect']) desk.kinds.set(kind, plain)
  desk.kinds.set('drop', {
    after: async (t, outcome) => {
      settled(t.id)
      const { list, key } = JSON.parse(t.mark) as { list: [string, number][]; key: string }
      if (outcome === 'done') await ask('drop', t.actor, t.id, { list, key, now: Date.now() })
    },
  })
  router.post('/send', ...desk.send)

  router.post('/:id/trade', paced, on(async (req, _res, actor, wallet) => {
    const row = await coin(req, actor), side = req.body?.side === 'sell' ? 'sell' : 'buy', amount = whole(req.body?.amount, side === 'buy' ? 10_000 : 1, side === 'buy' ? 1000 * SOL : SUPPLY)
    if (!amount) throw new Refused(400, side === 'buy' ? 'Buy with at least 0.00001 SOL.' : 'Enter how many to sell.')
    return offer('trade', String(row.id), actor, wallet, await chain.trade({ mint: String(row.mint), user: wallet, side, amount }))
  }))
  router.post('/:id/deposit', paced, on(async (req, _res, actor, wallet) => {
    const row = await coin(req, actor), amount = whole(req.body?.amount, UNIT, SUPPLY)
    if (!amount) throw new Refused(400, 'Add at least 1 token.')
    return offer('deposit', String(row.id), actor, wallet, await chain.deposit({ id: String(row.id), from: wallet, amount }))
  }))
  router.post('/:id/drop', paced, on(async (req, _res, actor, wallet) => {
    const row = await coin(req, actor), who = String(req.body?.to) as Crowd, amount = whole(req.body?.amount, UNIT, SUPPLY)
    if (!Object.hasOwn(crowds, who) || !amount) throw new Refused(400, 'Choose who gets tokens and how many.')
    const people = (await ask('crowd', actor, String(row.id), { since: who === 'week' ? Date.now() - WEEK : 0, most: who === 'top' ? 10 : 500 })).map(r => String(r.actor)).filter(a => a !== row.creator)
    if (!people.length) throw new Refused(409, 'Nobody has played for this token yet, so there is no one to reward.')
    const list = splitDrop(who, amount, people)
    if (req.body?.look) return { people: list.length, each: Math.min(...list.map(([, n]) => n)), most: list[0][1] }
    return { people: list.length, ...offer('drop', String(row.id), actor, wallet, await chain.deposit({ id: String(row.id), from: wallet, amount }), JSON.stringify({ list, key: `drop${fresh()}` })) }
  }))
  router.post('/:id/graduate', paced, on(async (req, _res, actor, wallet) => {
    const row = await coin(req, actor)
    return offer('graduate', String(row.id), actor, wallet, await chain.graduate({ mint: String(row.mint), user: wallet }))
  }))
  router.post('/:id/collect', paced, on(async (req, _res, actor, wallet) => {
    const row = await coin(req, actor)
    if (row.creator !== actor) throw new Refused(403, 'Trading fees go to the token’s creator.')
    if (row.payee !== wallet) throw new Refused(409, `Fees go to ${short(row.payee)}, the wallet that launched this token. Switch to it first.`)
    return offer('collect', String(row.id), actor, wallet, await chain.collect({ mint: String(row.mint), creator: wallet }))
  }))
  router.post('/:id/claim', paced, on(async (req, _res, actor, wallet) => {
    const id = String((await coin(req, actor)).id), [moving] = await ask('active', actor, id)
    if (moving) {
      const outcome = await chain.outcome(String(moving.signature), Number(moving.last))
      await conclude(String(moving.id), outcome, actor)
      if (outcome === 'pending') throw new Refused(409, 'Your last claim is still on its way. Give it a minute.')
    }
    const [claim] = await ask('claim', actor, id, { claim: fresh(), least: UNIT })
    if (!claim) throw new Refused(409, 'Nothing to claim yet. Play a round first.')
    try { return { amount: Number(claim.amount), ...offer('claim', id, actor, wallet, await chain.payout({ id, to: wallet, amount: Number(claim.amount) }), String(claim.id)) } } catch (e) {
      await ask('settle', actor, String(claim.id), { state: 'void', from: 'open' })
      throw e
    }
  }))

  // A round starts with a seed from here and ends with the player's recorded moves. The browser never sends a score.
  const rounds = rateLimit({ windowMs: 60_000, limit: 120, message: { error: 'Slow down for a minute, then try again.' } })
  router.post('/runs', rounds, on(async (req, _res, actor, wallet) => {
    const game = Number(req.body?.game), [brief] = Number.isSafeInteger(game) && game > 0 ? await ask('of', actor, '', { games: [game] }) : []
    if (!brief) throw new Refused(404, 'This game has no token.')
    const [[row], held, gear] = await Promise.all([ask('one', actor, String(brief.id)), pool(String(brief.id)), wearing(wallet, game).catch(() => [])]), { player, round, day } = pace(row, held), plan = planOf(row)
    const base = { coin: brief, goal: Number(row.goal), round, player, plan, gear, left: held - (Number(row.owed) - Number(row.paid)) }
    if (row.creator === actor) return { ...base, run: null, why: 'Creators don’t earn from their own game.' }
    if (plan.only && !gear.length) return { ...base, run: null, why: 'Only players who own an item from this game can earn.' }
    if (!round || base.left <= 0 || !day) return { ...base, run: null, why: 'The player pool is empty right now.' }
    const run = fresh(), seed = randomInt(2 ** 32 - 1), [started] = await ask('start', actor, run, { game, seed, now: Date.now(), day: today(), gear: JSON.stringify(gear) }), spent = Number(started.today)
    return { ...base, run, seed, today: spent, bonus: bonusOf(plan, gear, spent) }
  }))
  const bonusOf = (plan: EarnPlan, gear: Gear[], spent: number) => (spent ? 0 : plan.first / 100) + (gear.length ? plan.owners / 100 : 0) + (gear.some(g => g.perk === 'boost') ? BOOST : 0)
  router.post('/runs/:id', rounds, on(async (req, _res, actor) => {
    const id = String(req.params.id), [run] = ID.test(id) ? await ask('run', actor, id, { day: today() }) : []
    if (!run) throw new Refused(404, 'That round is over. Start a new one to earn.')
    // The first reply can get lost on a phone. Asking again gets the same answer and earns nothing extra.
    if (run.done) return { score: Number(run.score), earned: Number(run.earned), why: '' }
    const age = Date.now() - Number(run.started)
    if (age > STALE) throw new Refused(410, 'That round is too old to count. Play a new one.')
    const doc = parse(run.doc), gear = run.gear ? JSON.parse(String(run.gear)) as Gear[] : [], plan = planOf(run)
    let result
    if (checking.has(actor)) throw new Refused(429, 'Your last round is still being checked.')
    checking.add(actor)
    try { result = await referee.replay(equip(req.body?.flat === true ? { ...doc, view: 'flat' } : doc, gear), Number(run.seed), String(req.body?.moves ?? '')) } catch (e) {
      if (e instanceof Error && e.message === 'busy') throw new Refused(503, 'Lots of players are finishing right now. Try again in a few seconds.')
      throw new Refused(422, 'That round could not be checked, so it earned nothing.')
    } finally { checking.delete(actor) }
    // Faster than real time means a program played it.
    if (result.ticks / RATE * 1000 > age + SLACK) throw new Refused(422, 'That round finished faster than time allows, so it earned nothing.')
    // Read after the payouts on record, so the pool can only ever look smaller than it is.
    const held = await pool(String(run.coin), 0), limits = pace(run, held), want = run.creator === actor ? 0 : worth(plan, Number(run.goal), limits.round, result, bonusOf(plan, gear, Number(run.today)))
    const [got] = await ask('award', actor, id, { score: result.score, want, player: limits.player, limit: limits.day, held: held + Number(run.paid), day: today() })
    if (!got) throw new Refused(409, 'That round was already counted.')
    const earned = Number(got.earned), daily = Number(got.today)
    return {
      score: result.score, earned,
      why: earned >= want ? '' : daily >= limits.player ? 'You hit today’s limit. More tomorrow.' : Number(got.left) <= 0 ? 'The player pool is empty right now.' : 'Everyone together hit today’s limit. More tomorrow.',
    }
  }))

  router.get('/:id', on(async (req, _res, me, proved) => {
    // Balances are public on Solana, so a wallet address is enough to look at your own page.
    const actor = me || (ADDRESS.test(String(req.query.owner)) ? String(req.query.owner) : ''), wallet = proved || (ADDRESS.test(String(req.query.wallet)) ? String(req.query.wallet) : actor)
    let row = await coin(req, actor, false)
    if (!row.live) { if (!row.signature || !await arrived(String(row.id), String(row.mint), actor)) throw new Refused(404, 'That token could not be found.'); row = await coin(req, actor) }
    const id = String(row.id), mint = String(row.mint), [[market], prices, board, held, fees, owns, stock] = await Promise.all([
      markets([row], 2500), ask('prices', actor, id), ask('board', actor, id), pool(id).catch(() => null), row.creator === actor ? chain.fees(String(row.payee), mint).catch(() => 0) : 0,
      wallet ? chain.held(wallet, [mint]).then(all => all.get(mint) ?? 0).catch(() => 0) : 0, ask('stocked', '', '', { games: [Number(row.game)] }),
    ])
    return {
      ...card(row, market), ...purse(row), fees, held: owns, items: Number(stock[0]?.items ?? 0), prices: prices.map(p => [Number(p.at), Number(p.price)]),
      pool: held === null ? null : { total: held + Number(row.paid), left: Math.max(0, held - (Number(row.owed) - Number(row.paid))), ...pace(row, held) },
      board: board.map(b => ({ by: short(b.actor), score: Number(b.score), earned: Number(b.earned), mine: !!b.mine })),
    }
  }))
  router.use((error: { type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(error.type === 'entity.too.large' ? 413 : 400).json({ error: 'That request could not be read.' }) })
  return router
}

// What wallets and explorers read about a token. The address is written into the token for good, so it must never move.
export function coinCards(store: CoinStore | undefined, origin: string) {
  const router = express.Router()
  router.get('/:id', rateLimit({ windowMs: 60_000, limit: 240 }), async (req, res) => {
    const id = String(req.params.id), [row] = store && ID.test(id) ? await store({ action: 'one', actor: '', id, args: {} }).catch(() => []) : []
    if (!row) return void res.status(404).json({ error: 'Not found' })
    res.set({ 'Cache-Control': 'public, max-age=300', 'Access-Control-Allow-Origin': '*' }).json({
      name: row.name, symbol: row.symbol, description: `Players earn ${row.symbol} by playing ${row.title} on BlockTok. Test network only, no real value.`,
      image: `${origin}/t/${row.id}.png`, external_url: `${origin}/#token/${row.id}`, website: `${origin}/#token/${row.id}`, showName: true,
    })
  })
  return router
}
