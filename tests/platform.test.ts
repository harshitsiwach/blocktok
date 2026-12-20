import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { Wallet } from 'ethers'
import { picks, type Profile } from '../client/src/profile.ts'
import { gameIds } from '../shared/catalog.ts'
import { SkyStack } from '../shared/games/stack.ts'
import { layouts } from '../shared/layout.ts'
import { TICKET_SCORE, type Input } from '../shared/tape.ts'
import { fixture } from './fixture.ts'

test('picks favor private bookmarks and related unplayed games without comparing raw scores', () => {
  const listener: Pick<Profile, 'recent' | 'favorites' | 'bests'> = {
    favorites: [], recent: ['beat', 'beat'], bests: { nova: 0, stack: 0, reef: 0, beat: 55000, hoops: 0 },
  }
  assert.equal(picks(listener)[0].id, 'nova')
  const list = picks({ ...listener, favorites: ['hoops'] })
  assert.equal(list[0].id, 'hoops')
  assert.deepEqual(new Set(list.map(g => g.id)), new Set(gameIds))
})

test('studio verifies the published board, isolates scores, and preserves link-only versions', async t => {
  const { player, advance } = await fixture(t)
  const author = player(), guest = player()
  const layout = { setting: 8, pattern: Array(42).fill(2) }
  const draft = { title: 'Turtle Wave', name: 'Pixel', game: 'reef', layout }
  await author('remixes', { ...draft, layout: { ...layout, setting: 500 } }, 400)
  await author('remixes', { ...draft, layout: { ...layout, pattern: [1, 2] } }, 400)
  const { code } = await author('remixes', draft)
  assert.equal((await guest('remixes'))[0].author,'Pixel')
  assert.equal((await guest(`remixes/${code}`)).remix.mine,false)
  await guest(`remixes/${code}/visibility`, { listed: false },403)
  await author(`remixes/${code}/visibility`, { listed: false })
  assert.deepEqual(await guest('remixes'), [])
  assert.equal((await author('remixes?scope=mine'))[0].listed,false)
  await guest('start', { game: 'stack', remix: code },404)
  const game = { game: 'reef', remix: code }
  const { id, seed } = await guest('start', game)
  assert.equal((await author('start', game)).seed,seed)
  advance(46_000)
  const { score } = await guest('finish', { id, name: 'Fin', tape: [[0,1]], remix: null })
  assert.ok(score >= TICKET_SCORE)
  assert.deepEqual((await guest(`remixes/${code}`)).leaders, [{ name: 'Fin', score, me: true }])
  assert.deepEqual(await guest('leaderboard?game=reef'), [])
  assert.equal((await guest('rewards')).tickets, 0)
})

test('every studio template rejects out-of-range steps before publication', async t => {
  const { player } = await fixture(t)
  const creator = player()
  for (const game of gameIds) {
    const { choices, steps, settings } = layouts[game]
    const draft = { title: 'Test', name: 'Pixel', game, layout: { pattern: Array(steps).fill(0), setting: settings[0] } }
    draft.layout.pattern[steps-1] = choices
    await creator('remixes', draft,400)
    draft.layout.pattern[steps-1] = choices-1
    const { code } = await creator('remixes', draft)
    assert.deepEqual((await creator(`remixes/${code}`)).remix.layout,draft.layout)
  }
})

test('a duel has exactly two seats, one verified score per pilot and a private rematch', async t => {
  const { player, advance } = await fixture(t)
  const a = player(), b = player(), spectator = player()
  const { code } = await a('duels', { game: 'stack', name: 'Racer' })
  const start = { game: 'stack', duel: code, name: 'Fin' }
  assert.equal((await b(`duels/${code}`)).guest, null)
  await b('start', { ...start, game: 'reef' }, 409)
  await b('start', { ...start, remix: code },400)
  const run = await a('start', start)
  assert.equal((await a(`duels/${code}`)).guest, null)
  const rival = await b('start', start)
  const duplicate = await b('start', start)
  assert.equal(run.seed, rival.seed)
  await spectator('start', start,409)
  await a('duels', { rematch: code, name: 'Fin' },409)
  advance(61_000)
  const miss = { name: 'Fin', tape: [[0,1]], score: 555_555 }
  await b('finish', { id: run.id, ...miss },409)
  await b('finish', { id: rival.id, ...miss })
  await b('finish', { id: duplicate.id, ...miss },409)
  await b('start', start,409)
  await a('finish', { id: run.id, name: 'Racer', tape: [[67,1]] })
  const result = await b(`duels/${code}`)
  assert.equal(result.status,'complete')
  assert.equal(result.winner,'host')
  assert.equal(result.host.score,150)
  assert.deepEqual(result.guest,{ name: 'Fin', score: 0, me: true })
  assert.equal((await spectator('duels')).length,0)
  assert.equal((await a('duels'))[0].code,code)
  await spectator('duels', { name: 'Fin', rematch: code },403)
  const again = await b('duels', { name: 'Fin', rematch: code })
  assert.notEqual(again.code,code)
  assert.deepEqual(await a('duels', { name: 'Racer', rematch: code }),again)
  await spectator('start', { ...start, duel: again.code },409)
  const room = await a(`duels/${again.code}`)
  assert.equal(room.guest.me,true)
  assert.equal(room.guest.score,null)
})

test('a completed solo score can be shared once, with the original seed and a firm deadline', async t => {
  const { player, advance } = await fixture(t)
  const host = player(), guest = player()
  const { id, seed } = await host('start',{ game: 'stack' })
  await host('duels', { run: id },403)
  advance(60_000)
  await host('finish',{ id, name: 'Ace', tape: [[67,1]] })
  await guest('duels', { run: id },403)
  const { code } = await host('duels',{ run: id, score: 9_000_000 })
  assert.equal((await host('duels',{ run: id })).code,code)
  assert.equal((await guest(`duels/${code}`)).host.score,150)
  advance(86_399_000)
  const round = await guest('start',{ game: 'stack', duel: code, name: 'Bee' })
  assert.equal(round.seed,seed)
  advance(1000)
  await guest('finish', { id: round.id, name: 'Bee', tape: [[0,1]] },409)
  assert.equal((await host(`duels/${code}`)).status,'expired')
})

function stackTape(seed: number, floors: number) {
  const tower = new SkyStack(seed)
  const tape: Input[] = []
  while (!tower.over) {
    const aligned = Math.abs(tower.moving[tower.axis] - tower.top[tower.axis]) < 40
    const drop = tower.height < floors ? aligned : tower.tick - tower.lastDrop >= 9
    if (drop) tape.push([tower.tick,1])
    tower.step(drop ? 1 : 0)
  }
  return tape
}

test('Monday rollover pays only the best qualifying run per player, breaking ties by first finish', async t => {
  const paid: number[] = []
  let failed = true
  const { player, now, advance } = await fixture(t, { base: {
    async prepare(_to, units = 1) {
      return { hash: randomUUID(), send: async () => { paid.push(units) } }
    },
    status: async () => failed ? 'failed' : 'confirmed',
  } })
  const a = player(), b = player(), c = player(), d = player()
  const { current } = await a('cup')
  assert.equal(current.ends, Date.UTC(2026,0,5))
  const entry = { game: 'stack', cup: current.week }
  await a('start',{ ...entry, game: 'nova' },409)
  await a('start',{ ...entry, remix: 'A' },400)
  const plays = [a,b,c,d,a]
  const starts = await Promise.all(plays.map(p => p('start',entry)))
  assert.equal(new Set(starts.map(s => s.seed)).size,1)
  advance(60_000)
  for (const [i, p] of plays.entries()) {
    const { id, seed } = starts[i]
    await p('finish', { id, name: `P${i}`, tape: stackTape(seed, [6,8,8,7,9][i]), cup: null, score: 7777777 })
    advance(500)
  }
  const live = (await c('cup')).current
  assert.equal(live.players,4)
  assert.equal(live.mine.place,3)
  assert.equal((await a('rewards')).tickets,0)
  await a('duels',{ run: starts[0].id },403)
  const solo = await a('start', { game: 'stack' })
  advance(60_000)
  await a('finish', { id: solo.id, name: 'Pilot', tape: stackTape(solo.seed,12), cup: entry.cup })
  assert.equal((await a('rewards')).tickets,1)
  advance(current.ends - now() - 1000)
  const late = await d('start',entry)
  advance(1000)
  await d('finish',{ id: late.id, name: 'Late', tape: [[0,1]] },409)
  await b('start',entry,409)
  const prize = await a('rewards')
  assert.equal(prize.tickets,2)
  assert.equal(prize.prize.units,3)
  assert.equal((await b('rewards')).prize.units,2)
  assert.equal((await c('rewards')).prize.units,1)
  assert.equal((await d('rewards')).tickets,0)
  const rotated = await d('cup')
  assert.equal(rotated.current.players,0)
  assert.notEqual(rotated.current.game,'stack')
  assert.deepEqual(rotated.previous.leaders.map((r: { name: string }) => r.name), ['P4','P1','P2','P3'])

  const wallet = Wallet.createRandom()
  const identity = { network: 'base', address: wallet.address, units: 100, place: 0 }
  for (const fail of [true,false]) {
    failed = fail
    const { message, nonce } = await a('challenge',identity)
    assert.match(message,/Sky Stack Weekly Cup #1 .*0\.0003 test ETH on Base Sepolia/)
    await a('claim',{ nonce, signature: await wallet.signMessage(message), units: 999 })
    const result = await a('rewards')
    assert.equal(result.tickets,fail ? 2 : 1)
    assert.equal(result.claimedToday,!fail)
  }
  assert.deepEqual(paid, [3,3])
  await a('challenge',identity,409)
  advance(86_400_000)
  assert.match((await a('challenge',identity)).message,/one Sky Stack ticket for 0\.0001/)
})

test('a cup podium below the cutoff is ranked but cannot issue a prize', async t => {
  const { player, now, advance } = await fixture(t)
  const pilot = player()
  const { current } = await pilot('cup')
  const { id } = await pilot('start',{ cup: current.week, game: current.game })
  advance(1000)
  await pilot('finish',{ id, name: 'Ace', tape: [[0,1]] })
  advance(current.ends - now())
  assert.equal((await pilot('cup')).previous.mine.place,1)
  assert.equal((await pilot('rewards')).tickets,0)
})
