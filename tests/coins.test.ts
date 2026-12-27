import assert from 'node:assert/strict'
import test from 'node:test'
import { paceOf, preview, readPlan, simplePlan, splitDrop, SUPPLY, tickerFrom, tickerProblem, UNIT, worth, type EarnPlan } from '../shared/coin.ts'
import { newThen } from '../shared/maker/doc.ts'
import { BadReplay, replay, snap } from '../shared/maker/replay.ts'
import { starterOf, starters } from '../shared/maker/starters.ts'
import { coinContract } from './coinContract.ts'
import { ann, bench, bob, cat, phantom, record, site } from './coinSite.ts'
import { market } from './fakeChain.ts'

test('token records: launches, rounds, limits and claims', () => coinContract(bench()))

test('tickers, limits and price previews are sensible', () => {
  assert.deepEqual(['Fox Trot', 'Midnight Skate Run', 'Go', 'Solar', 'Sol', '!!'].map(tickerFrom), ['FOX', 'MISKRU', 'GO', 'SOLAR', 'SOLG', 'GAME'])
  assert.equal(tickerProblem('FOX'), '')
  assert.match(tickerProblem('USDC'), /well-known/)
  assert.match(tickerProblem('F'), /2 to 10/)
  const { day, player, round } = paceOf(100_000_000 * UNIT, 30)
  assert.ok(day * 30 <= 100_000_000 * UNIT && player * 20 <= day && round * 5 <= player)
  assert.deepEqual([0, 50, 100, 1e9, -5].map(score => worth(simplePlan, 100, 50, { score, won: false, gifts: 0 })), [0, 25, 50, 50, 0])
  const buy = preview('buy', 1e8, market)
  assert.ok(buy.out > 0 && buy.impact > .2 && preview('sell', buy.out, { ...market, base: market.base - buy.out, quote: market.quote + 1e8 * .9875 }).out < 1e8)
  assert.equal(preview('buy', 0, market).out, 0)
})

test('a recorded round replays to exactly the same score in every kind of game', () => {
  for (const s of starters) {
    const doc = s.make(77), { moves, ...result } = record(doc, 5, 3600), { ticks, ...again } = replay(doc, 5, moves)
    assert.deepEqual(again, result, s.id)
    assert.ok(ticks > 0)
  }
  const doc = starterOf('jump')!.make(1)
  for (const bad of ['!', 'AAAA', btoa('\x01'), btoa('\xff\xff\xff\x7f\x00'), btoa('\x01\x04')]) assert.throws(() => replay(doc, 1, bad), BadReplay)
  // Hand-written input cannot push harder than real controls.
  assert.deepEqual(snap({ x: 99, y: NaN, jump: true, power: false, turn: 1e9, point: [1e9, 0], taps: Array(9).fill([1, 1]), launch: [99, -99] }), { x: 1, y: 0, jump: true, power: false, turn: 3, point: [200, 0], taps: [[1, 1], [1, 1], [1, 1]], launch: [8, -8] })
})

test('only the creator can launch, once, and the game is then locked', async t => {
  const { call, form, sign, launch, game, doc } = await site(t)
  await call('', 'coins', form, 401)
  await call(bob, 'coins', form, 403)
  await call(bob, 'coins/plan', { game }, 403)
  const plan = await call(ann, 'coins/plan', { game })
  assert.ok(plan.par.best > 1000 && plan.costs.length === 3)
  for (const bad of [{ symbol: 'USDC' }, { symbol: 'x!' }, { name: ' ' }, { name: 'x'.repeat(33) }, { goal: 0 }, { days: 1 }, { share: 90 }, { art: 'nope' }, { tint: 'red' }]) await call(ann, 'coins', { ...form, ...bad }, 400)
  const made = await call(ann, 'coins', form)
  assert.equal(made.digest, undefined)
  await call(bob, 'coins/send', sign(made), 400)
  await call(ann, 'coins/send', { ...sign(made), ticket: made.ticket.replace(/^./, 'x') }, 400)
  await call(ann, 'coins/send', { ticket: made.ticket, tx: made.tx }, 409)
  await call('', `coins/${made.id}`, undefined, 404)
  assert.deepEqual((await call('', 'coins')).items, [])
  // Signing an older version of the form cannot put different details on Solana than BlockTok shows.
  await call(ann, 'coins', { ...form, symbol: 'OTHER' })
  assert.match((await call(ann, 'coins/send', sign(made), 409)).error, /changed the token/)
  const id = await launch()
  assert.equal(id, made.id)
  await call(ann, 'coins', form, 409)
  const shown = await call('', `coins/${id}`)
  assert.deepEqual([shown.symbol, shown.title, shown.pool.total, shown.market.price, shown.mine], ['FOX', 'Fox Trot', SUPPLY / 10, market.price, false])
  assert.ok(!JSON.stringify(shown).includes(ann))
  assert.equal((await call('', 'creations')).items[0].coin.symbol, 'FOX')
  assert.match((await call(ann, `creations/${game}`, { doc }, 409, 'PUT')).error, /locked/)
  assert.match((await call(ann, `creations/${game}`, undefined, 409, 'DELETE')).error, /token/)
  const card = await call('', `/t/${id}`)
  assert.deepEqual([card.symbol, card.image], ['FOX', `https://blocktok.example/t/${id}.png`])
})

test('players earn from replayed scores, never from claimed ones', async t => {
  const { call, launch, play, game, doc, db, held } = await site(t)
  await call(bob, 'coins/runs', { game }, 404)
  const id = await launch(), pace = paceOf(SUPPLY / 10, 30)
  assert.match((await call(ann, 'coins/runs', { game })).why, /Creators/)
  const { start, moves, score } = await play(bob)
  assert.deepEqual([start.round, start.player, start.goal, start.today], [pace.round, pace.player, 1000, 0])
  await call(cat, `coins/runs/${start.run}`, { moves }, 404)
  const got = await call(bob, `coins/runs/${start.run}`, { moves, score: 1e9 })
  assert.deepEqual([got.score, got.earned, got.why], [score, worth(simplePlan, 1000, pace.round, { score, won: false, gifts: 0 }), ''])
  assert.deepEqual(await call(bob, `coins/runs/${start.run}`, { moves }), { score, earned: got.earned, why: '' })
  assert.equal((await call(bob, `coins/${id}`)).unclaimed, got.earned)
  // Somebody else's moves on a different seed, broken moves and impossible speed all earn nothing.
  const quick = await play(bob, 0)
  assert.match((await call(bob, `coins/runs/${quick.start.run}`, { moves: quick.moves }, 422)).error, /faster/)
  await call(bob, `coins/runs/${quick.start.run}`, { moves: 'AAAA' }, 422)
  const old = await play(bob, 3 * 3600)
  await call(bob, `coins/runs/${old.start.run}`, { moves: old.moves }, 410)
  // Five full rounds is a day's worth. A sixth still counts for the board.
  for (let i = 0; i < 5; i++) { const r = await play(bob); await call(bob, `coins/runs/${r.start.run}`, { moves: r.moves }) }
  const last = await play(bob), capped = await call(bob, `coins/runs/${last.start.run}`, { moves: last.moves })
  assert.equal(capped.earned, 0)
  assert.match(capped.why, /today/)
  const page = await call(bob, `coins/${id}`), total = page.unclaimed as number
  assert.ok(total <= pace.player && total > pace.round * 4)
  assert.deepEqual([page.board.length, page.board[0].mine], [1, true])
  assert.equal(page.pool.left, SUPPLY / 10 - total)
  // An empty pool stops promising, whatever the limits say.
  held.set(id, total + 5)
  db.prepare(`UPDATE coin_runs SET day = '2000-01-01'`).run()
  const tail = await play(cat), rest = await call(cat, `coins/runs/${tail.start.run}`, { moves: tail.moves })
  assert.ok(rest.earned <= 5)
  assert.equal(doc.title.length > 0, true)
})

test('claims pay once, survive failures and cannot be raced into paying twice', async t => {
  const { call, launch, play, sign, chain, held, db } = await site(t), id = await launch(), state = () => db.prepare('SELECT state FROM coin_claims ORDER BY rowid').all().map(r => r.state)
  await call(bob, `coins/${id}/claim`, {}, 409)
  const earn = async () => { const r = await play(bob); return (await call(bob, `coins/runs/${r.start.run}`, { moves: r.moves })).earned as number }
  const first = await earn()
  chain.broke = true
  assert.match((await call(bob, `coins/${id}/claim`, {}, 409)).error, /test SOL/)
  chain.broke = false
  const offer = await call(bob, `coins/${id}/claim`, {})
  assert.equal(offer.amount, first)
  await call(cat, 'coins/send', sign(offer), 400)

  // While the payout is on its way, a broken copy of the same request must not free it to be claimed again.
  chain.delay = 250
  const paying = call(bob, 'coins/send', sign(offer))
  await new Promise(done => setTimeout(done, 80))
  await Promise.all([call(bob, 'coins/send', sign(offer)), fetchLoose(call, bob, offer.ticket)])
  await paying
  assert.deepEqual(state(), ['void', 'paid'])
  assert.equal(held.get(id), SUPPLY / 10 - first)
  await call(bob, `coins/${id}/claim`, {}, 409)
  assert.equal((await call(bob, 'coins/send', sign(offer))).state, 'done')
  assert.equal(held.get(id), SUPPLY / 10 - first)

  // The network goes quiet: the claim stays reserved until Solana is certain, then can be made again.
  chain.delay = 0
  const second = await earn(), slow = await call(bob, `coins/${id}/claim`, {})
  assert.equal(slow.amount, second)
  chain.verdict = 'pending'
  assert.equal((await call(bob, 'coins/send', sign(slow), 202)).state, 'pending')
  assert.match((await call(bob, `coins/${id}/claim`, {}, 409)).error, /on its way/)
  assert.equal((await call('', `coins/wallet/${bob}`)).items[0].moving, second)
  chain.verdict = 'expired'
  const again = await call(bob, `coins/${id}/claim`, {})
  assert.equal(again.amount, second)
  chain.verdict = 'done'
  assert.equal((await call(bob, 'coins/send', sign(again))).state, 'done')
  const [mine] = (await call('', `coins/wallet/${bob}`)).items
  assert.deepEqual([mine.earned, mine.unclaimed, mine.moving, mine.held], [first + second, 0, 0, first + second])
  assert.equal(held.get(id), SUPPLY / 10 - first - second)
})
const fetchLoose = (call: (actor: string, path: string, body: object, status: number) => Promise<unknown>, actor: string, ticket: string) => call(actor, 'coins/send', { ticket, tx: 'signed nonsense' }, 200).catch(() => {})

test('creators choose how scores turn into tokens', () => {
  const plan = (more: Partial<EarnPlan>): EarnPlan => ({ ...simplePlan, ...more }), pay = (p: EarnPlan, score: number, won = false, gifts = 0, bonus = 0) => worth(p, 100, 1000, { score, won, gifts }, bonus)
  assert.deepEqual([pay(plan({ by: 'win' }), 99), pay(plan({ by: 'win' }), 0, true)], [0, 1000])
  const steps = plan({ by: 'steps', steps: [[50, 25], [100, 60], [200, 100]] })
  assert.deepEqual([10, 50, 150, 999].map(n => pay(steps, n)), [0, 250, 600, 1000])
  assert.deepEqual([pay(plan({ by: 'rules' }), 1e6, true), pay(plan({ by: 'rules' }), 0, false, 40), pay(plan({ by: 'rules' }), 0, false, 900)], [0, 400, 1000])
  assert.equal(pay(plan({}), 50, false, 0, .5), 750)
  assert.deepEqual(readPlan({ ...steps, steps: [[200, 100], [50, 25]] })?.steps, [[50, 25], [200, 100]])
  for (const bad of [null, 'win', {}, { ...simplePlan, by: 'constructor' }, { ...simplePlan, first: 500 }, { ...simplePlan, only: 1 }, { ...steps, steps: [] }, { ...steps, steps: [[50, 101]] }, { ...steps, steps: [[-5, 50]] }, { ...steps, steps: Array(6).fill([1, 1]) }]) assert.equal(readPlan(bad), undefined, JSON.stringify(bad))
  // A drop never hands out more than was put in, and higher places get more.
  const people = Array.from({ length: 10 }, (_, i) => `p${i}`), top = splitDrop('top', 1_000_003, people), all = splitDrop('all', 1_000_003, people)
  for (const list of [top, all]) assert.ok(list.reduce((n, [, amount]) => n + amount, 0) <= 1_000_003)
  assert.ok(top.every(([, n], i) => !i || n <= top[i - 1][1]) && top[0][1] > all[0][1])
})

test('plans, bonuses and in-game rules are paid the way the token page says', async t => {
  const won = await site(t), id = await won.launch({ plan: { ...simplePlan, by: 'win', first: 50 } }), shown = await won.call('', `coins/${id}`), pace = paceOf(SUPPLY / 10, 30)
  assert.deepEqual([shown.plan.by, shown.plan.first], ['win', 50])
  await won.call(ann, 'coins', { ...won.form, plan: { ...simplePlan, first: 7 } }, 400)
  const first = await won.round(bob), second = await won.round(bob)
  assert.equal(first.earned, first.won ? Math.floor(pace.round * 1.5) : 0)
  assert.equal(second.earned, second.won ? pace.round : 0, 'the daily bonus counts once')
  // Tokens handed out by the game's own rules. The page and the replay agree on how much.
  const gifts = await site(t, doc => ({ ...doc, rules: [{ when: 'score', thing: 0, n: 40, then: [{ ...newThen('gift'), n: 30 }] }] }))
  assert.equal((await gifts.call(ann, 'coins/plan', { game: gifts.game })).gives, true)
  await gifts.launch({ plan: { ...simplePlan, by: 'rules' } })
  const got = await gifts.round(bob)
  assert.deepEqual([got.gifts, got.earned], [30, Math.floor(pace.round * .3)])
})

test('players can use a wallet of their own, and one login cannot be many players', async t => {
  const { call, form, launch, round, sign, chain, game } = await site(t), id = await launch({}, phantom), [mint] = [`mint${id}`]
  // Launched, and paid for, by the outside wallet. The game's creator is still who she was.
  assert.equal((await call(ann, `coins/${id}`)).mine, true)
  await call(ann, `coins/${id}/collect`, {}, 409)
  await call(ann, 'coins/send', sign(await call(ann, `coins/${id}/collect`, {}, 200, 'POST', phantom)))
  assert.match((await call(ann, 'coins/runs', { game }, 200, 'POST', phantom)).why, /Creators/)
  const { earned } = await round(bob), mine = 'M'.repeat(44)
  await call(bob, 'coins/send', sign(await call(bob, `coins/${id}/claim`, {}, 200, 'POST', mine)))
  assert.deepEqual([[...(await chain.held(mine, [mint])).values()], [...(await chain.held(bob, [mint])).values()]], [[earned], [0]])
  // Opening another wallet inside the same login does not make a second player.
  await call(`${cat}/shared`, 'coins/runs', { game })
  assert.match((await call(`${'D'.repeat(44)}/shared`, 'coins/runs', { game }, 403)).error, /already plays/)
  await call(`${cat}/shared`, 'coins/runs', { game })
  await call('', 'coins', form, 401)
})

test('creators can thank their players, and newcomers get free test SOL once', async t => {
  const { call, launch, round, sign, chain, held } = await site(t), id = await launch()
  assert.match((await call(ann, `coins/${id}/drop`, { to: 'top', amount: 5 * UNIT }, 409)).error, /Nobody/)
  const { earned } = await round(bob)
  await round(cat)
  const look = await call(ann, `coins/${id}/drop`, { to: 'all', amount: 100 * UNIT, look: true })
  assert.deepEqual([look.people, look.each, look.tx], [2, 50 * UNIT, undefined])
  for (const bad of [{ to: 'everyone', amount: UNIT }, { to: 'all', amount: 1 }, { to: 'all', amount: 'x' }]) await call(ann, `coins/${id}/drop`, bad, 400)
  const before = held.get(id)!, drop = await call(ann, `coins/${id}/drop`, { to: 'all', amount: 100 * UNIT })
  await call(ann, 'coins/send', sign(drop))
  await call(ann, 'coins/send', sign(drop))
  assert.equal(held.get(id), before + 100 * UNIT)
  assert.equal((await call(bob, `coins/${id}`)).unclaimed, earned + 50 * UNIT, 'counted once, however often it is sent')
  assert.equal((await call(bob, `coins/${id}`)).board.length, 2)
  assert.deepEqual(await call(bob, 'coins/welcome', {}), { sent: 60_000_000 })
  assert.match((await call(bob, 'coins/welcome', {}, 409)).error, /already/)
  chain.broke = true
  await call(cat, 'coins/welcome', {}, 503)
  chain.broke = false
  await call(cat, 'coins/welcome', {})
})
