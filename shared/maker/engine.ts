import { randomSource } from '../flight.ts'
import { CHUNK, type Creation, type Then, type Thing, type When } from './doc.ts'
import { atan2, cos, hypot, sin } from './exact.ts'

export const RATE = 60
const DT = 1 / RATE
const FAR = 26

export interface Input {
  x: number
  y: number
  jump: boolean
  power: boolean
  turn: number
  point: [number, number] | null
  taps: [number, number][]
  launch: [number, number] | null
}
export const rest = (): Input => ({ x: 0, y: 0, jump: false, power: false, turn: 0, point: null, taps: [], launch: null })

export const HERO = -1, SHOT = -2, FOESHOT = -3, BOMB = -4
export interface Body {
  id: number
  kind: number
  art: string
  x: number
  y: number
  vx: number
  vy: number
  hw: number
  hh: number
  size: number
  dir: 1 | -1
  angle: number
  hp: number
  age: number
  hit: number
  ground: boolean
  placed: boolean
  near: boolean
  dead: boolean
  hidden: boolean
  state: number
  wait: number
  home: [number, number]
}
export interface HeroBody extends Body {
  inv: number
  fast: number
  shield: number
  dash: number
  slash: number
  reload: number
  buffer: number
  coyote: number
  air: number
  climbing: boolean
  drift: boolean
  ready: boolean
  held: boolean
  ride: Body | null
  hop: { from: [number, number]; to: [number, number]; t: number } | null
}

export type Happening = 'jump' | 'land' | 'collect' | 'hurt' | 'zap' | 'hit' | 'shoot' | 'foe' | 'win' | 'lose' | 'bounce' | 'break' | 'open' | 'key' | 'say' | 'gate' | 'lap'
  | 'boom' | 'launch' | 'miss' | 'portal' | 'heal' | 'stomp' | 'pop' | 'step' | 'shield' | 'fast' | 'slash' | 'dash' | 'shake' | 'flip' | 'turn' | 'gift'
export interface Moment { kind: Happening; x: number; y: number; n: number; text: string }

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
const toward = (value: number, goal: number, step: number) => value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step)
export const wrapAngle = (a: number) => atan2(sin(a), cos(a))
const hop = (dx: number, dy: number) => hypot(dx, dy) || 1

export const topSpeed = (n: number) => 2.6 + n * .92
export const pull = (n: number) => 12 + n * 6
export const leap = (n: number) => 1 + n * .46

export class World {
  readonly doc: Creation
  readonly rand: () => number
  readonly hero: HeroBody
  readonly moments: Moment[] = []
  readonly gates: Body[] = []
  readonly paved: boolean
  // With a bouncing ball in play, crates are targets rather than scenery.
  readonly bricks: boolean
  actors: Body[] = []
  shots: Body[] = []
  cells: string[]
  tick = 0
  score = 0
  lives: number
  keys = 0
  collected = 0
  wanted = 0
  defeated = 0
  laps = 0
  gate = 0
  dist = 0
  launches = 0
  version = 0
  over: 'win' | 'lose' | null = null
  reason = ''
  flip = 1
  dark: boolean
  frozen = 0
  // Percent of a full token round handed out by the creator's own rules.
  gifts = 0
  chain = 0
  chained = 0
  twice = 0
  magnet = 0
  giant = 0
  private ids = 0
  private spawnAt: [number, number]
  private laid = 0
  private march = 1
  private drop = false
  private order: number[] = []
  private readonly broken = new Set<number>()
  private readonly timers: number[]
  private readonly clocks: number[]
  private fired: { when: When; thing: number }[] = []
  private readonly spent = new Set<number>()
  private solids: Body[] = []
  private scent: Float32Array | null = null
  private readonly routes = new Map<number, Float32Array>()
  private pressed = false

  constructor(doc: Creation, seed: number, carry?: { score: number; lives: number; gifts: number }) {
    this.doc = doc
    this.rand = randomSource(seed)
    this.cells = [...doc.map]
    this.lives = carry && doc.control !== 'aim' ? carry.lives : doc.hero.lives
    this.score = carry?.score ?? 0
    this.gifts = carry?.gifts ?? 0
    this.dark = doc.look.dark
    this.bricks = doc.things.some(t => t.move === 'ball')
    this.paved = !doc.side && doc.map.includes('-')
    const [sx, sy] = doc.start
    this.hero = {
      ...this.body(HERO, doc.hero.art, doc.hero.size, sx + .5, sy + .5), inv: 0, fast: 0, shield: 0, dash: 0, slash: 0, reload: 0, buffer: 0, coyote: 0, air: 0,
      climbing: false, drift: false, ready: true, held: false, ride: null, hop: null, hidden: doc.control === 'tap', angle: -Math.PI / 2,
    }
    this.shape()
    if (doc.side) this.hero.y = sy + 1 - this.hero.hh
    this.spawnAt = [this.hero.x, this.hero.y]
    this.timers = doc.waves.map(w => w.after * RATE)
    this.clocks = doc.rules.map(r => r.n * RATE)
    this.wanted = doc.places.filter(([i]) => doc.things[i].touch === 'collect').length
    if (doc.loop) this.lay()
    else for (const [i, x, y] of doc.places) {
      const placed = this.put(i, x, y)
      if (doc.things[i].touch === 'gate') this.gates.push(placed)
    }
    if (doc.control === 'drive') {
      const ahead = this.gates.length > 1 ? this.downhill(this.route(1), this.hero, 5) : null
      this.hero.angle = ahead ? atan2(ahead[1] - this.hero.y, ahead[0] - this.hero.x) : 0
    }
    this.fire('start')
  }

  get seconds() { return this.tick / RATE }
  get timeLeft() { return this.doc.goal.time ? Math.max(0, this.doc.goal.time - this.seconds) : 0 }
  get total() { return this.score + this.dist }
  thing(b: Body): Thing | undefined { return this.doc.things[b.kind] }

  private body(kind: number, art: string, size: number, x: number, y: number): Body {
    return { id: ++this.ids, kind, art, x, y, vx: 0, vy: 0, hw: size * .4, hh: size * .4, size, dir: 1, angle: 0, hp: 0, age: 0, hit: 0, ground: false, placed: false, near: false, dead: false, hidden: false, state: 0, wait: 0, home: [x, y] }
  }

  private shape() {
    const h = this.hero, { side, control } = this.doc
    h.hw = h.size * (control === 'slide' ? .5 : side ? .33 : .34)
    h.hh = h.size * (control === 'slide' ? .34 : side && control !== 'aim' ? .47 : .34)
  }

  put(kind: number, cx: number, cy: number, placed = true) {
    const t = this.doc.things[kind]
    const b = this.body(kind, t.art, t.size, cx + .5, cy + .5)
    const block = t.touch === 'solid' || t.touch === 'push' || t.touch === 'carry'
    b.hw = t.size * (block ? .48 : t.touch === 'hurt' ? .34 : t.touch === 'gate' ? .9 : .46)
    b.hh = t.size * (block ? .48 : t.touch === 'hurt' ? .38 : t.touch === 'gate' ? .9 : .46)
    if (this.doc.side && placed) b.y = cy + 1 - t.size / 2 + (t.size / 2 - b.hh)
    b.hp = t.hp
    b.placed = placed
    b.home = [b.x, b.y]
    b.dir = this.hero.x < b.x ? -1 : 1
    if (t.move === 'pop' && placed) { b.hidden = true; b.wait = 20 + this.rand() * 90 }
    if (t.move === 'ball') this.serve(b)
    if (t.move === 'bounce') { const a = (this.rand() * 4 | 0) * Math.PI / 2 + .8; b.vx = cos(a) * this.pace(t); b.vy = sin(a) * this.pace(t) }
    this.actors.push(b)
    return b
  }

  private pace(t: Thing) { return .7 + t.speed * .72 }
  private serve(b: Body) {
    const a = -Math.PI / 2 + (this.rand() - .5) * 1.1, v = 4 + this.doc.things[b.kind].speed * .9
    b.wait = 45
    b.vx = cos(a) * v
    b.vy = sin(a) * v
  }

  say(kind: Happening, x = this.hero.x, y = this.hero.y, n = 0, text = '') { this.moments.push({ kind, x, y, n, text }) }
  private fire(when: When, thing = -1) { this.fired.push({ when, thing }) }
  // Scoring again and again without a pause is worth more each time.
  get times() { return (this.doc.combo ? 1 + Math.min(4, Math.floor(this.chain / 4)) : 1) * (this.twice ? 2 : 1) }
  get boss(): { name: string; hp: number; max: number; x: number; y: number; size: number } | null {
    let top: Body | null = null
    for (const a of this.actors) if (!a.dead && !a.hidden && (this.thing(a)?.hp ?? 0) >= 10 && hypot(a.x - this.hero.x, a.y - this.hero.y) < 16 && (!top || this.thing(a)!.hp > this.thing(top)!.hp)) top = a
    return top && { name: this.thing(top)!.name, hp: Math.max(0, top.hp), max: this.thing(top)!.hp, x: top.x, y: top.y, size: top.size }
  }
  add(points: number, x: number, y: number, kind: Happening = 'collect') {
    if (points > 0) {
      points *= this.times
      this.chain++
      this.chained = 132
      this.fire('combo')
    }
    this.score = Math.max(0, this.score + points)
    this.say(kind, x, y, points)
  }

  // Loops
  private column(x: number) {
    const { w, loop } = this.doc
    if (loop < 2) return ((x % w) + w) % w
    const part = Math.floor(x / CHUNK), inner = ((x % CHUNK) + CHUNK) % CHUNK
    if (part <= 0) return Math.max(0, x)
    const parts = w / CHUNK
    while (this.order.length < part) this.order.push(parts > 1 ? 1 + Math.floor(this.rand() * (parts - 1)) : 0)
    return this.order[part - 1] * CHUNK + inner
  }
  private lay() {
    const { w, places, things } = this.doc
    while (this.laid * CHUNK < this.hero.x + FAR) {
      const from = this.laid * CHUNK, source = this.column(from)
      for (const [i, x, y] of places) if (x >= source && x < source + CHUNK && x < w && (this.laid || things[i].touch !== 'hurt' || x > 7)) this.put(i, from + x - source, y)
      this.laid++
    }
  }

  tile(x: number, y: number): string {
    const { w, h, loop, side } = this.doc
    if (y < 0) return side ? '.' : '#'
    if (y >= h) return side ? '.' : '#'
    if (loop) return x < 0 ? '#' : this.broken.has(x * 64 + y) ? '.' : this.cells[y * w + this.column(x)]
    return x < 0 || x >= w ? '#' : this.cells[y * w + x]
  }
  clear(x: number, y: number) {
    if (this.doc.loop) this.broken.add(x * 64 + y)
    else this.cells[y * this.doc.w + x] = '.'
    this.version++
    this.routes.clear()
  }
  solid(x: number, y: number) {
    const c = this.tile(x, y)
    return c === '#' || c === '=' || c === 'b' || c === 'l' || (this.doc.side && (c === 'i' || c === 'o'))
  }
  under(b: Body) { return this.tile(Math.floor(b.x), Math.floor(b.y + this.flip * (b.hh + .08))) }

  private bump(b: Body, x: number, y: number, vertical: boolean, way: number) {
    const c = this.tile(x, y), hero = b === this.hero
    if (c === 'l' && hero && this.keys > 0) {
      this.keys--
      this.clear(x, y)
      this.say('open', x + .5, y + .5)
    }
    if (c === 'b' && hero && ((vertical && way * this.flip < 0 && this.doc.side) || this.hero.dash > 0)) this.smash(x, y)
    if (c === 'o' && this.doc.side && vertical && way * this.flip > 0 && this.doc.control !== 'aim') {
      b.vy = -this.flip * Math.sqrt(2 * pull(this.doc.hero.gravity) * leap(this.doc.hero.jump) * 2.1)
      b.ground = false
      this.say('bounce', x + .5, y)
      return true
    }
    return false
  }
  smash(x: number, y: number) {
    if (this.tile(x, y) !== 'b') return false
    this.clear(x, y)
    if (this.bricks) this.defeated++
    this.add(5, x + .5, y + .5, 'break')
    return true
  }

  // In slingshot games crates need holding up. Knock out a pillar and whatever it carried comes down.
  private topple() {
    const { w, h } = this.doc, crate = (x: number, y: number) => x >= 0 && x < w && this.cells[y * w + x] === 'b'
    for (let y = h - 2; y >= 0; y--) for (let x = 0; x < w; x++) {
      if (!crate(x, y) || this.solid(x, y + 1)) continue
      const reach = (way: number) => { for (let k = 1; crate(x + way * k, y); k++) if (this.solid(x + way * k, y + 1)) return k; return 99 }
      const left = reach(-1), right = reach(1)
      if (Math.min(left, right) < 2 || Math.max(left, right) < 99) continue
      this.cells[y * w + x] = '.'
      this.cells[(y + 1) * w + x] = 'b'
      this.version++
      for (const a of this.actors) if ((this.thing(a)?.hp ?? 0) > 0 && !a.dead && Math.abs(a.x - x - .5) < .5 + a.hw && Math.abs(a.y - y - 1.5) < .5 + a.hh) this.damage(a, 2)
    }
  }

  move(b: Body, dx: number, dy: number) {
    const e = 1e-3, hit = { x: 0, y: 0, cx: 0, cy: 0 }
    if (dx) {
      b.x += dx
      const way = Math.sign(dx), cx = Math.floor(b.x + way * b.hw)
      for (let cy = Math.floor(b.y - b.hh + e); cy <= Math.floor(b.y + b.hh - e); cy++) {
        if (!this.solid(cx, cy)) continue
        b.x = way > 0 ? cx - b.hw - e : cx + 1 + b.hw + e
        hit.x = way; hit.cx = cx; hit.cy = cy
        this.bump(b, cx, cy, false, way)
        break
      }
      for (const s of this.solids) if (s !== b && !s.dead && this.over2(b, s, -e)) {
        if (this.thing(s)!.touch === 'push' && b === this.hero && !hit.x) {
          const from = s.x
          this.move(s, dx, 0)
          if (Math.abs(s.x - from) > Math.abs(dx) * .5) { if (this.over2(b, s, -e)) b.x = s.x - way * (s.hw + b.hw + e); continue }
        }
        b.x = s.x - way * (s.hw + b.hw + e)
        hit.x = way
      }
    }
    if (dy) {
      const before = b.y
      b.y += dy
      const way = Math.sign(dy), cy = Math.floor(b.y + way * b.hh)
      for (let cx = Math.floor(b.x - b.hw + e); cx <= Math.floor(b.x + b.hw - e); cx++) {
        const ledge = this.doc.side && way * this.flip > 0 && this.tile(cx, cy) === '-' && (this.flip > 0 ? before + b.hh <= cy + .02 : before - b.hh >= cy + .98) && !(b === this.hero && this.hero.wait > 0)
        if (!ledge && !this.solid(cx, cy)) continue
        b.y = way > 0 ? cy - b.hh - e : cy + 1 + b.hh + e
        hit.y = way; hit.cx = cx; hit.cy = cy
        if (this.bump(b, cx, cy, true, way)) return hit
        break
      }
      for (const s of this.solids) if (s !== b && !s.dead && this.over2(b, s, -e)) {
        if (!this.doc.side && this.thing(s)!.touch === 'push' && b === this.hero && !hit.y) {
          const from = s.y
          this.move(s, 0, dy)
          if (Math.abs(s.y - from) > Math.abs(dy) * .5) { if (this.over2(b, s, -e)) b.y = s.y - way * (s.hh + b.hh + e); continue }
        }
        b.y = s.y - way * (s.hh + b.hh + e)
        hit.y = way
      }
    }
    return hit
  }
  over2(a: Body, b: Body, grow = 0) { return Math.abs(a.x - b.x) < a.hw + b.hw + grow && Math.abs(a.y - b.y) < a.hh + b.hh + grow }

  finish(kind: 'win' | 'lose', reason: string) {
    if (this.over) return
    this.over = kind
    this.reason = reason
    if (kind === 'win') {
      const { time } = this.doc.goal
      this.score += (this.doc.control === 'aim' ? Math.max(0, this.lives - this.launches) * 200 : this.lives * 100) + Math.round(time ? this.timeLeft * 10 : Math.max(0, 900 - this.seconds * 10))
    }
    this.say(kind)
  }

  hurt(fatal = false) {
    const h = this.hero, { control, loop } = this.doc
    if (this.over || (h.inv > 0 && !fatal)) return
    if (h.shield > 0 && !fatal) {
      h.shield--
      h.inv = 60
      return this.say('shield')
    }
    this.fire('hurt')
    this.say('hurt')
    if (control !== 'aim') this.lives--
    if (this.lives <= 0) return this.finish('lose', 'Out of lives')
    h.inv = 100
    if (control === 'aim' || control === 'step' || (fatal && !loop)) this.goHome()
    else if (loop) this.rescue()
    else if (control === 'drive') { h.vx *= .3; h.vy *= .3 }
  }
  private goHome() {
    const h = this.hero
    ;[h.x, h.y] = this.spawnAt
    h.vx = h.vy = h.state = 0
    h.hop = h.ride = null
    this.flip = 1
  }
  private rescue() {
    const h = this.hero
    h.vy = 0
    if (this.doc.control === 'fly') return void (h.y = clamp(h.y, 1.5, this.doc.h - 2))
    for (let x = Math.floor(h.x); x < h.x + 30; x++) for (let y = 2; y < this.doc.h; y++) {
      if (this.solid(x, y) && !this.solid(x, y - 1) && !this.solid(x, y - 2) && this.tile(x, y - 1) !== '^' && this.solid(x + 1, y)) {
        h.x = x + .5
        h.y = y - h.hh - .02
        return
      }
    }
  }

  step(input: Input) {
    if (this.over) return
    this.tick++
    const { doc, hero: h } = this
    this.fired = this.tick === 1 ? this.fired : []
    this.solids = this.actors.filter(a => { const t = this.thing(a); return t && (t.touch === 'solid' || t.touch === 'push') && !a.hidden })
    for (const key of ['inv', 'fast', 'dash', 'slash', 'reload', 'wait'] as const) if (h[key] > 0) h[key]--
    if (this.frozen > 0) this.frozen--
    if (this.twice > 0) this.twice--
    if (this.chained > 0 && --this.chained === 0) this.chain = 0
    if (this.magnet > 0) {
      this.magnet--
      for (const a of this.actors) if (this.thing(a)?.touch === 'collect' && !a.hidden) { const dx = h.x - a.x, dy = h.y - a.y, d = hop(dx, dy); if (d < 5.5) { a.x += dx / d * Math.min(d, .19); a.y += dy / d * Math.min(d, .19) } }
    }
    if (this.giant > 0 && --this.giant === 0) this.swell(1 / 1.6)
    h.age++
    const pressing = input.jump || input.power || input.taps.length > 0
    if (pressing && !this.pressed) this.fire('press')
    this.pressed = pressing
    if (!h.hidden) {
      this.steer(input)
      this.act(input)
    }
    for (const [x, y] of input.taps) this.tap(x, y)
    if (doc.loop) this.lay()
    this.waves()
    this.follow()
    for (const a of this.actors) if (!a.dead) this.drive(a)
    if (this.drop) {
      this.drop = false
      this.march *= -1
      for (const a of this.actors) if (this.thing(a)?.move === 'march') a.y += .5
    }
    if (doc.side && doc.control === 'aim' && this.tick % 5 === 0) this.topple()
    this.projectiles()
    if (!h.hidden) this.meetings()
    this.actors = this.actors.filter(a => !a.dead)
    this.shots = this.shots.filter(s => !s.dead)
    this.hazards()
    this.rules()
    this.goals()
  }

  private jump(strength = 1) {
    const h = this.hero
    h.vy = -this.flip * Math.sqrt(2 * pull(this.doc.hero.gravity) * leap(this.doc.hero.jump)) * strength
    h.ground = false
    h.coyote = h.buffer = 0
    h.ride = null
    h.climbing = false
    this.say('jump', h.x, h.y + h.hh)
  }

  private steer(input: Input) {
    const h = this.hero, { hero, control, view } = this.doc
    const top = topSpeed(hero.speed) * (h.fast > 0 ? 1.55 : 1), g = pull(hero.gravity)
    const fresh = input.jump && !h.held
    h.held = input.jump

    if (control === 'run' || control === 'dash') {
      const ice = h.ground && this.under(h) === 'i'
      if (control === 'dash') {
        h.vx = top * (this.doc.loop ? 1 + Math.min(.7, this.dist / 900) : 1) * (h.dash > 0 ? 1.9 : 1)
        h.dir = 1
      } else {
        const goal = h.dash > 0 ? h.dir * top * 2.7 : input.x * top
        h.vx = toward(h.vx, goal, (h.dash > 0 ? 400 : ice ? 7 : h.ground ? 70 : 42) * DT)
        if (Math.abs(input.x) > .2) h.dir = input.x > 0 ? 1 : -1
      }
      const ladder = this.tile(Math.floor(h.x), Math.floor(h.y)) === 'h' || this.tile(Math.floor(h.x), Math.floor(h.y + h.hh * .9)) === 'h'
      if (!ladder) h.climbing = false
      else if (Math.abs(input.y) > .3) h.climbing = true
      if (fresh) h.buffer = 8
      else if (h.buffer > 0) h.buffer--
      if (h.ground || h.climbing || h.ride) { h.coyote = 7; h.air = 0 }
      else if (h.coyote > 0) h.coyote--
      if (h.buffer > 0 && hero.jumps > 0) {
        if (h.coyote > 0) this.jump()
        else if (h.air < hero.jumps - 1) { h.air++; this.jump(.92) }
      }
      if (h.climbing) h.vy = input.y * top * .62
      else {
        if (!input.jump && h.vy * this.flip < -3) h.vy *= .88
        h.vy = clamp(h.vy + this.flip * g * DT, -34, 34)
        if (h.dash > 0) h.vy = 0
      }
      if (input.y > .5 && h.ground) h.wait = 9
      if (h.ride) {
        h.x += h.ride.vx * DT
        if (h.vy * this.flip >= 0) h.y = h.ride.y - h.ride.hh - h.hh
      }
      const ghost = control === 'dash' && h.inv > 0 && this.doc.loop > 0
      const was = h.vy, falling = h.vy * this.flip > 0
      if (ghost) h.x += h.vx * DT
      const hit = this.move(h, ghost ? 0 : h.vx * DT, h.vy * DT)
      if (hit.x) {
        h.vx = 0
        if (control === 'dash') { if (this.doc.loop) this.hurt(); else this.hurt(true) }
      }
      const stood = h.ground
      h.ground = hit.y !== 0 && falling && h.vy * this.flip >= 0
      if (hit.y && h.vy * this.flip >= 0 === falling) h.vy = 0
      if (h.ground && !stood && Math.abs(was) > 7) this.say('land', h.x, h.y + h.hh)
      this.platforms(falling)
      if (ghost && this.solid(Math.floor(h.x), Math.floor(h.y))) h.y -= .3
    } else if (control === 'fly') {
      h.vx = top * (this.doc.loop ? 1 + Math.min(.5, this.dist / 900) : 1)
      if (hero.hold) h.vy += (input.jump ? -g * 1.25 : g * .85) * DT
      else {
        h.vy += g * .9 * DT
        if (fresh) { h.vy = -Math.sqrt(2 * g * .9 * leap(hero.jump) * .62); this.say('jump', h.x, h.y) }
      }
      h.vy = clamp(h.vy, -13, 15)
      h.angle = atan2(h.vy, h.vx * 1.4)
      if (h.inv > 0) { h.x += h.vx * DT; h.y += h.vy * DT }
      else {
        const hit = this.move(h, h.vx * DT, h.vy * DT)
        if (hit.x || hit.y) { h.vy = -h.vy * .4; this.hurt() }
      }
      if (h.y < .5) { h.y = .5; h.vy = Math.max(0, h.vy) }
    } else if (control === 'walk') {
      let { x, y } = input
      const size = hypot(x, y)
      if (size > 1) { x /= size; y /= size }
      if (view === 'eyes') {
        h.angle = wrapAngle(h.angle + input.turn)
        const c = cos(h.angle), s = sin(h.angle)
        ;[x, y] = [-y * c - x * s, -y * s + x * c]
      } else if (size > .15) h.angle = atan2(y, x)
      if (Math.abs(x) > .1) h.dir = x > 0 ? 1 : -1
      const grip = this.under(h) === 'i' ? 5 : 60
      const boost = h.dash > 0 ? 2.7 : this.tile(Math.floor(h.x), Math.floor(h.y)) === 'o' ? 1.9 : 1
      if (h.dash > 0 && size < .15) { x = cos(h.angle); y = sin(h.angle) }
      h.vx = toward(h.vx, x * top * boost, grip * boost * DT)
      h.vy = toward(h.vy, y * top * boost, grip * boost * DT)
      const hit = this.move(h, h.vx * DT, 0), down = this.move(h, 0, h.vy * DT)
      if (hit.x) h.vx = 0
      if (down.y) h.vy = 0
    } else if (control === 'step') this.hopper(input)
    else if (control === 'drive') this.wheels(input, top)
    else if (control === 'slide') {
      h.vx = input.point ? clamp((input.point[0] - h.x) * 15, -top * 1.9, top * 1.9) : toward(h.vx, input.x * top * 1.25, 90 * DT)
      if (Math.abs(h.vx) > .3) h.dir = h.vx > 0 ? 1 : -1
      if (this.move(h, h.vx * DT, 0).x) h.vx = 0
      h.angle = -Math.PI / 2
    } else if (control === 'aim') this.launcher(input, g)
    if (this.doc.loop) this.dist = Math.max(this.dist, Math.floor(h.x - this.doc.start[0]))
  }

  private platforms(falling: boolean) {
    const h = this.hero
    h.ride = null
    if (this.flip < 0) return
    for (const a of this.actors) {
      if (this.thing(a)?.touch !== 'carry' || a.dead || Math.abs(a.x - h.x) > a.hw + h.hw) continue
      const gap = h.y + h.hh - (a.y - a.hh)
      if (falling && gap > -.12 && gap < .45 && h.vy >= a.vy - .5) {
        h.y = a.y - a.hh - h.hh
        h.vy = 0
        h.ground = true
        h.ride = a
      }
    }
  }

  private hopper(input: Input) {
    const h = this.hero, { hero } = this.doc
    if (h.hop) {
      h.hop.t = Math.min(1, h.hop.t + 1 / (17 - hero.speed - (h.fast > 0 ? 4 : 0)))
      const { from, to, t } = h.hop
      h.x = from[0] + (to[0] - from[0]) * t
      h.y = from[1] + (to[1] - from[1]) * t
      if (t === 1) { h.hop = null; this.say('step', h.x, h.y) }
      return
    }
    h.ride = this.actors.find(a => this.thing(a)?.touch === 'carry' && !a.dead && Math.abs(a.x - h.x) < a.hw + .1 && Math.abs(a.y - h.y) < a.hh + .1) ?? null
    if (h.ride) { h.x += h.ride.vx * DT; h.y += h.ride.vy * DT }
    if (Math.max(Math.abs(input.x), Math.abs(input.y)) < .4) return
    const across = Math.abs(input.x) > Math.abs(input.y)
    const dx = across ? Math.sign(input.x) : 0, dy = across ? 0 : Math.sign(input.y)
    h.angle = atan2(dy, dx)
    if (dx) h.dir = dx > 0 ? 1 : -1
    let tx = h.x + dx, ty = h.y + dy
    const cx = Math.floor(tx), cy = Math.floor(ty)
    if (this.solid(cx, cy)) return void this.bump(h, cx, cy, !across, across ? dx : dy)
    const block = this.solids.find(s => Math.abs(s.x - tx) < .6 && Math.abs(s.y - ty) < .6)
    if (block) {
      const nx = Math.floor(block.x + dx), ny = Math.floor(block.y + dy)
      if (this.thing(block)!.touch !== 'push' || this.solid(nx, ny) || this.solids.some(s => s !== block && Math.abs(s.x - block.x - dx) < .6 && Math.abs(s.y - block.y - dy) < .6)) return
      block.x = nx + .5
      block.y = ny + .5
    }
    if (this.tile(cx, cy) !== '~') { tx = cx + .5; ty = cy + .5 }
    h.hop = { from: [h.x, h.y], to: [tx, ty], t: 0 }
    h.ride = null
    this.say('jump', h.x, h.y)
  }

  private wheels(input: Input, top: number) {
    const h = this.hero, { hero } = this.doc
    const c = this.tile(Math.floor(h.x), Math.floor(h.y))
    if (c === 'o' && h.fast < 30) { h.fast = 55; this.say('fast') }
    const slow = this.paved && c !== '-' && c !== 'o' && h.fast <= 0 ? .5 : 1
    const goal = top * 1.35 * slow * (input.y > .4 ? -.35 : 1) * (h.dash > 0 ? 1.8 : 1)
    const speed = h.state = toward(h.state, goal, (h.state > goal ? 14 : 9) * DT), v = speed
    h.angle = wrapAngle(h.angle + clamp(input.x, -1, 1) * (1.5 + hero.jump * .26) * clamp(speed / (top * .4), -1, 1) * DT + (this.doc.view === 'eyes' ? input.turn * .4 : 0))
    const grip = c === 'i' ? .02 : .035 + hero.gravity * .018
    h.vx += (cos(h.angle) * v - h.vx) * grip
    h.vy += (sin(h.angle) * v - h.vy) * grip
    h.drift = Math.abs(wrapAngle(atan2(h.vy, h.vx) - h.angle)) > .3 && Math.abs(speed) > top * .4
    h.dir = cos(h.angle) >= 0 ? 1 : -1
    const hit = this.move(h, h.vx * DT, 0), down = this.move(h, 0, h.vy * DT)
    if (hit.x) h.vx *= -.35
    if (down.y) h.vy *= -.35
    if (hit.x || down.y) h.state *= .9
    if ((hit.x || down.y) && Math.abs(speed) > top * .6) this.say('hit', h.x, h.y)
  }

  private launcher(input: Input, g: number) {
    const h = this.hero, { hero, side } = this.doc
    if (h.ready) {
      if (!input.launch) return
      const [lx, ly] = input.launch, power = Math.min(1, hypot(lx, ly))
      if (power < .08) return
      const v = 5 + hero.jump * 1.9
      h.vx = lx / hop(lx, ly) * power * v
      h.vy = ly / hop(lx, ly) * power * v
      h.ready = false
      h.wait = 0
      this.spawnAt = [h.x, h.y]
      this.launches++
      this.say('launch')
      return
    }
    if (side) h.vy = clamp(h.vy + g * DT, -30, 30)
    else {
      const c = this.tile(Math.floor(h.x), Math.floor(h.y))
      const drag = Math.max(0, 1 - (c === 'i' ? .25 : c === '-' ? 2.4 : .5 + hero.gravity * .12) * DT), slow = hop(h.vx, h.vy)
      h.vx = h.vx * drag - h.vx / slow * Math.min(slow, .8 * DT)
      h.vy = h.vy * drag - h.vy / slow * Math.min(slow, .8 * DT)
    }
    const hit = this.move(h, h.vx * DT, 0), down = this.move(h, 0, h.vy * DT)
    // Fast enough and you plough straight through crates, losing some speed to each one.
    if (hit.x) {
      if (Math.abs(h.vx) > 3 && this.smash(hit.cx, hit.cy)) h.vx *= .68
      else { h.vx *= -.66; if (Math.abs(h.vx) > 1.2) this.say('bounce') }
    }
    if (down.y) {
      const spring = this.tile(down.cx, down.cy) === 'o'
      if (Math.abs(h.vy) > 5 && this.smash(down.cx, down.cy)) h.vy *= .6
      else h.vy *= spring ? -1.25 : side ? -.5 : -.66
      if (side) h.vx *= .94
      if (Math.abs(h.vy) > 1.2) this.say('bounce')
      else if (side) h.vy = 0
    }
    h.angle += h.vx * DT * 1.6
    h.wait = hypot(h.vx, h.vy) < .35 ? h.wait + 2 : 0
    if (h.wait > 36) {
      h.ready = true
      h.vx = h.vy = 0
      this.spawnAt = [h.x, h.y]
      if (this.launches >= this.lives) this.finish('lose', 'Out of shots')
    }
  }

  nearest(from: Body, range: number, test: (t: Thing) => boolean) {
    let best: Body | null = null, reach = range
    for (const a of this.actors) {
      const t = this.thing(a)
      if (!t || a.dead || a.hidden || !test(t)) continue
      const d = hypot(a.x - from.x, a.y - from.y)
      if (d < reach) { best = a; reach = d }
    }
    return best
  }

  private swell(by: number) {
    const h = this.hero
    h.y += h.hh
    h.size *= by
    this.shape()
    h.y -= h.hh + .01
    this.say('turn')
  }

  private act(input: Input) {
    const h = this.hero, { hero, control, view } = this.doc
    if (hero.power === 'none' || control === 'aim' || h.reload > 0 || !(input.power || hero.auto)) return
    let angle = control === 'run' ? h.dir > 0 ? 0 : Math.PI : control === 'dash' || control === 'fly' ? 0 : h.angle
    if (view !== 'eyes' && control !== 'drive' && control !== 'slide' && control !== 'fly') {
      const target = this.nearest(h, hero.power === 'slash' ? 2.6 : 9, t => t.hp > 0)
      const at = target && atan2(target.y - h.y, target.x - h.x)
      if (at !== null && at !== undefined && (hero.auto || control === 'walk' || control === 'step')) angle = at
      // In side views a throw leans towards whatever is roughly ahead, so flying enemies are not out of reach.
      else if (at !== null && at !== undefined && control === 'run' && ['shoot', 'spread', 'boomerang'].includes(hero.power) && Math.abs(wrapAngle(at - angle)) < 1.15) angle = at
      else if (hero.auto && hero.power !== 'dash') return
    }
    h.reload = Math.round(RATE / (1.2 + hero.rate * .85))
    if (hero.power === 'shoot' || hero.power === 'spread') {
      for (const turn of hero.power === 'spread' ? [-.24, 0, .24] : [0]) {
        const s = this.body(SHOT, hero.shot, .55, h.x + cos(angle) * h.size * .5, h.y + sin(angle) * h.size * .5)
        s.vx = cos(angle + turn) * 17 + (control === 'dash' || control === 'fly' ? h.vx : 0)
        s.vy = sin(angle + turn) * 17
        s.angle = angle + turn
        this.shots.push(s)
      }
      this.say('shoot', h.x, h.y)
    } else if (hero.power === 'slash') {
      h.slash = 14
      this.say('slash', h.x, h.y, angle)
      for (const a of this.actors) if ((this.thing(a)?.hp ?? 0) > 0 && !a.hidden) {
        const dx = a.x - h.x, dy = a.y - h.y
        if (hypot(dx, dy) < 1.7 + a.hw && Math.abs(wrapAngle(atan2(dy, dx) - angle)) < 1.5) this.damage(a, 1)
      }
      for (let r = .6; r < 1.7; r += .5) this.smash(Math.floor(h.x + cos(angle) * r), Math.floor(h.y + sin(angle) * r))
    } else if (hero.power === 'boomerang') {
      const s = this.body(SHOT, hero.shot, .7, h.x + cos(angle) * h.size * .5, h.y + sin(angle) * h.size * .5)
      s.vx = cos(angle) * 13 + (control === 'dash' || control === 'fly' ? h.vx : 0)
      s.vy = sin(angle) * 13
      s.state = 1
      this.shots.push(s)
      h.reload = Math.max(h.reload, 26)
      this.say('shoot', h.x, h.y)
    } else if (hero.power === 'blink') {
      // Goes as far as there is room, never into a wall.
      const flat = control === 'run', dx = cos(angle), dy = flat ? 0 : sin(angle)
      let far = 0
      for (let d = .4; d <= 3.6; d += .2) if (!this.solid(Math.floor(h.x + dx * d), Math.floor(h.y + dy * d)) && !this.solid(Math.floor(h.x + dx * (d + h.hw)), Math.floor(h.y + (flat ? h.hh * .7 : dy * (d + h.hh))))) far = d; else break
      this.say('portal', h.x, h.y)
      h.x += dx * far
      h.y += dy * far
      h.inv = Math.max(h.inv, 20)
      h.reload = Math.max(h.reload, 34)
      this.say('portal', h.x, h.y)
    } else if (hero.power === 'dash') {
      h.dash = 12
      h.inv = Math.max(h.inv, 18)
      h.reload = Math.max(h.reload, 26)
      this.say('dash', h.x, h.y, angle)
    } else {
      const b = this.body(BOMB, 'bomb', .9, h.x, h.y)
      b.wait = 84
      this.shots.push(b)
      h.reload = Math.max(h.reload, 30)
      this.say('pop', h.x, h.y)
    }
  }

  damage(a: Body, n: number) {
    const t = this.thing(a)
    if (!t || a.dead) return
    const half = t.hp / 2
    if (a.hp > half && a.hp - n <= half && t.hp > 3) this.fire('half', a.kind)
    a.hp -= n
    a.hit = 9
    if (a.hp > 0) return this.say('hit', a.x, a.y)
    this.defeated++
    this.fire('zap', a.kind)
    this.add(t.points, a.x, a.y, 'zap')
    this.retire(a)
  }
  private retire(a: Body) {
    const t = this.thing(a)!
    if (t.move === 'pop' && a.placed) {
      a.hidden = true
      a.wait = 40 + this.rand() * 110
      a.hp = t.hp
      a.near = false
    } else a.dead = true
  }

  blast(x: number, y: number, r: number) {
    this.say('boom', x, y, r)
    for (let cy = Math.floor(y - r); cy <= y + r; cy++) for (let cx = Math.floor(x - r); cx <= x + r; cx++) if (hypot(cx + .5 - x, cy + .5 - y) < r) this.smash(cx, cy)
    for (const a of this.actors) if ((this.thing(a)?.hp ?? 0) > 0 && !a.hidden && hypot(a.x - x, a.y - y) < r + a.hw) this.damage(a, 3)
    if (hypot(this.hero.x - x, this.hero.y - y) < r * .7) this.hurt()
  }

  private tap(x: number, y: number) {
    let best: Body | null = null, reach = 9
    for (const a of this.actors) {
      const d = hypot(a.x - x, a.y - y)
      if (!a.dead && !a.hidden && d < a.size * .55 + .35 && d < reach) { best = a; reach = d }
    }
    if (!best) return this.say('miss', x, y)
    const t = this.thing(best)!
    this.fire('touch', best.kind)
    if (t.touch === 'hurt') { this.hero.inv = 0; this.hero.x = x; this.hero.y = y; this.hurt(); this.retire(best) }
    else if (t.hp > 0) this.damage(best, 1)
    else this.effect(best, t)
  }

  private waves() {
    const { waves, things, w, h: height, loop, control, side } = this.doc, h = this.hero
    waves.forEach((wave, i) => {
      if (--this.timers[i] > 0) return
      const since = this.seconds - wave.after
      this.timers[i] = wave.every * RATE * (wave.ramp ? Math.max(.34, 1 - since / 100) : 1) * (.82 + this.rand() * .36)
      if (this.actors.length > 130 || this.frozen > 0) return
      const t = things[wave.thing], wide = loop > 0 || control === 'run'
      let x: number, y: number
      const spotX = () => wide ? h.x - 3 + this.rand() * 15 : t.size / 2 + this.rand() * (w - t.size)
      const surface = (cx: number) => {
        if (t.float || !side || t.move === 'fall') return 1 + this.rand() * (height - 3)
        for (let cy = height - 1; cy > 1; cy--) if (this.solid(cx, cy) && !this.solid(cx, cy - 1)) return cy - t.size / 2
        return height * .4
      }
      let from = wave.from
      if (from === 'edges') {
        if (control === 'walk' || control === 'drive') {
          for (let n = 0; n < 14; n++) {
            const a = this.rand() * Math.PI * 2, r = 8 + this.rand() * 4
            x = clamp(h.x + cos(a) * r, 1, w - 1); y = clamp(h.y + sin(a) * r, 1, height - 1)
            if (!this.solid(Math.floor(x), Math.floor(y)) && hypot(x - h.x, y - h.y) > 4) return void this.arrive(wave.thing, x, y)
          }
          return
        }
        from = (['top', 'left', 'right', 'bottom'] as const)[Math.floor(this.rand() * 4)]
      }
      if (from === 'anywhere') {
        for (let n = 0; n < 20; n++) {
          x = Math.floor(this.rand() * w) + .5; y = Math.floor(this.rand() * height) + .5
          if (!this.solid(Math.floor(x), Math.floor(y)) && (h.hidden || hypot(x - h.x, y - h.y) > 3)) return void this.arrive(wave.thing, x, y)
        }
        return
      }
      if (from === 'top') { x = spotX(); y = -t.size * .6 }
      else if (from === 'bottom') { x = spotX(); y = height + t.size * .6 }
      else { x = from === 'right' ? wide ? h.x + 16 : w + t.size * .6 : wide ? h.x - 14 : -t.size * .6; y = surface(Math.floor(x)) }
      this.arrive(wave.thing, x, y)
    })
  }
  arrive(kind: number, x: number, y: number) {
    const b = this.put(kind, 0, 0, false), t = this.doc.things[kind]
    b.x = x
    b.y = y
    b.home = [x, y]
    b.dir = this.hero.x < x ? -1 : 1
    if (t.move === 'pop') b.wait = 170 - t.speed * 13
    return b
  }

  // Path finding for chasers and rival racers.
  field(tx: number, ty: number, avoid: Body[] = [], crates = 0) {
    const { w, h } = this.doc, far = new Float32Array(w * h).fill(1e6)
    const buckets: number[][] = [[ty * w + tx]]
    far[ty * w + tx] = 0
    for (let d = 0; d < buckets.length; d++) for (const at of buckets[d] ?? []) {
      if (far[at] < d) continue
      const x = at % w, y = (at / w) | 0
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const c = this.tile(nx, ny)
        if (this.solid(nx, ny) && !(crates && c === 'b')) continue
        const cost = d + (c === 'b' ? crates : c === '~' || c === '^' ? 9 : this.paved && c !== '-' && c !== 'o' ? 4 : 1)
          + (avoid.some(a => Math.abs(a.x - nx - .5) + Math.abs(a.y - ny - .5) < 3.2) ? 14 : 0), next = ny * w + nx
        if (cost < far[next]) { far[next] = cost; (buckets[cost] ??= []).push(next) }
      }
    }
    return far
  }
  private follow() {
    if (this.doc.side || this.doc.loop || this.tick % 12 !== 1 || !this.actors.some(a => this.thing(a)?.move === 'chase')) return
    this.scent = this.field(clamp(Math.floor(this.hero.x), 0, this.doc.w - 1), clamp(Math.floor(this.hero.y), 0, this.doc.h - 1))
  }
  route(gate: number) {
    let field = this.routes.get(gate)
    if (!field) {
      const g = this.gates[gate]
      field = this.field(Math.floor(g.x), Math.floor(g.y))
      this.routes.set(gate, field)
    }
    return field
  }
  downhill(field: Float32Array, b: { x: number; y: number }, steps: number): [number, number] {
    const { w, h } = this.doc
    let x = clamp(Math.floor(b.x), 0, w - 1), y = clamp(Math.floor(b.y), 0, h - 1)
    for (let i = 0; i < steps; i++) {
      let best = field[y * w + x], bx = x, by = y
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || field[ny * w + nx] >= best) continue
        best = field[ny * w + nx]; bx = nx; by = ny
      }
      x = bx; y = by
    }
    return [x + .5, y + .5]
  }

  private leave(b: Body, t: Thing) {
    b.dead = true
    if (!t.miss) return
    this.say('miss', b.x, clamp(b.y, 0, this.doc.h))
    this.hero.inv = 0
    this.hurt()
  }

  private drive(b: Body) {
    const t = this.thing(b)!, h = this.hero, { side, w, h: height, loop } = this.doc
    b.age++
    if (b.hit > 0) b.hit--
    if (loop && b.x < h.x - 18) return void (b.dead = true)
    if (this.frozen > 0 || (this.doc.control === 'run' && Math.abs(b.x - h.x) > FAR)) { b.vx = b.vy = 0; return }
    const v = this.pace(t), perched = t.move === 'still' && t.hp > 0 && this.doc.control === 'aim'
    const falls = side && !t.float && (perched || !['fall', 'left', 'right', 'up', 'down', 'hover', 'circle', 'bounce', 'march', 'pop', 'ball', 'lift', 'still'].includes(t.move))
    let vx = 0, vy = falls ? clamp(b.vy + 34 * DT, -20, 20) : 0
    const straight = t.move === 'left' || t.move === 'right' || t.move === 'up' || t.move === 'down' || t.move === 'fall'

    if (t.move === 'pop') {
      if (--b.wait > 0) return
      if (b.placed) {
        const out = b.hidden
        b.hidden = !out
        b.near = false
        b.wait = out ? 150 - t.speed * 11 : 40 + this.rand() * 110
        b.hp = t.hp
        if (out) this.say('pop', b.x, b.y)
        else if (t.miss) { h.inv = 0; this.hurt() }
      } else this.leave(b, t)
      return
    }
    if (straight) {
      b.vx = t.move === 'left' ? -v : t.move === 'right' ? v : 0
      b.vy = t.move === 'up' ? -v : t.move === 'down' || t.move === 'fall' ? v : 0
      b.x += b.vx * DT
      b.y += b.vy * DT
      if (b.vx) b.dir = b.vx > 0 ? 1 : -1
      const m = t.size * .6 + .5, out = (!loop && (b.x < -m || b.x > w + m)) || b.y < -m - .5 || b.y > height + m
      if (out && b.placed && t.move !== 'fall') {
        if (b.vx) b.x = b.vx > 0 ? -m + .05 : w + m - .05
        if (b.vy) b.y = b.vy > 0 ? -m + .05 : height + m - .05
      } else if (out) this.leave(b, t)
      else if (t.move === 'fall' && side && t.miss && this.solid(Math.floor(b.x), Math.floor(b.y + b.hh))) this.leave(b, t)
      return this.gun(b, t)
    }
    if (t.move === 'hover' || t.move === 'circle') {
      const a = b.age * DT * (.6 + t.speed * .25), px = b.x, py = b.y
      b.x = b.home[0] + (t.move === 'circle' ? cos(a) * 2 : 0)
      b.y = b.home[1] + sin(t.move === 'circle' ? a : a * 1.7) * (t.move === 'circle' ? 2 : .9)
      b.vx = (b.x - px) / DT
      b.vy = (b.y - py) / DT
      return this.gun(b, t)
    }
    if (t.move === 'march') {
      const left = this.actors.reduce((n, a) => n + Number(this.thing(a)?.move === 'march'), 0)
      b.vx = this.march * v * (.35 + 1.1 / Math.sqrt(left))
      b.x += b.vx * DT
      if ((b.x > w - b.size * .55 && this.march > 0) || (b.x < b.size * .55 && this.march < 0)) this.drop = true
      if (b.y > h.y - .7) this.finish('lose', 'They got through')
      return this.gun(b, t)
    }
    if (t.move === 'ball') return this.ball(b)
    if (t.move === 'bounce') {
      const hit = this.move(b, b.vx * DT, 0), down = this.move(b, 0, b.vy * DT)
      if (hit.x || b.x < b.hw || (b.x > w - b.hw && !loop)) { b.vx = -b.vx; b.x = loop ? b.x : clamp(b.x, b.hw, w - b.hw) }
      if (down.y || b.y < b.hh || b.y > height - b.hh) { b.vy = -b.vy; b.y = clamp(b.y, b.hh, height - b.hh) }
      b.dir = b.vx > 0 ? 1 : -1
      return this.gun(b, t)
    }

    const dx = h.x - b.x, dy = h.y - b.y, d = hop(dx, dy)
    if (t.move === 'patrol') {
      vx = b.dir * v
      if (falls && b.ground && !this.solid(Math.floor(b.x + b.dir * (b.hw + .15)), Math.floor(b.y + b.hh + .2)) && this.tile(Math.floor(b.x + b.dir * (b.hw + .15)), Math.floor(b.y + b.hh + .2)) !== '-') { b.dir = -b.dir as 1 | -1; vx = -vx }
    } else if (t.move === 'lift') vy = b.dir * v
    else if (t.move === 'chase' || t.move === 'flee') {
      const way = t.move === 'chase' ? 1 : -1
      if (h.hidden) vx = b.dir * v
      else if (falls) { if (Math.abs(dx) > .3 || way < 0) vx = Math.sign(dx) * way * v; else vx = 0 }
      else if (way > 0 && this.scent && !side && d > 1.4) {
        const [tx, ty] = this.downhill(this.scent, b, 2), r = hop(tx - b.x, ty - b.y)
        vx = (tx - b.x) / r * v
        vy = (ty - b.y) / r * v
      } else if (way > 0 || d < 7) { vx = dx / d * v * way; vy = dy / d * v * way }
      for (const o of this.actors) if (o !== b && o.kind === b.kind && Math.abs(o.x - b.x) < b.size * .7 && Math.abs(o.y - b.y) < b.size * .7) {
        vx += Math.sign(b.x - o.x || .5 - this.rand()) * v * .35
        if (!falls) vy += Math.sign(b.y - o.y || .5 - this.rand()) * v * .35
      }
    } else if (t.move === 'wander') {
      if (--b.wait <= 0) { b.wait = 35 + this.rand() * 80; b.angle = this.rand() * Math.PI * 2; if (this.rand() < .2) b.angle = NaN }
      if (!Number.isNaN(b.angle)) { vx = cos(b.angle) * v * .8; if (!falls) vy = sin(b.angle) * v * .8; else vx = Math.sign(vx) * v * .7 }
    } else if (t.move === 'hop') {
      if (falls) {
        vx = b.ground ? 0 : b.vx
        if (b.ground && --b.wait <= 0) { b.wait = 34 + this.rand() * 46; vy = -(8 + t.speed * .55); vx = Math.sign(dx) * v }
      } else if (--b.wait <= 0) { b.wait = 46; b.angle = atan2(dy, dx) }
      if (!falls && b.wait > 22) { vx = cos(b.angle) * v * 1.9; vy = sin(b.angle) * v * 1.9 }
    } else if (t.move === 'race' && this.gates.length) {
      const goal = this.gates[b.state % this.gates.length]
      const [tx, ty] = this.downhill(this.route(b.state % this.gates.length), b, 3), r = hop(tx - b.x, ty - b.y)
      const top = topSpeed(this.doc.hero.speed) * (.72 + t.speed * .06), side2 = (b.id % 3 - 1) * .35
      vx = b.vx + ((tx - b.x) / r * top - (ty - b.y) / r * side2 * top - b.vx) * .07
      vy = b.vy + ((ty - b.y) / r * top + (tx - b.x) / r * side2 * top - b.vy) * .07
      b.angle = atan2(vy, vx)
      if (hypot(goal.x - b.x, goal.y - b.y) < 1.7) {
        if (b.state && b.state % this.gates.length === 0 && this.doc.goal.win === 'laps' && b.state / this.gates.length >= this.doc.goal.n) this.finish('lose', `${t.name} won the race`)
        b.state++
      }
    } else if (t.touch === 'push' && side) vx = 0
    if (t.move !== 'race' && t.move !== 'patrol' && Math.abs(vx) > .2) b.dir = vx > 0 ? 1 : -1
    b.vx = vx
    b.vy = vy
    if (!vx && !vy && !falls) return this.gun(b, t)
    const hit = this.move(b, vx * DT, 0), down = this.move(b, 0, vy * DT)
    if (hit.x) {
      if (t.move === 'patrol' || (t.move === 'wander' && falls)) { b.dir = -b.dir as 1 | -1; b.angle = Math.PI - b.angle }
      if (falls && b.ground && (t.move === 'chase' || t.move === 'flee')) b.vy = -11
      if (t.move === 'wander') b.wait = 0
    }
    if (falls) b.ground = down.y > 0
    if (perched && down.y > 0 && b.vy > 8) this.damage(b, Math.floor(b.vy / 8))
    if (down.y) { if (t.move === 'lift') b.dir = -b.dir as 1 | -1; if (falls && b.vy > 0) b.vy = 0; if (t.move === 'wander') b.wait = 0 }
    if (t.move === 'lift' && (b.y < b.hh || b.y > height - b.hh)) { b.dir = b.y < b.hh ? 1 : -1; b.y = clamp(b.y, b.hh, height - b.hh) }
    if (side && b.y > height + 2) b.dead = true
    this.gun(b, t)
  }

  private gun(b: Body, t: Thing) {
    if (!t.shoots || this.hero.hidden) return
    const every = [0, 190, 135, 95, 62, 36][t.shoots], dx = this.hero.x - b.x, dy = this.hero.y - b.y
    if ((b.age + b.id * 37) % every || hypot(dx, dy) > 15) return
    if (t.move === 'march' && this.rand() < .7) return
    const down = this.doc.control === 'slide' && t.move !== 'chase', a = down ? Math.PI / 2 : atan2(dy, dx)
    const s = this.body(FOESHOT, 'spark', .42, b.x, b.y)
    s.vx = cos(a) * (4.6 + t.speed * .32)
    s.vy = sin(a) * (4.6 + t.speed * .32)
    s.angle = a
    this.shots.push(s)
    this.say('foe', b.x, b.y)
  }

  private ball(b: Body) {
    const h = this.hero
    if (b.wait > 0) {
      b.wait--
      if (!h.hidden) { b.x = h.x; b.y = h.y - h.hh - b.hh - .05 }
      return
    }
    const flipX = this.move(b, b.vx * DT, 0), flipY = this.move(b, 0, b.vy * DT)
    const { w, h: height } = this.doc
    if (flipX.x) { b.vx = -b.vx; if (!this.smash(flipX.cx, flipX.cy)) this.say('bounce', b.x, b.y) }
    if (flipY.y) { b.vy = -b.vy; if (!this.smash(flipY.cx, flipY.cy)) this.say('bounce', b.x, b.y) }
    if (b.x < b.hw || b.x > w - b.hw) { b.x = clamp(b.x, b.hw, w - b.hw); b.vx = -b.vx; this.say('bounce', b.x, b.y) }
    if (b.y < b.hh) { b.y = b.hh; b.vy = Math.abs(b.vy); this.say('bounce', b.x, b.y) }
    for (const a of this.actors) {
      const t = this.thing(a)!
      if (a === b || a.dead || a.hidden || t.move === 'ball' || (t.hp <= 0 && t.touch !== 'solid') || !this.over2(a, b)) continue
      if (Math.abs(a.x - b.x) / (a.hw + b.hw) > Math.abs(a.y - b.y) / (a.hh + b.hh)) b.vx = Math.abs(b.vx) * Math.sign(b.x - a.x || 1)
      else b.vy = Math.abs(b.vy) * Math.sign(b.y - a.y || 1)
      if (t.hp > 0) this.damage(a, 1)
      break
    }
    if (!h.hidden && b.vy > 0 && this.over2(b, h)) {
      const v = hypot(b.vx, b.vy) * 1.012, a = -Math.PI / 2 + clamp((b.x - h.x) / (h.hw + b.hw), -1, 1) * 1.05
      b.vx = cos(a) * Math.min(v, 17)
      b.vy = sin(a) * Math.min(v, 17)
      b.y = h.y - h.hh - b.hh
      this.say('bounce', b.x, b.y, 1)
    }
    if (b.y > height + 1) {
      const spare = this.actors.some(a => a !== b && !a.dead && this.thing(a)?.move === 'ball')
      if (spare) { b.dead = true; return }
      h.inv = 0
      this.serve(b)
      this.hurt()
    }
  }

  private projectiles() {
    const h = this.hero
    for (const s of this.shots) {
      s.age++
      if (s.kind === BOMB) {
        if (s.age >= s.wait) { s.dead = true; this.blast(s.x, s.y, 2.5) }
        continue
      }
      s.x += s.vx * DT
      s.y += s.vy * DT
      const cx = Math.floor(s.x), cy = Math.floor(s.y)
      if (s.state === 1) {
        const dx = h.x - s.x, dy = h.y - s.y, d = hop(dx, dy), back = s.age > 24
        s.angle += .5
        if (back) { s.vx += (dx / d * 15 - s.vx) * .14; s.vy += (dy / d * 15 - s.vy) * .14 }
        if ((back && d < .8) || s.age > 190) s.dead = true
        if (!back && this.solid(cx, cy)) { s.age = 25; this.smash(cx, cy) }
        for (const a of this.actors) if ((this.thing(a)?.hp ?? 0) > 0 && !a.dead && !a.hidden && !a.hit && Math.abs(s.x - a.x) < a.size * .48 + .3 && Math.abs(s.y - a.y) < a.size * .48 + .3) this.damage(a, 1)
        continue
      }
      if (s.age > 95 || (this.solid(cx, cy) && !(this.doc.side && cy < 0))) {
        s.dead = true
        if (s.kind === SHOT) this.smash(cx, cy)
        continue
      }
      if (s.kind === FOESHOT) {
        if (!h.hidden && Math.abs(s.x - h.x) < h.hw + .12 && Math.abs(s.y - h.y) < h.hh + .12) { s.dead = true; this.hurt() }
        continue
      }
      for (const a of this.actors) if ((this.thing(a)?.hp ?? 0) > 0 && !a.dead && !a.hidden && Math.abs(s.x - a.x) < a.size * .48 + .15 && Math.abs(s.y - a.y) < a.size * .48 + .15) {
        s.dead = true
        this.damage(a, 1)
        break
      }
    }
  }

  private meetings() {
    const h = this.hero
    for (const a of this.actors) {
      if (a.dead || a.hidden || this.over) continue
      const t = this.thing(a)!
      const close = t.touch === 'solid' || t.touch === 'push' || t.touch === 'carry' ? this.over2(a, h, .06) : this.over2(a, h)
      if (!close) { a.near = false; continue }
      if (t.stomp && this.doc.side && t.hp > 0 && h.vy * this.flip > 1 && (h.y - a.y) * this.flip < -a.hh * .3) {
        this.damage(a, Math.max(1, Math.ceil(t.hp / 2)))
        this.jump(.72)
        this.say('stomp', a.x, a.y)
        h.air = 0
        continue
      }
      const fresh = !a.near
      a.near = true
      if (fresh) this.fire('touch', a.kind)
      if (this.doc.control === 'aim' && t.hp > 0) { if (fresh && !h.ready) { this.damage(a, 1 + Math.floor(hypot(h.vx, h.vy) / 5)); if (!a.dead) { h.vx *= -.4; h.vy *= -.4 } } }
      else if (t.touch === 'hurt') { if (this.giant) { if (t.hp > 0) this.damage(a, 99); else { this.say('zap', a.x, a.y); this.retire(a) } } else if (h.dash > 0 && t.hp > 0) this.damage(a, 2); else this.hurt() }
      else if (fresh || t.touch === 'win') this.effect(a, t)
    }
  }

  private effect(a: Body, t: Thing) {
    const h = this.hero
    switch (t.touch) {
      case 'collect':
        this.collected++
        this.add(t.points, a.x, a.y)
        this.retire(a)
        break
      case 'key': this.keys++; this.add(t.points, a.x, a.y, 'key'); this.retire(a); break
      case 'heal': this.lives = Math.min(9, this.lives + 1); this.say('heal', a.x, a.y); this.retire(a); break
      case 'shield': h.shield++; this.say('shield', a.x, a.y, 1); this.retire(a); break
      case 'fast': h.fast = 300; this.say('fast', a.x, a.y); this.retire(a); break
      case 'magnet': this.magnet = 540; this.add(t.points, a.x, a.y, 'fast'); this.retire(a); break
      case 'double': this.add(t.points, a.x, a.y, 'fast'); this.twice = 540; this.retire(a); break
      case 'big': if (!this.giant) this.swell(1.6); this.giant = 420; h.inv = Math.max(h.inv, 30); this.add(t.points, a.x, a.y, 'fast'); this.retire(a); break
      case 'win': {
        const { win, n } = this.doc.goal
        const missing = win === 'collect' ? (n || this.wanted) - this.collected : win === 'defeat' ? n ? n - this.defeated : this.enemies() : win === 'score' ? n - this.total : 0
        if (missing <= 0) { this.add(t.points, a.x, a.y); this.finish('win', 'You made it') }
        else if (a.age % 90 === 0 || !a.wait) { a.wait = 1; this.say('say', a.x, a.y - .8, 0, win === 'defeat' ? `Defeat ${missing} more first` : win === 'collect' ? `${missing} left to collect` : `${missing} more points to go`) }
        break
      }
      case 'bounce':
        if (this.doc.side && this.doc.control !== 'aim') this.jump(1.4)
        else { const v = topSpeed(8), d = hop(h.x - a.x, h.y - a.y); h.vx = (h.x - a.x) / d * v; h.vy = (h.y - a.y) / d * v }
        this.say('bounce', a.x, a.y)
        break
      case 'gate': this.pass(a); break
      case 'talk': if (t.say) this.say('say', a.x, a.y - a.size * .6, 0, t.say); break
      case 'portal': {
        const others = this.actors.filter(o => o.kind === a.kind && !o.dead)
        const next = others[(others.indexOf(a) + 1) % others.length]
        if (next !== a) { h.x = next.x; h.y = next.y; next.near = true; h.hop = null; this.say('portal', a.x, a.y); this.say('portal', next.x, next.y) }
        break
      }
    }
  }

  private pass(a: Body) {
    const at = this.gates.indexOf(a)
    if (this.doc.goal.win !== 'laps') {
      if (this.spawnAt[0] !== a.home[0] || this.spawnAt[1] !== a.home[1]) { this.spawnAt = [a.home[0], a.y + a.hh - this.hero.hh]; this.say('gate', a.x, a.y) }
      return
    }
    if (at !== this.gate % this.gates.length) return
    if (at === 0 && this.gate > 0) { this.laps++; this.add(100, a.x, a.y, 'lap') }
    else this.say('gate', a.x, a.y)
    this.gate++
  }

  enemies() {
    const bricks = this.bricks ? this.cells.reduce((n, c) => n + Number(c === 'b'), 0) : 0
    return bricks + this.actors.reduce((n, a) => n + Number((this.thing(a)?.hp ?? 0) > 0 && this.thing(a)!.touch !== 'collect'), 0)
  }

  private hazards() {
    const h = this.hero, { side, control, h: height, loop } = this.doc
    if (h.hidden || this.over) return
    const e = .1
    let burn = false, drown = false
    if (!h.hop) for (const [x, y] of side ? [[h.x - h.hw + e, h.y + h.hh - e], [h.x + h.hw - e, h.y + h.hh - e], [h.x, h.y - h.hh + e]] : [[h.x, h.y]]) {
      const c = this.tile(Math.floor(x), Math.floor(y))
      if (c === '^' && (!side || (this.flip > 0 ? y - Math.floor(y) > .4 : y - Math.floor(y) < .6))) burn = true
      if (c === '~' && (!side || y - Math.floor(y) > .3)) drown = true
    }
    if (control === 'fly' && h.inv > 0) burn = drown = false
    if (!side && this.actors.some(a => this.thing(a)?.touch === 'carry' && Math.abs(a.x - h.x) < a.hw && Math.abs(a.y - h.y) < a.hh)) drown = false
    if (drown) this.hurt(control !== 'dash' || !loop || h.inv <= 0)
    else if (burn) { this.hurt(control === 'step' || control === 'aim' || (control === 'dash' && !loop)); if (side && control === 'run' && h.vy * this.flip >= 0) h.vy = -this.flip * 9 }
    if (side && (h.y > height + 1.2 || h.y < -height)) this.hurt(true)
    if (control === 'step' && (h.x < 0 || h.x > this.doc.w)) this.hurt(true)
  }

  private rules() {
    this.doc.rules.forEach((rule, i) => {
      let go = false
      if (rule.when === 'every') { if (--this.clocks[i] <= 0) { this.clocks[i] = Math.max(.2, rule.n) * RATE; go = this.tick > 1 } }
      else if (rule.when === 'time') go = !this.spent.has(i) && this.seconds >= rule.n
      else if (rule.when === 'score') go = !this.spent.has(i) && this.total >= rule.n
      else if (rule.when === 'gone') go = !this.spent.has(i) && this.tick > 2 && !this.actors.some(a => a.kind === rule.thing && !a.dead)
      else if (rule.when === 'combo') go = this.chain > 0 && this.chain % Math.max(2, Math.round(rule.n)) === 0 && this.fired.some(f => f.when === 'combo')
      else go = this.fired.some(f => f.when === rule.when && (!['touch', 'zap', 'half'].includes(rule.when) || f.thing === rule.thing))
      if (!go) return
      this.spent.add(i)
      for (const then of rule.then) this.perform(then)
    })
  }

  private perform({ do: act, thing, n, text }: Then) {
    const h = this.hero
    switch (act) {
      case 'score': this.add(n, h.x, h.y - 1); break
      case 'life': this.lives = clamp(this.lives + n, 0, 9); this.say(n > 0 ? 'heal' : 'hurt'); if (!this.lives) this.finish('lose', 'Out of lives'); break
      case 'say': if (text) this.say('say', h.x, h.y - 1.2, 1, text); break
      case 'spawn':
        for (let i = 0; i < clamp(n, 1, 8); i++) {
          if (!this.doc.things[thing] || this.actors.length > 130) return
          for (let tries = 0; tries < 20; tries++) {
            const x = this.doc.side || this.doc.loop ? h.x + (this.rand() - .3) * 12 : this.rand() * this.doc.w, y = this.doc.side ? h.y - 2 - this.rand() * 3 : this.rand() * this.doc.h
            if (!this.solid(Math.floor(x), Math.floor(y)) && hypot(x - h.x, y - h.y) > 2.2) { this.arrive(thing, x, y); this.say('pop', x, y); break }
          }
        }
        break
      case 'clear': for (const a of this.actors) if (a.kind === thing) { a.dead = true; this.say('pop', a.x, a.y) } break
      case 'turn': {
        const to = this.doc.things[Math.round(n)]
        if (!to) return
        for (const a of this.actors.filter(a => a.kind === thing && !a.dead)) {
          a.dead = true
          const b = this.arrive(Math.round(n), a.x, a.y)
          b.placed = a.placed
          this.say('turn', a.x, a.y)
        }
        break
      }
      case 'open':
        this.version++
        this.routes.clear()
        for (let i = 0; i < this.cells.length; i++) if (this.cells[i] === 'l') { this.cells[i] = '.'; this.say('open', i % this.doc.w + .5, (i / this.doc.w | 0) + .5) }
        break
      case 'flip': this.flip *= -1; h.ground = false; this.say('flip'); break
      case 'fast': h.fast = clamp(n, 0, 60) * RATE; this.say('fast'); break
      case 'freeze': this.frozen = clamp(n, 0, 60) * RATE; this.say('shield', h.x, h.y, 1); break
      case 'shield': h.shield = clamp(h.shield + Math.max(1, n), 0, 9); this.say('shield', h.x, h.y, 1); break
      case 'grow': case 'shrink': {
        const size = clamp(h.size * (act === 'grow' ? 1.35 : .74), .5, 3)
        h.y += h.hh
        h.size = size
        this.shape()
        h.y -= h.hh + .01
        this.say('turn')
        break
      }
      case 'dark': this.dark = !this.dark; this.say('turn'); break
      case 'shake': this.say('shake', h.x, h.y, 1); break
      case 'home': this.goHome(); this.say('portal'); break
      case 'win': this.finish('win', 'You did it'); break
      case 'lose': this.finish('lose', 'Better luck next time'); break
      case 'gift': this.gifts = clamp(this.gifts + n, 0, 100); this.say('key', h.x, h.y); this.say('gift', h.x, h.y - 1, n); break
      case 'double': this.twice = clamp(n, 0, 60) * RATE; this.say('fast'); break
      case 'magnet': this.magnet = clamp(n, 0, 60) * RATE; this.say('fast'); break
    }
  }

  private goals() {
    if (this.over) return
    const { win, n, time } = this.doc.goal, exit = this.doc.places.some(([i]) => this.doc.things[i].touch === 'win')
    if (win === 'collect' && !exit && (n || this.wanted) > 0 && this.collected >= (n || this.wanted)) this.finish('win', 'You got them all')
    if (win === 'defeat' && !exit && this.tick > 5 && (n ? this.defeated >= n : !this.enemies() && !this.doc.waves.some(w => this.doc.things[w.thing].hp > 0))) this.finish('win', 'All clear')
    if (win === 'score' && !exit && n > 0 && this.total >= n) this.finish('win', 'Target reached')
    if (win === 'survive' && n > 0 && this.seconds >= n) this.finish('win', 'You survived')
    if (win === 'laps' && n > 0 && this.laps >= n) this.finish('win', 'You won the race')
    if (time && this.seconds >= time) this.finish(win === 'endless' ? 'win' : 'lose', 'Time is up')
  }

  progress(): { have: number; need: number; label: string } | null {
    const { win, n } = this.doc.goal
    switch (win) {
      case 'collect': return { have: this.collected, need: n || this.wanted, label: 'Collected' }
      case 'defeat': return n ? { have: this.defeated, need: n, label: 'Defeated' } : { have: this.defeated, need: this.defeated + this.enemies(), label: 'Defeated' }
      case 'score': return { have: Math.min(n, this.total), need: n, label: 'Score' }
      case 'survive': return { have: Math.floor(this.seconds), need: n, label: 'Survive' }
      case 'laps': return { have: Math.min(this.laps + Number(this.gate > 0), n), need: n, label: 'Lap' }
      default: return null
    }
  }
}
