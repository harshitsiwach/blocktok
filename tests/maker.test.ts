import assert from 'node:assert/strict'
import test from 'node:test'
import { BadCreation, levelsOf, LIMITS, newHero, newThen, newThing, problems, readCreation, type Creation } from '../shared/maker/doc.ts'
import { RATE, rest, World, type Input } from '../shared/maker/engine.ts'
import { pilot } from '../shared/maker/pilot.ts'
import { remix, sketch, starterOf, starters } from '../shared/maker/starters.ts'
import { Journey } from '../shared/maker/replay.ts'
import { isOfficial, originals, sampleOf } from '../shared/official.ts'
import { dropThing, resize, tidy } from '../client/src/maker/drafts.ts'

const make = (values: Partial<Creation>, rows: string[]): Creation => readCreation({ ...starterOf('blank-side')!.make(1), ...values, ...sketch(rows) })
const floor = '#'.repeat(24), air = '.'.repeat(24), sky = (n: number) => Array<string>(n).fill(air)
const play = (w: World, seconds: number, input: Partial<Input> | ((w: World) => Input) = {}) => {
  for (let i = 0; i < seconds * RATE && !w.over; i++) {
    w.step(typeof input === 'function' ? input(w) : { ...rest(), ...input })
    w.moments.length = 0
  }
  return w
}
const bot = (id: string, seed: number, seconds = 150) => play(new World(starterOf(id)!.make(seed), seed ^ 77), seconds, pilot)
const seeds = [12345, 2654448106, 1013916571, 3668352332, 2027820797]

test('every starter is valid, survives a save and load, and covers genuinely different kinds of game', () => {
  assert.equal(new Set(starters.map(s => s.id)).size, starters.length)
  for (const s of starters) for (const seed of seeds) {
    const doc = s.make(seed)
    assert.deepEqual(readCreation(JSON.parse(JSON.stringify(doc))), doc, s.id)
    assert.deepEqual(problems(doc), [], s.id)
    assert.ok(JSON.stringify(doc).length < LIMITS.bytes)
    for (let i = 0; i < 5; i++) readCreation(remix(doc, seed + i))
  }
  const docs = starters.map(s => s.make(1))
  assert.equal(new Set(docs.map(d => d.control)).size, 9)
  assert.deepEqual([...new Set(docs.map(d => d.view))].sort(), ['3d', 'eyes', 'flat'])
  assert.equal(new Set(docs.map(d => d.look.style)).size, 6)
})

test('generated levels can be finished', () => {
  for (const id of ['jump', 'space', 'doom', 'hopper', 'kart', 'brick', 'survivor']) {
    for (const seed of seeds.slice(0, 3)) assert.equal(bot(id, seed).over, 'win', `${id} ${seed}`)
  }
  // A robot putts about as well as a beginner, so give it a few goes at every green.
  for (const seed of [1, 4, 6, 7, 12]) assert.ok([1, 2, 3, 4, 5, 6].some(luck => play(new World(starterOf('golf')!.make(seed), luck), 90, pilot).over === 'win'), `golf ${seed}`)
  assert.ok(seeds.filter(seed => bot('sling', seed).over === 'win').length >= 3, 'forts can be knocked down')
  assert.ok(Array.from({ length: 12 }, (_, i) => i * 7919 + 1).some(seed => bot('bomber', seed).over === 'win'), 'bomb mazes can be cleared')
})

test('the same seed and inputs always give the same game', () => {
  const state = (w: World) => [w.score, w.lives, w.tick, w.hero.x, w.hero.y, w.actors.length]
  for (const id of ['survivor', 'skate', 'bomber']) assert.deepEqual(state(bot(id, 9, 20)), state(bot(id, 9, 20)))
})

test('files are data only: unknown art, code, oversized levels and broken references are refused', () => {
  const doc = starterOf('jump')!.make(1)
  const bad = (change: object, why: RegExp) => assert.throws(() => readCreation({ ...doc, ...change }), (e: Error) => e instanceof BadCreation && why.test(e.message), String(why))
  bad({ v: 2 }, /not made/)
  bad({ title: ' \u200b ' }, /Title/)
  bad({ w: 1e9 }, /Width/)
  bad({ w: 120, h: 48, map: '.'.repeat(5760) }, /squares/)
  bad({ map: doc.map.slice(1) }, /map/)
  bad({ map: '<'.repeat(doc.map.length) }, /map/)
  bad({ hero: { ...doc.hero, art: 'https://evil.example/x.png' } }, /picture/)
  bad({ hero: { ...doc.hero, art: 'p0' } }, /picture/)
  bad({ hero: { ...doc.hero, speed: Infinity } }, /Speed/)
  bad({ look: { ...doc.look, ground: 'red;}' } }, /colour/)
  bad({ places: [[99, 1, 1]] }, /Character/)
  bad({ things: Array(LIMITS.things + 1).fill(newThing()) }, /up to/)
  bad({ control: 'constructor' }, /controls/)
  bad({ pixels: ['x'.repeat(255) + '!'] }, /drawing/)
  const read = readCreation({ ...doc, title: ' Fox\n\u202eDash ', script: 'alert(1)', hero: { ...doc.hero, onload: 'x' } })
  assert.equal(read.title, 'Fox Dash')
  assert.ok(!JSON.stringify(read).includes('alert') && !('onload' in read.hero))
})

test('the maker explains what is missing before a game can be published', () => {
  const doc = starterOf('jump')!.make(1)
  assert.match(problems({ ...doc, places: [] })[0], /finish/)
  assert.match(problems({ ...doc, places: [], goal: { win: 'defeat', n: 0, time: 0 } })[0], /enemy/)
  assert.deepEqual(problems({ ...doc, places: [], goal: { win: 'endless', n: 0, time: 0 } }), [])
  assert.deepEqual(problems({ ...doc, places: [], rules: [{ when: 'score', thing: 0, n: 50, then: [newThen('win')] }] }), [], 'a custom rule can win the game')
})

test('platforming: walking, jumping, coins, stomping, spikes and falling', () => {
  const things = [newThing({ name: 'Coin', points: 10 }), newThing({ name: 'Bug', touch: 'hurt', hp: 1, stomp: true, points: 50 }), newThing({ name: 'Flag', touch: 'win' })]
  const run = play(new World(make({ things }, [...sky(8), '.@..A...............C...', floor]), 1), 8, { x: 1 })
  assert.equal(run.over, 'win')
  assert.equal(run.collected, 1)
  const high = new World(make({ things }, [...sky(9), '.@......................', floor]), 1)
  play(high, .2)
  assert.equal(high.hero.ground, true)
  play(high, .25, { jump: true })
  assert.ok(high.hero.y < 8, `jumped to ${high.hero.y}`)
  const stomp = new World(make({ things }, [...sky(6), '..@.....................', ...sky(2), '..B.....................', floor]), 1)
  play(stomp, 1)
  assert.deepEqual([stomp.defeated, stomp.lives, stomp.score], [1, 3, 50])
  assert.equal(play(new World(make({ things }, [...sky(9), '.@.^....................', floor]), 1), 1, { x: 1 }).lives, 2)
  const pit = play(new World(make({ things, hero: newHero({ lives: 1 }) }, [...sky(9), '.@......................', '###.....................']), 1), 4, { x: 1 })
  assert.deepEqual([pit.over, pit.reason], ['lose', 'Out of lives'])
})

test('keys open locks, crates can be pushed and portals connect', () => {
  const things = [newThing({ name: 'Key', touch: 'key' }), newThing({ name: 'Out', touch: 'win' }), newThing({ name: 'Box', touch: 'push' }), newThing({ name: 'Hole', touch: 'portal' })]
  const top = (row: string) => new World(make({ control: 'walk', things }, ['############', row, ...Array<string>(6).fill('############')]), 1)
  assert.equal(play(top('#@..A..l..B#'), 6, { x: 1 }).over, 'win')
  assert.equal(play(top('#@.....l..B#'), 6, { x: 1 }).over, null)
  const push = play(top('#@.C......##'), 3, { x: 1 })
  assert.ok(push.actors[0].x > 8 && push.hero.x > 7, 'the box moved ahead of the hero')
  assert.equal(play(top('#@.D####D.B#'), 4, { x: 1 }).over, 'win')
})

test('custom rules: messages, spawns, transformations, gravity and endings', () => {
  const things = [newThing({ name: 'Star', art: 'star' }), newThing({ name: 'Bat', art: 'bat', touch: 'none', move: 'hover', float: true })], rows = [...sky(9), '.@.A....................', floor]
  const world = (rules: Creation['rules']) => new World(make({ things, rules, goal: { win: 'endless', n: 0, time: 0 } }, rows), 3)
  const hello = world([{ when: 'start', thing: 0, n: 0, then: [{ ...newThen('say'), text: 'Hi!' }] }])
  hello.step(rest())
  assert.ok(hello.moments.some(m => m.kind === 'say' && m.text === 'Hi!'))
  assert.equal(play(world([{ when: 'touch', thing: 0, n: 0, then: [{ ...newThen('spawn'), thing: 1, n: 3 }] }]), 1, { x: 1 }).actors.filter(a => a.kind === 1).length, 3)
  assert.equal(play(world([{ when: 'time', thing: 0, n: 1, then: [{ ...newThen('turn'), thing: 0, n: 1 }] }]), 1.5).actors[0].kind, 1)
  assert.equal(play(world([{ when: 'press', thing: 0, n: 0, then: [newThen('flip')] }]), .1, { jump: true }).flip, -1)
  assert.equal(play(world([{ when: 'every', thing: 0, n: 1, then: [{ ...newThen('score'), n: 5 }] }]), 3.1).score, 15)
  const win = play(world([{ when: 'score', thing: 0, n: 10, then: [newThen('win')] }]), 2, { x: 1 })
  assert.deepEqual([win.over, win.reason], ['win', 'You did it'])
})

test('crates in slingshot games fall when their support is gone', () => {
  const things = [newThing({ name: 'Imp', touch: 'hurt', hp: 1 })]
  const rows = [...sky(6), '..........bbbb..........', '..........b..b..........', '..........b..b..........', '.@........bA.b..........', floor]
  const w = new World(make({ control: 'aim', side: true, things, goal: { win: 'defeat', n: 0, time: 0 }, hero: newHero({ jump: 9, lives: 5 }) }, rows), 1)
  play(w, 1)
  assert.equal(w.cells.filter(c => c === 'b').length, 10, 'a fort stands up by itself')
  for (const y of [7, 8, 9]) w.clear(13, y)
  play(w, 1)
  assert.equal(w.tile(13, 9), 'b', 'the unsupported end of the roof came down')
  assert.equal(w.tile(10, 6), 'b', 'the end above a pillar stayed up')
  w.smash(10, 9)
  assert.equal(w.defeated, 0, 'broken crates are not defeated enemies')
})

test('editing keeps a game valid: resizing, deleting characters and changing controls', () => {
  for (const { id, make } of starters) {
    const doc = make(5)
    for (const [w, h] of [[doc.w + 12, doc.h], [doc.w - 12, doc.h], [doc.w, doc.h + 3], [doc.w, doc.h - 2]]) {
      const next = readCreation(tidy(resize(doc, w, h)))
      assert.ok(next.places.every(([, x, y]) => x < next.w && y < next.h), id)
    }
    let smaller = doc
    while (smaller.things.length) readCreation(smaller = dropThing(smaller, 0))
    for (const control of ['run', 'dash', 'fly', 'walk', 'step', 'drive', 'slide', 'aim', 'tap'] as const) {
      const next = readCreation(tidy({ ...doc, control }))
      assert.doesNotThrow(() => play(new World(next, 4), 6, pilot), `${id} as ${control}`)
    }
  }
})

test('the endless runner keeps building new ground and never piles up old characters', () => {
  const doc = starterOf('skate')!.make(1), w = new World(doc, 5)
  play(w, 120, world => {
    world.lives = 9
    return pilot(world)
  })
  assert.ok(w.dist > 900, String(w.dist))
  assert.ok(w.actors.length < 60)
})

test('every built-in game in the feed exists exactly once', () => {
  assert.equal(new Set(originals).size, originals.length)
  assert.ok(originals.every(isOfficial) && originals.length === 26)
  for (const id of ['', 'doom', '__proto__', 'made-blank-side', 'constructor']) assert.equal(isOfficial(id), false, id)
})

test('levels, combos, new pickups and new moves work, and older games still load', () => {
  const base = starterOf('blank-side')!.make(1), old = JSON.parse(JSON.stringify(base)) as Record<string, unknown>
  delete old.more
  delete old.combo
  assert.deepEqual([readCreation(old).more, readCreation(old).combo], [[], false])
  const level = { w: base.w, h: base.h, map: base.map, start: base.start, places: base.places, scene: 'lava' as const }, doc = readCreation({ ...base, more: [level, level] })
  assert.deepEqual(levelsOf(doc).map(l => l.look.scene), ['sky', 'lava', 'lava'])
  assert.throws(() => readCreation({ ...base, more: Array(8).fill(level) }), /extra levels/)
  assert.throws(() => readCreation({ ...base, more: [{ ...level, places: [[9, 1, 1]] }] }), /Character/)
  assert.deepEqual(problems(readCreation({ ...base, more: [{ ...level, places: [] }] })), ['Level 2: add a finish: a character that wins the game when touched.'])
  const game = new Journey(doc, 1), run = () => { const at = game.level; while (!game.world.over) game.step({ ...rest(), x: 1 }); return at }
  assert.deepEqual([run(), game.between, game.over], [0, true, null])
  const first = game.world.total
  game.step({ ...rest(), x: 1 })
  assert.ok(game.level === 1 && game.world.total >= first)
  run(); game.step(rest()); run()
  assert.deepEqual([game.level, game.over, game.result.won], [2, 'win', true])

  // A row of coins: worth more each time with combos on, twice as much after the pickup.
  const coins = (more: object, places: [number, number, number][]) => { const w = new World(readCreation({ ...base, things: [base.things[0], base.things[1], newThing({ name: 'Two', art: 'bolt', touch: 'double', points: 0 }), newThing({ name: 'Pull', art: 'magnet', touch: 'magnet', points: 0 }), newThing({ name: 'Big', art: 'mushroom', touch: 'big', points: 0 }), newThing({ name: 'Foe', art: 'goblin', touch: 'hurt', hp: 9, points: 5 })], places, ...more }), 1); for (let i = 0; i < 240; i++) w.step({ ...rest(), x: 1 }); return w }
  const row = Array.from({ length: 10 }, (_, i): [number, number, number] => [0, 4 + i, 11])
  assert.equal(coins({}, row).score, 100)
  assert.ok(coins({ combo: true }, row).score > 100)
  assert.equal(coins({}, [[2, 3, 11], ...row]).score, 200)
  assert.equal(coins({}, [[3, 3, 11], [0, 6, 8], [0, 9, 8]]).score, 20)
  const giant = coins({}, [[4, 3, 11], [5, 6, 11]])
  assert.deepEqual([giant.lives, giant.defeated], [giant.doc.hero.lives, 1])

  // Token gifts come only from the creator's rules, never add up past a full reward, and travel to the next level.
  const gifts = new Journey(readCreation({ ...base, more: [level], rules: [{ when: 'start', thing: 0, n: 0, then: [{ ...newThen('gift'), n: 70 }] }] }), 1)
  while (!gifts.between) gifts.step({ ...rest(), x: 1 })
  assert.equal(gifts.world.gifts, 70)
  gifts.step(rest())
  assert.equal(gifts.result.gifts, 100)
  // Blinking never ends inside a wall, and a boomerang hits on the way back as well.
  const wall = base.map.split(''); for (let y = 8; y < 12; y++) wall[y * base.w + 6] = '#'
  const jumper = new World(readCreation({ ...base, map: wall.join(''), hero: { ...base.hero, power: 'blink' } }), 1)
  for (let i = 0; i < 200; i++) { jumper.step({ ...rest(), x: 1, power: true }); assert.ok(!jumper.solid(Math.floor(jumper.hero.x), Math.floor(jumper.hero.y))) }
  assert.ok(jumper.hero.x < 6)
  const thrower = new World(readCreation({ ...base, hero: { ...base.hero, power: 'boomerang', rate: 1 }, things: [base.things[0], newThing({ name: 'Foe', art: 'goblin', touch: 'none', hp: 9 })], places: [[1, 7, 11]], goal: { win: 'defeat', n: 0, time: 0 } }), 1)
  for (let i = 0; i < 70; i++) thrower.step({ ...rest(), power: i === 0 })
  assert.equal(thrower.actors[0].hp, 7)
})

test('the full games in the feed can be finished', () => {
  for (const id of ['made-jump', 'made-space', 'made-doom', 'made-hopper', 'made-brick', 'made-sling', 'made-boss']) {
    let won = false
    for (let seed = 1; seed < 7 && !won; seed++) { const game = new Journey(sampleOf(id), seed); for (let t = 0; !game.over && t < 400 * RATE; t++) { game.step(pilot(game.world)); game.world.moments.length = 0 } won = game.over === 'win' }
    assert.ok(won, id)
  }
})
