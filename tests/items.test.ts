import assert from 'node:assert/strict'
import test from 'node:test'
import { paceOf, simplePlan, SUPPLY } from '../shared/coin.ts'
import { equip, isArt, isDrawing, type Gear, type Perk } from '../shared/items.ts'
import { inkKey, newHero, readCreation } from '../shared/maker/doc.ts'
import { starterOf } from '../shared/maker/starters.ts'
import { ann, bob, cat, phantom, site } from './coinSite.ts'

const boots = { name: 'Sky Boots', about: 'Bouncy.', art: 'rocket', tint: '#51dffb', price: 50_000_000, supply: 2, perk: 'jump', need: 0 }

test('items change the game itself, so every advantage is replayed too', () => {
  const doc = starterOf('jump')!.make(3), gear = (...perks: Perk[]): Gear[] => perks.map(perk => ({ perk, art: 'rocket' })), hero = (...perks: Perk[]) => equip(doc, gear(...perks)).hero
  assert.equal(equip(doc, []), doc)
  assert.deepEqual([hero('life').lives, hero('jump').jumps, hero('swift').speed, hero('blaster').power, hero('look').art], [doc.hero.lives + 1, doc.hero.jumps + 1, doc.hero.speed + 1, 'shoot', 'rocket'])
  assert.deepEqual(hero('none', 'boost'), doc.hero)
  assert.equal(equip({ ...doc, hero: newHero({ lives: 9, speed: 10, jumps: 3 }) }, gear('life', 'jump', 'swift')).hero.lives, 9)
  assert.equal(equip(doc, gear('shield')).rules.at(-1)!.then[0].do, 'shield')
  const drawing = inkKey(1).repeat(256), dressed = equip(doc, [{ perk: 'look', art: drawing }])
  assert.equal(dressed.pixels[Number(dressed.hero.art.slice(1))], drawing)
  readCreation(dressed)
  assert.ok(isArt('fox') && isArt(drawing) && isDrawing(drawing))
  for (const bad of ['', 'nope', '<svg>', `${drawing}x`, '!'.repeat(256), 7, null]) assert.equal(isArt(bad), false)
  assert.equal(doc.hero.art, 'fox')
})

test('a shop: opening it, selling, limits, and the money going to the creator', async t => {
  const { call, game, sign, paid, chain } = await site(t), add = (more: object = {}, status = 200, who = ann) => call(who, 'items', { game, ...boots, ...more }, status)
  await add({}, 409)
  await call(bob, 'items/shop', { game }, 403)
  await call(ann, 'items/send', {}, 404)
  await call(ann, 'coins/send', sign(await call(ann, 'items/shop', { game })))
  assert.deepEqual(await call(ann, 'items/shop', { game }), { done: true })
  await add({}, 403, bob)
  for (const bad of [{ name: ' ' }, { name: 'x'.repeat(25) }, { about: 'x'.repeat(101) }, { price: 5 }, { price: -1 }, { price: 1.5 }, { supply: 0 }, { supply: 20_000 }, { perk: 'constructor' }, { art: 'nope' }, { tint: 'red' }, { need: -1 }]) await add(bad, 400)
  await add({ need: 100 }, 400)
  // She wants to be paid in her own wallet, so items are listed with it.
  const { item } = await call(ann, 'items', { game, ...boots }, 200, 'POST', phantom), id = String(item.id), list = async (who = '') => (await call(who, `items?game=${game}`)).items
  assert.deepEqual([(await list())[0].name, (await list())[0].sold, (await list())[0].mine], ['Sky Boots', 0, false])
  assert.equal((await call('', `creations/${game}`)).items[0].items, 1)
  const buy = await call(bob, `items/${id}/get`, {})
  assert.equal(buy.serial, 1)
  await call(cat, 'coins/send', sign(buy), 400)
  await call(bob, 'coins/send', { ticket: buy.ticket, tx: 'signed something else' }, 409)
  await call(bob, 'coins/send', sign(buy))
  assert.equal((await call(bob, 'coins/send', sign(buy))).state, 'done')
  assert.deepEqual(paid, [[phantom, 50_000_000]], 'paid once, straight to the creator')
  // Two people at the till at once never get the same number, and the last one is only sold once.
  const [a, b] = await Promise.all([bob, cat].map(who => call(who, `items/${id}/get`, {}).catch(() => null)))
  assert.equal([a, b].filter(Boolean).length, 1)
  chain.verdict = 'failed'
  const winner = a ? bob : cat
  await call(winner, 'coins/send', sign((a ?? b)!), 409)
  chain.verdict = 'done'
  const second = await call(cat, `items/${id}/get`, {})
  assert.equal(second.serial, 2, 'a failed sale puts the number back')
  await call(cat, 'coins/send', sign(second))
  assert.match((await call(cat, `items/${id}/get`, {}, 409)).error, /Sold out/)
  assert.deepEqual([(await list(cat))[0].sold, (await list(cat))[0].owned], [2, 1])
  // Items people own keep the game alive.
  assert.match((await call(ann, `creations/${game}`, undefined, 409, 'DELETE')).error, /own items/)
  await call(bob, `items/${id}/selling`, { on: false }, 403)
  await call(ann, `items/${id}/selling`, { on: false })
  assert.deepEqual([(await list(bob)).length, (await list(ann)).length], [0, 1])
  await call(bob, `items/${id}/get`, {}, 404)
  const card = await call('', `/n/${id}/1`)
  assert.deepEqual([card.name, card.image, card.attributes[1].value], ['Sky Boots #1', `https://blocktok.example/n/${id}.png`, 'Extra jump'])
  await call('', `/n/${id}/3`, undefined, 404)
  await call('', `/n/${id}/x`, undefined, 404)
})

test('owning an item counts in the next round, and only for whoever owns it now', async t => {
  const { call, game, sign, launch, round, play, doc } = await site(t), pace = paceOf(SUPPLY / 10, 30), token = await launch({ goal: 100_000, plan: { ...simplePlan, owners: 100, only: true } })
  await call(ann, 'coins/send', sign(await call(ann, 'items/shop', { game })))
  const add = async (more: object) => String((await call(ann, 'items', { game, ...boots, ...more })).item.id), get = async (who: string, id: string, wallet = '') => call(who, 'coins/send', sign(await call(who, `items/${id}/get`, {}, 200, 'POST', wallet))), hat = await add({ name: 'Hat', price: 0, supply: 50, perk: 'boost' })
  const locked = await call(bob, 'coins/runs', { game })
  assert.deepEqual([locked.run, /own/.test(locked.why)], [null, true])
  await get(bob, hat)
  assert.match((await call(bob, `items/${hat}/get`, {}, 409)).error, /one per player/)
  const got = await round(bob)
  assert.deepEqual([got.start.gear, got.start.bonus], [[{ perk: 'boost', art: 'rocket' }], 1.25])
  assert.equal(got.earned, Math.floor(pace.round * Math.min(1, got.score / 100_000) * 2.25))
  // Unlocked by a score that was checked, not by one that was claimed.
  const trophy = await add({ name: 'Trophy', price: 0, need: got.score + 1, perk: 'life' }), earned = await add({ name: 'Medal', price: 0, need: got.score, perk: 'life' })
  assert.match((await call(bob, `items/${trophy}/get`, {}, 409)).error, /Your best checked score/)
  await get(bob, earned)
  const geared = await play(bob)
  assert.deepEqual(geared.start.gear.map((g: Gear) => g.perk).sort(), ['boost', 'life'])
  assert.equal((await call(bob, `coins/runs/${geared.start.run}`, { moves: geared.moves })).score, geared.score, 'played and replayed with the same extra life')
  assert.equal(doc.hero.lives, 3)
  // Given away: it works for the new owner and no longer for the old one.
  const { items } = await call('', `items/bag/${bob}`), medal = items.find((i: { name: string }) => i.name === 'Medal')
  await call(cat, 'items/give', { address: medal.address, to: bob }, 404)
  await call(bob, 'items/give', { address: medal.address, to: 'nobody' }, 400)
  await call(bob, 'coins/send', sign(await call(bob, 'items/give', { address: medal.address, to: cat })))
  assert.deepEqual([(await call('', `items/bag/${cat}`)).items.map((i: { name: string }) => i.name), (await call('', `items/gear/${bob}/${game}`)).gear.length], [['Medal'], 1])
  // An outside wallet brings its own things along.
  await get(cat, hat, phantom)
  assert.deepEqual([(await call(cat, 'coins/runs', { game }, 200, 'POST', phantom)).gear.length, (await call(cat, 'coins/runs', { game })).gear[0].perk], [1, 'life'])
  assert.ok(token)
})
