import { BOMB, FOESHOT, type Body, type Moment, type World } from '../../../shared/maker/engine.ts'
import type { Creation } from '../../../shared/maker/doc.ts'
import { css, darken, lighten, luma, rgb, sprite, type Sprite } from './art.ts'
import { backdrop, floorArt, isDark, skin, skyOf, tileArt } from './paint.ts'

export interface View {
  resize: () => void
  frame: (world: World, dt: number) => void
  burst: (moment: Moment, world: World) => void
  toWorld: (px: number, py: number) => [number, number]
  aimLine: (world: World, launch: [number, number]) => void
  dispose: () => void
}
export interface ViewOptions { edit?: boolean; motion?: boolean; insets?: { top: number; bottom: number }; still?: boolean }

interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; colour: string; shape: 'dot' | 'chip' | 'ring' | 'star'; pull: number }
interface Pop { x: number; y: number; text: string; life: number; max: number; bubble: boolean; colour: string }

const TAU = Math.PI * 2
const vehicles = new Set(['racer', 'car', 'taxi', 'police', 'bus', 'fireengine', 'truck', 'tractor', 'motorbike', 'train', 'scooter'])
const pointing = new Set(['rocket', 'plane'])
const confetti = ['#ffca29', '#ff5f8f', '#51dffb', '#7dff9a', '#b98bff']
const hash = (x: number, y: number) => ((x * 374761393 + y * 668265263) ^ (x << 7)) >>> 0

export class Popups {
  list: Pop[] = []
  add(x: number, y: number, text: string, bubble = false, colour = '#ffe27a') {
    if (bubble) this.list = this.list.filter(p => !p.bubble)
    this.list.push({ x, y, text, life: bubble ? 2.6 : .9, max: bubble ? 2.6 : .9, bubble, colour })
    if (this.list.length > 24) this.list.shift()
  }
  draw(c: CanvasRenderingContext2D, dt: number, place: (x: number, y: number) => [number, number] | null, size: number, width: number) {
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (const p of this.list) {
      p.life -= dt
      const at = p.life > 0 && place(p.x, p.y)
      if (!at) continue
      const t = 1 - p.life / p.max, big = Math.max(13, Math.min(30, size * (p.bubble ? .34 : .42))) * (t < .12 ? .6 + t * 4 : 1)
      c.globalAlpha = Math.min(1, p.life * 4)
      c.font = `${p.bubble ? 600 : 800} ${big}px Space, sans-serif`
      if (p.bubble) {
        const max = Math.min(300, width - 40), words = p.text.split(' '), lines = ['']
        for (const word of words) { const next = `${lines.at(-1)} ${word}`.trim(); if (c.measureText(next).width > max && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next }
        const w = Math.max(...lines.map(line => c.measureText(line).width)) + 26, h = lines.length * big * 1.3 + 16
        const x = Math.max(w / 2 + 8, Math.min(width - w / 2 - 8, at[0])), y = Math.max(h + 70, at[1] - 12)
        c.fillStyle = '#ffffff'
        c.beginPath(); c.roundRect(x - w / 2, y - h, w, h, 13); c.fill()
        c.beginPath(); c.moveTo(x - 8, y - 1); c.lineTo(x, y + 9); c.lineTo(x + 8, y - 1); c.fill()
        c.fillStyle = '#141727'
        lines.forEach((line, i) => c.fillText(line, x, y - h + 8 + big * .65 + i * big * 1.3))
      } else {
        c.lineWidth = big * .24
        c.lineJoin = 'round'
        c.strokeStyle = '#0a0c1ad9'
        c.strokeText(p.text, at[0], at[1] - t * 34)
        c.fillStyle = p.colour
        c.fillText(p.text, at[0], at[1] - t * 34)
      }
    }
    c.globalAlpha = 1
    this.list = this.list.filter(p => p.life > 0)
  }
}

export function announce(popups: Popups, m: Moment) {
  if (m.kind === 'say') popups.add(m.x, m.y, m.text, true)
  else if (m.n && ['collect', 'zap', 'break', 'key', 'lap'].includes(m.kind)) popups.add(m.x, m.y - .3, `${m.n > 0 ? '+' : ''}${m.n}`, false, m.n > 0 ? '#ffe27a' : '#ff8f9d')
  else if (m.kind === 'miss' && m.n === 0) popups.add(m.x, m.y, 'Miss', false, '#ff9fb0')
}

// Which part of a level is in the picture, and how big a tile is. Every way of drawing a flat game frames it with this.
export class Framing {
  readonly options: ViewOptions
  scale = 40
  x = 0
  y = 0
  zoom = 1
  w = 1
  h = 1
  // Once it has found the hero the camera glides. Until then it jumps straight there.
  settled = false
  constructor(options: ViewOptions = {}) { this.options = options }

  place(px: number, py: number): [number, number] { return [(px - this.x) * this.scale + this.w / 2, (py - this.y) * this.scale + this.h / 2] }
  toWorld(px: number, py: number): [number, number] { return [(px - this.w / 2) / this.scale + this.x, (py - this.h / 2) / this.scale + this.y] }

  fit(doc: Creation) {
    const { top = 0, bottom = 0 } = this.options.insets ?? {}
    const usable = Math.max(120, this.h - top - bottom)
    const whole = Math.min((this.w - (this.w < 600 ? 4 : 30)) / doc.w, usable / doc.h)
    const fixed = doc.control === 'slide' || doc.control === 'tap' || (doc.control === 'aim' && whole >= 21) || (this.options.edit && this.zoom <= 1)
    if (fixed) return { fixed: true, scale: whole, shift: (top - bottom) / 2 }
    const tall = this.h > this.w
    // Aiming needs the target on screen, so a launch game never zooms in past that.
    if (doc.control === 'aim' && !this.options.still) return { fixed: false, scale: 21, shift: 0 }
    return { fixed: false, scale: Math.max(22, Math.min(110, tall ? Math.min(this.w / 10.2, this.h / 12) : Math.min(this.w / 15, this.h / 11.5)) * (this.options.still ? 1.4 : 1)), shift: 0 }
  }

  follow(world: World, dt: number) {
    const { doc, hero } = world, { fixed, scale, shift } = this.fit(doc), { bottom = 0 } = this.options.insets ?? {}
    if (this.options.edit) return
    if (fixed) { this.scale = scale; this.x = doc.w / 2; this.y = doc.h / 2 - shift / scale; return }
    // Keep a boss and the hero in the same picture.
    const boss = doc.loop || this.options.still ? null : world.boss, near = boss ? Math.max(17, Math.min(scale, this.w / (Math.abs(boss.x - hero.x) + boss.size + 5), this.h / (Math.abs(boss.y - hero.y) + boss.size + 5))) : scale
    this.scale = this.settled ? this.scale + (near - this.scale) * (1 - Math.exp(-dt * 3.4)) : near
    const vw = this.w / this.scale, vh = this.h / this.scale, clampTo = (at: number, view: number, size: number, slack = 0) => size + slack <= view ? size / 2 + slack / 2 : Math.max(view / 2, Math.min(size + slack - view / 2, at))
    const next = doc.control === 'aim' && hero.ready ? world.nearest(hero, 1e4, t => t.hp > 0 || t.touch === 'win') : null
    const lead = next ? Math.max(-vw * .34, Math.min(vw * .34, (next.x - hero.x) * .5)) : doc.loop || doc.control === 'dash' ? vw * .24 : doc.control === 'run' ? hero.dir * 1.6 : hero.vx * .22
    const tx = doc.loop ? hero.x + lead : clampTo(boss ? (hero.x + boss.x) / 2 : hero.x + lead, vw, doc.w)
    const ty = clampTo(boss ? (hero.y + boss.y) / 2 : hero.y + (doc.side ? -.6 : hero.vy * .22), vh, doc.h, doc.side ? bottom / this.scale * .8 : 0)
    const k = this.settled ? 1 - Math.exp(-dt * (doc.loop ? 30 : 7)) : 1
    this.settled = true
    this.x += (tx - this.x) * k
    this.y += (ty - this.y) * k
  }
}

export class FlatView extends Framing implements View {
  readonly canvas: HTMLCanvasElement
  private c: CanvasRenderingContext2D
  private ratio = 1
  private time = 0
  private shake = 0
  private squash = 1
  private bits: Bit[] = []
  private drops: { x: number; y: number; s: number; p: number }[] = []
  private readonly popups = new Popups()
  private readonly seen = new Map<number, number>()
  private trail: { x: number; y: number; t: number }[] = []

  constructor(canvas: HTMLCanvasElement, options: ViewOptions = {}) {
    super(options)
    this.canvas = canvas
    this.c = canvas.getContext('2d')!
    this.resize()
  }

  resize() {
    const { clientWidth, clientHeight } = this.canvas
    this.w = Math.max(1, clientWidth)
    this.h = Math.max(1, clientHeight)
    this.ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2_600_000 / (this.w * this.h)))
    this.canvas.width = Math.round(this.w * this.ratio)
    this.canvas.height = Math.round(this.h * this.ratio)
  }
  dispose() { this.bits = [] }

  burst(m: Moment, world: World) {
    const { x, y } = m, spray = (n: number, colours: string[], speed: number, shape: Bit['shape'], size = .14, pull = 9, life = .6) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, v = speed * (.35 + Math.random() * .8)
        this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (pull ? 2 : 0), life, max: life * (.7 + Math.random() * .5), size: size * (.6 + Math.random() * .8), colour: colours[i % colours.length], shape, pull })
      }
    }
    const ring = (colour: string, size = 1.4, life = .4) => this.bits.push({ x, y, vx: 0, vy: 0, life, max: life, size, colour, shape: 'ring', pull: 0 })
    announce(this.popups, m)
    switch (m.kind) {
      case 'jump': spray(5, ['#ffffffcc'], 2, 'dot', .13, 0, .35); this.squash = 1.28; break
      case 'land': spray(7, ['#ffffffaa'], 2.6, 'dot', .14, 0, .4); this.squash = .7; break
      case 'step': this.squash = .78; break
      case 'collect': case 'key': case 'heal': case 'gate': case 'lap': spray(9, ['#ffe27a', '#ffffff', '#ffca29'], 4.2, 'star', .17, 4); ring('#ffe27a', 1.1); break
      case 'zap': spray(15, ['#ffffff', '#ff8f5a', '#ffd35c', '#ff5f8f'], 6.5, 'chip', .17); ring('#ffffff', 1.7); this.shake = Math.max(this.shake, .12); break
      case 'hit': spray(5, ['#ffffff', '#ffd35c'], 4, 'dot', .1); break
      case 'stomp': ring('#ffffff', 1.3); break
      case 'break': spray(11, ['#c98f52', '#8a5a34', '#ffd9a0'], 5.5, 'chip', .22); break
      case 'boom': spray(30, ['#ffdf7a', '#ff8a3c', '#ff4d4d', '#5a5468'], 9, 'dot', .34, 2, .7); ring('#ffdf7a', m.n * 1.6, .45); this.shake = .5; break
      case 'hurt': spray(12, ['#ff4d6d', '#ffffff'], 6, 'dot', .15); ring('#ff4d6d', 2.1); this.shake = .42; break
      case 'shield': ring('#6fe8ff', 1.8, .5); break
      case 'fast': spray(10, ['#ffe27a', '#ff9f1c'], 5, 'star', .15, 0); break
      case 'bounce': ring('#ffffff', 1, .28); this.squash = m.n ? 1 : 1.35; break
      case 'portal': case 'turn': spray(14, ['#a58bff', '#6fd6ff', '#ffffff'], 5, 'star', .16, 0); ring('#a58bff', 1.7); break
      case 'open': case 'flip': spray(8, ['#ffd25a', '#ffffff'], 4, 'chip', .16); break
      case 'pop': ring('#ffffffaa', .9, .25); break
      case 'launch': spray(8, ['#ffffffcc'], 4, 'dot', .14, 0, .35); break
      case 'shake': this.shake = .6; break
      case 'win': for (let i = 0; i < 90; i++) this.bits.push({ x: this.x + (Math.random() - .5) * this.w / this.scale, y: this.y - this.h / this.scale * (.4 + Math.random() * .4), vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 3, life: 2.6, max: 2.6, size: .2, colour: confetti[i % 5], shape: 'chip', pull: 2 }); break
      case 'lose': this.shake = .5; break
    }
    if (this.bits.length > 420) this.bits.splice(0, this.bits.length - 420)
    void world
  }

  private stamp(s: Sprite | null, x: number, y: number, size: number, o: { flip?: boolean; angle?: number; sx?: number; sy?: number; alpha?: number; flash?: boolean } = {}) {
    const { c } = this
    if (!s) {
      c.fillStyle = '#ffffff22'
      c.beginPath(); c.arc(x, y, size * .35, 0, TAU); c.fill()
      return
    }
    const full = size * (1 + 2 * s.pad)
    c.save()
    c.translate(x, y)
    if (o.angle) c.rotate(o.angle)
    c.scale((o.flip ? -1 : 1) * (o.sx ?? 1), o.sy ?? 1)
    c.globalAlpha = o.alpha ?? 1
    c.imageSmoothingEnabled = !s.crisp
    c.drawImage(s.image, -full / 2, -full / 2, full, full)
    if (o.flash) { c.globalAlpha = .8; c.drawImage(s.ghost, -full / 2, -full / 2, full, full) }
    c.restore()
  }

  frame(world: World, dt: number) {
    const { c, w, h, options } = this, { doc, hero } = world, { look, side } = doc
    this.time += dt
    this.shake = Math.max(0, this.shake - dt * 1.6)
    this.squash += (1 - this.squash) * Math.min(1, dt * 11)
    this.follow(world, dt)
    const S = this.scale, scenic = side || doc.control === 'slide' || doc.control === 'tap', dark = isDark(look), k = skin(look, side), crisp = look.style === 'pixel' || look.style === 'lcd'
    c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    if (this.shake > 0 && options.motion !== false) c.translate(Math.sin(this.time * 71) * this.shake * 17, Math.cos(this.time * 83) * this.shake * 13)

    if (scenic) {
      const b = backdrop(look)
      c.imageSmoothingEnabled = !b.crisp
      c.drawImage(b.sky, -20, -20, w + 40, h + 40)
      for (const [layer, slow, size] of [[b.far, .16, 1], [b.near, .4, 1]] as const) {
        const lh = Math.max(h, 340) * size, lw = lh * 2, from = -(((this.x * S * slow) % lw) + lw) % lw
        for (let x = from; x < w; x += lw) c.drawImage(layer, x, h - lh, lw + 1, lh)
      }
      if (options.edit) { c.fillStyle = dark ? '#05060f55' : '#ffffff55'; c.fillRect(0, 0, w, h) }
    } else {
      c.fillStyle = darken(look.style === 'ink' ? '#d8d3cb' : k.wall, look.style === 'neon' ? .85 : .5)
      c.fillRect(-20, -20, w + 40, h + 40)
    }

    const [left, topRow] = this.toWorld(0, 0), [right, low] = this.toWorld(w, h)
    const x0 = Math.floor(left), x1 = Math.ceil(right), y0 = Math.max(0, Math.floor(topRow)), y1 = Math.min(doc.h, Math.ceil(low))
    if (scenic && !side) {
      const [ax, ay] = this.place(0, 0), bw = doc.w * S, bh = doc.h * S
      c.fillStyle = dark ? '#05060f3d' : '#ffffff2e'
      c.strokeStyle = css(rgb(lighten(look.block, .3)), .6)
      c.lineWidth = 2
      c.beginPath(); c.roundRect(ax - 3, ay - 3, bw + 6, bh + 6, 16); c.fill(); c.stroke()
    }
    const beyond = side && !options.edit, bottom = beyond ? Math.min(doc.h + 60, Math.ceil(low)) : y1
    const peek = (px: number, py: number) => {
      if (!beyond) return world.tile(px, py)
      const tile = world.tile(doc.loop ? px : Math.max(0, Math.min(doc.w - 1, px)), Math.min(doc.h - 1, py))
      return (py >= doc.h || (!doc.loop && (px < 0 || px >= doc.w))) && !'#=i~'.includes(tile) ? '.' : tile
    }
    const same = (a: string, bx: number, by: number) => {
      if (by >= doc.h) return true
      const b2 = peek(bx, by)
      return a === b2 || (a === '=' && b2 === '#' && side) || (a === '-' && b2 === 'o' && !side)
    }
    const draw = (tile: string, x: number, y: number) => {
      const mask = (same(tile, x, y - 1) ? 1 : 0) | (same(tile, x + 1, y) ? 2 : 0) | (same(tile, x, y + 1) ? 4 : 0) | (same(tile, x - 1, y) ? 8 : 0)
      const single = 'blo^h*i'.includes(tile), art = tileArt(look, side, tile, single ? 0 : mask, hash(x, y) % (tile === '.' ? 9 : 4))
      const [px, py] = this.place(x, y)
      c.drawImage(art, Math.floor(px), Math.floor(py), Math.ceil(S) + 1, Math.ceil(S) + 1)
    }
    c.imageSmoothingEnabled = !crisp
    if (look.style === 'paper' && scenic) {
      c.fillStyle = '#1a10302e'
      for (let y = y0; y < bottom; y++) for (let x = x0; x < x1; x++) if ('#=bil'.includes(peek(x, y)) && (doc.loop || beyond || (x >= 0 && x < doc.w))) { const [px, py] = this.place(x, y); c.fillRect(px + S * .07, py + S * .1, S, S) }
    }
    if (!scenic && !options.edit) {
      const [fx, fy] = this.place(0, 0)
      c.drawImage(floorArt(doc, world.cells), fx, fy, doc.w * S, doc.h * S)
    }
    for (let y = y0; y < bottom; y++) for (let x = x0; x < x1; x++) {
      if (!doc.loop && !beyond && (x < 0 || x >= doc.w)) continue
      const tile = peek(x, y)
      if (!scenic && options.edit) { if (tile !== '#' && tile !== '=' && tile !== '-' && tile !== '~') draw('.', x, y) }
      else if (!scenic && '-~io'.includes(tile)) continue
      if (tile === '.') continue
      draw(tile, x, y)
    }
    if (options.edit) this.grid(doc)

    const cast = [...world.actors]
    if (!side) cast.sort((a, b) => a.y - b.y)
    const gateAt = doc.goal.win === 'laps' && world.gates.length ? world.gates[world.gate % world.gates.length] : null
    let drawn = hero.hidden
    for (const a of cast) {
      if (!drawn && !side && a.y > hero.y) { this.hero(world); drawn = true }
      this.actor(world, a, a === gateAt)
    }
    if (!drawn) this.hero(world)
    if (doc.control === 'tap' && !options.edit) this.trail.length = 0

    for (const s of world.shots) {
      const [x, y] = this.place(s.x, s.y)
      if (s.kind === BOMB) { this.stamp(sprite('bomb', look.style, look.ground, doc.pixels), x, y, S * (.85 + Math.sin(s.age * .3) * .08), { flash: s.age % 14 < 4 && s.age > 40 }); continue }
      if (s.kind === FOESHOT) {
        c.fillStyle = '#ff3d5e'
        c.beginPath(); c.arc(x, y, S * .19, 0, TAU); c.fill()
        c.fillStyle = '#fff'
        c.beginPath(); c.arc(x, y, S * .1, 0, TAU); c.fill()
        continue
      }
      c.strokeStyle = '#ffffff66'
      c.lineWidth = S * .12
      c.lineCap = 'round'
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - s.vx * S * .026, y - s.vy * S * .026); c.stroke()
      this.stamp(sprite(doc.hero.shot, look.style, look.ground, doc.pixels), x, y, S * .6, { angle: pointing.has(doc.hero.shot) ? s.angle + Math.PI / 4 : s.age * .25 })
    }

    for (const b of this.bits) {
      b.life -= dt
      if (b.life <= 0) continue
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.vy += b.pull * dt
      const [x, y] = this.place(b.x, b.y), t = b.life / b.max, size = b.size * S
      c.globalAlpha = Math.min(1, t * 1.8)
      if (b.shape === 'ring') { c.strokeStyle = b.colour; c.lineWidth = size * .16 * t + 1; c.beginPath(); c.arc(x, y, size * (1 - t * .7), 0, TAU); c.stroke(); continue }
      c.fillStyle = b.colour
      if (crisp) c.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size)
      else if (b.shape === 'dot') { c.beginPath(); c.arc(x, y, size * (.4 + t * .6), 0, TAU); c.fill() }
      else {
        c.save(); c.translate(x, y); c.rotate(b.life * 7 + b.size * 40)
        if (b.shape === 'chip') c.fillRect(-size / 2, -size / 3, size, size * .66)
        else { c.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? size * .28 : size * .8; c.lineTo(Math.cos(i * Math.PI / 4) * r, Math.sin(i * Math.PI / 4) * r) } c.fill() }
        c.restore()
      }
    }
    c.globalAlpha = 1
    this.bits = this.bits.filter(b => b.life > 0)

    if (!options.edit) {
      this.weather(doc, dt)
      if (world.dark) {
        const [x, y] = hero.hidden ? [w / 2, h / 2] : this.place(hero.x, hero.y), r = S * (5 + Math.sin(this.time * 9) * .08), g = c.createRadialGradient(x, y, r * .25, x, y, r)
        g.addColorStop(0, '#04030c00'); g.addColorStop(.6, '#04030c70'); g.addColorStop(1, '#04030cf2')
        c.fillStyle = g
        c.fillRect(-30, -30, w + 60, h + 60)
      }
    }
    this.popups.draw(c, dt, (x, y) => this.place(x, y), S, w)
    if (look.style === 'lcd') { c.fillStyle = '#0a140c0f'; for (let y = 0; y < h; y += 4) c.fillRect(0, y, w, 1.4) }
  }

  private grid(doc: Creation) {
    const { c } = this, S = this.scale, [ax, ay] = this.place(0, 0)
    c.strokeStyle = luma(skyOf(doc.look.scene)[1]) > .5 && doc.look.style !== 'neon' ? '#0a10302b' : '#ffffff2b'
    c.lineWidth = 1
    c.beginPath()
    for (let x = 0; x <= doc.w; x++) { c.moveTo(ax + x * S, ay); c.lineTo(ax + x * S, ay + doc.h * S) }
    for (let y = 0; y <= doc.h; y++) { c.moveTo(ax, ay + y * S); c.lineTo(ax + doc.w * S, ay + y * S) }
    c.stroke()
    c.strokeStyle = '#ffca29'
    c.lineWidth = 2.5
    c.strokeRect(ax, ay, doc.w * S, doc.h * S)
  }

  private shadow(world: World, b: Body, lift = 0) {
    const { c } = this, S = this.scale, { side, look } = world.doc
    if (look.style === 'neon' || look.style === 'ink' || look.style === 'lcd') return
    let ground = b.y + b.hh * .9
    if (side) {
      let y = Math.floor(b.y + b.hh - .05)
      while (y < world.doc.h && y < b.y + 6 && !world.solid(Math.floor(b.x), y) && world.tile(Math.floor(b.x), y) !== '-') y++
      if (y >= b.y + 6 || y >= world.doc.h) return
      ground = y + .02
      lift = ground - b.y - b.hh
    }
    const [x, y] = this.place(b.x, ground), r = b.size * S * .36 * Math.max(.35, 1 - lift * .16)
    c.fillStyle = `rgba(8,8,26,${.26 * Math.max(.25, 1 - lift * .17)})`
    c.beginPath(); c.ellipse(x, y, r, r * .3, 0, 0, TAU); c.fill()
  }

  private actor(world: World, a: Body, target: boolean) {
    const t = world.thing(a), { doc } = world, { look, side } = doc, { c } = this, S = this.scale
    if (!t || a.dead) return
    if (a.hidden && !this.options.edit) { this.seen.delete(a.id); if (t.move === 'pop') { const [x, y] = this.place(a.x, a.y + a.size * .32); c.fillStyle = '#1a102a66'; c.beginPath(); c.ellipse(x, y, S * a.size * .42, S * a.size * .15, 0, 0, TAU); c.fill() } return }
    let [x, y] = this.place(a.x, a.y)
    if (x < -S * 3 || x > this.w + S * 3 || y < -S * 3 || y > this.h + S * 3) return
    if (!this.seen.has(a.id)) this.seen.set(a.id, this.time - (a.age < 4 && world.tick > 5 ? 0 : 1))
    const since = this.time - this.seen.get(a.id)!, grow = since < .22 ? Math.sin(Math.min(1, since / .22) * 1.9) * 1.06 : 1
    const image = sprite(t.art, look.style, look.ground, doc.pixels), size = a.size * S * grow, prize = ['collect', 'key', 'heal', 'shield', 'fast', 'win'].includes(t.touch), clock = this.time * 3.4 + a.id
    if (t.move === 'pop') { const [hx, hy] = this.place(a.x, a.y + a.size * .32); c.fillStyle = '#1a102a88'; c.beginPath(); c.ellipse(hx, hy, S * a.size * .46, S * a.size * .17, 0, 0, TAU); c.fill() }
    else if (!prize || !side) this.shadow(world, a)
    let angle = 0, sx = 1, sy = 1
    if (side && a.ground !== undefined) y += (a.hh - a.size / 2) * S * (t.float || prize ? 0 : 1)
    if (prize && !this.options.edit) { y += Math.sin(clock) * S * .06; if (t.art === 'coin') sx = Math.cos(clock * 1.2); else angle = Math.sin(clock * .7) * .09 }
    else if (t.art === 'portal' || t.art === 'gear') angle = this.time * 2
    else if (a.vx || a.vy) { const speed = Math.min(1, Math.hypot(a.vx, a.vy) / 4); sy = 1 + Math.sin(this.time * 13 + a.id) * .06 * speed; sx = 2 - sy; angle = Math.sin(this.time * 9 + a.id) * .06 * speed }
    if (t.move === 'ball') angle = this.time * 6
    if (target) { c.strokeStyle = '#ffe27a'; c.lineWidth = 3; c.globalAlpha = .5 + Math.sin(this.time * 6) * .35; c.beginPath(); c.arc(x, y, size * (.8 + Math.sin(this.time * 6) * .06), 0, TAU); c.stroke(); c.globalAlpha = 1 }
    if (t.move === 'race' && !vehicles.has(t.art)) this.kart(x, y, size, a.angle, image?.tint ?? '#51dffb')
    else if (t.move === 'race') return this.kart(x, y, size * 1.15, a.angle, image?.tint ?? '#51dffb', true)
    if (t.touch === 'carry' && !side) return this.plank(x, y, a.size * S, image?.tint ?? '#a8743f')
    const still = doc.goal.win === 'laps' && t.touch === 'gate' && !target
    this.stamp(image, x, t.move === 'race' ? y - size * .16 : y, t.move === 'race' ? size * .78 : size, { flip: image?.left ? a.dir > 0 : /^p\d/.test(t.art) && a.dir < 0, angle, sx, sy, flash: a.hit > 0, alpha: world.frozen > 0 && !prize ? .7 : still ? .55 : 1 })
    if (t.hp > 1 && a.hp < t.hp && a.hp > 0) { c.fillStyle = '#05060fbb'; c.fillRect(x - size * .4, y - size * .64, size * .8, 6); c.fillStyle = '#ff5f7e'; c.fillRect(x - size * .4 + 1, y - size * .64 + 1, (size * .8 - 2) * a.hp / t.hp, 4) }
    if (t.shoots > 0 && world.doc.look.style === 'neon') { c.fillStyle = '#ff3d5e'; c.beginPath(); c.arc(x, y - size * .55, 2.5, 0, TAU); c.fill() }
  }

  private plank(x: number, y: number, size: number, tint: string) {
    const { c } = this, w = size * 1.02, h = size * .74
    c.fillStyle = darken(tint, .25)
    c.fillRect(x - w / 2, y - h / 2 + size * .06, w, h)
    c.fillStyle = tint
    c.fillRect(x - w / 2, y - h / 2, w, h)
    c.fillStyle = lighten(tint, .25)
    for (const o of [.12, .42, .72]) c.fillRect(x - w / 2, y - h / 2 + h * o, w, h * .07)
  }

  private kart(x: number, y: number, size: number, angle: number, tint: string, solo = false) {
    const { c } = this, l = size * (solo ? .62 : .56), b = size * .36
    c.save()
    c.translate(x, y + size * .08)
    c.fillStyle = '#08081a44'
    c.beginPath(); c.ellipse(3, 6, l * 1.05, b * 1.2, angle, 0, TAU); c.fill()
    c.rotate(angle)
    c.fillStyle = '#1b1d2b'
    for (const [wx, wy] of [[-.62, -1], [-.62, 1], [.58, -1], [.58, 1]]) { c.beginPath(); c.roundRect(wx * l - l * .2, wy * b - b * .22, l * .4, b * .44, 3); c.fill() }
    c.fillStyle = tint
    c.beginPath(); c.roundRect(-l, -b * .86, l * 2, b * 1.72, b * .6); c.fill()
    c.fillStyle = lighten(tint, .4)
    c.beginPath(); c.roundRect(l * .3, -b * .6, l * .5, b * 1.2, b * .4); c.fill()
    if (solo) { c.fillStyle = '#18223a'; c.beginPath(); c.roundRect(-l * .42, -b * .62, l * .62, b * 1.24, b * .3); c.fill() }
    c.restore()
  }

  private hero(world: World) {
    const { hero: h, doc } = world, { look, control, side, hero } = doc, { c } = this, S = this.scale, moving = Math.hypot(h.vx, h.vy)
    const image = sprite(hero.art, look.style, look.ground, doc.pixels)
    let [x, y] = this.place(h.x, h.y)
    if (h.hop) y -= Math.sin(h.hop.t * Math.PI) * S * .42
    this.shadow(world, h, h.hop ? Math.sin(h.hop.t * Math.PI) * .5 : 0)
    if (h.inv > 0 && h.inv % 10 < 4 && !this.options.edit) return
    const fast = h.fast > 0 || h.dash > 0
    if (fast || (control === 'aim' && !h.ready)) this.trail.push({ x: h.x, y: h.y, t: this.time })
    this.trail = this.trail.filter(p => this.time - p.t < .22)
    this.trail.forEach((p, i) => { const [tx, ty] = this.place(p.x, p.y); this.stamp(image, tx, ty, h.size * S * .92, { alpha: .08 + i / this.trail.length * .2, flip: image?.left ? h.dir > 0 : h.dir < 0 }) })

    if (control === 'slide' && doc.things.some(t => t.move === 'ball')) {
      const w = h.hw * 2 * S, bh = Math.max(12, h.hh * .9 * S), g = c.createLinearGradient(0, y - bh / 2, 0, y + bh / 2), tint = look.style === 'lcd' ? darken(look.ground, .6) : look.block
      g.addColorStop(0, lighten(tint, .5)); g.addColorStop(1, tint)
      if (look.style === 'neon') { c.shadowColor = tint; c.shadowBlur = 18 }
      c.fillStyle = g
      c.beginPath(); c.roundRect(x - w / 2, y - bh / 2, w, bh, look.style === 'lcd' || look.style === 'pixel' ? 0 : bh / 2); c.fill()
      c.shadowBlur = 0
      return
    }
    let angle = 0, sy = this.squash, sx = 2 - Math.max(.6, Math.min(1.4, sy)), size = h.size * S
    if (side) y += (h.hh - h.size / 2) * S * world.flip
    if (control === 'run' && h.ground && moving > 1) { y -= Math.abs(Math.sin(this.time * 14)) * S * .07; angle = Math.sin(this.time * 14) * .07 + h.vx * .008 }
    else if (control === 'run') angle = h.vx * .014
    else if (control === 'walk' && moving > .6) { y -= Math.abs(Math.sin(this.time * 12)) * S * .08; angle = Math.sin(this.time * 12) * .09 }
    else if (control === 'fly') angle = h.angle
    else if (control === 'aim') angle = h.angle
    else if (control === 'slide') angle = h.vx * .016
    else if (control === 'dash' && !h.ground) angle = -.16 * world.flip
    if (pointing.has(hero.art)) angle += control === 'slide' ? -Math.PI / 4 : control === 'walk' ? h.angle + Math.PI / 4 : Math.PI / 4
    if (control === 'drive') {
      const solo = vehicles.has(hero.art)
      if (h.drift) for (const s of [-1, 1]) this.bits.push({ x: h.x - Math.cos(h.angle) * .4 + s * .2, y: h.y - Math.sin(h.angle) * .4, vx: 0, vy: 0, life: .4, max: .4, size: .24, colour: '#ffffff88', shape: 'dot', pull: 0 })
      this.kart(x, y, size * (solo ? 1.15 : 1), h.angle, image?.tint ?? '#ffca29', solo)
      if (!solo) this.stamp(image, x, y - size * .16, size * .8)
      return
    }
    if (world.flip < 0) sy = -sy
    if (h.shield > 0) { c.strokeStyle = '#6fe8ff'; c.lineWidth = 3; c.globalAlpha = .6 + Math.sin(this.time * 8) * .3; c.beginPath(); c.arc(x, y, size * .68, 0, TAU); c.stroke(); c.globalAlpha = 1 }
    if (control === 'aim' && h.ready && !this.options.edit) { c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.globalAlpha = .5 + Math.sin(this.time * 6) * .4; c.beginPath(); c.arc(x, y, size * .75, 0, TAU); c.stroke(); c.globalAlpha = 1 }
    this.stamp(image, x, y, size, { flip: image?.left ? h.dir > 0 : /^p\d/.test(hero.art) && h.dir < 0, angle, sx, sy })
    if (h.slash > 0) {
      const t = 1 - h.slash / 14, a = control === 'run' ? h.dir > 0 ? 0 : Math.PI : h.angle
      c.strokeStyle = '#ffffff'; c.lineWidth = S * .2 * (1 - t); c.lineCap = 'round'
      c.beginPath(); c.arc(x, y, S * 1.25, a - 1.3 + t * 1.2, a - .4 + t * 1.7); c.stroke()
    }
  }

  aimLine(world: World, launch: [number, number]) {
    const { c } = this, h = world.hero, S = this.scale, power = Math.min(1, Math.hypot(...launch)), [x, y] = this.place(h.x, h.y), a = Math.atan2(launch[1], launch[0])
    c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0)
    for (let i = 1; i <= 9; i++) {
      const v = 5 + world.doc.hero.jump * 1.9, t = i * .05 * (world.doc.side ? 1.5 : 1), px = x + Math.cos(a) * v * power * t * S, py = y + (Math.sin(a) * v * power * t + (world.doc.side ? .5 * (12 + world.doc.hero.gravity * 6) * t * t : 0)) * S
      c.fillStyle = power > .75 ? '#ff7a5a' : '#ffffff'
      c.globalAlpha = 1 - i / 11
      c.beginPath(); c.arc(px, py, Math.max(2, 7 - i * .5), 0, TAU); c.fill()
    }
    c.globalAlpha = 1
  }

  private weather(doc: Creation, dt: number) {
    const { c, w, h } = this, kind = doc.look.weather
    if (kind === 'none') return
    const count = Math.min(90, Math.round(w * h / 9000))
    while (this.drops.length < count) this.drops.push({ x: Math.random(), y: Math.random(), s: .4 + Math.random() * .8, p: Math.random() * TAU })
    const drift = this.x * this.scale * .3
    for (const d of this.drops) {
      const speed = { rain: 1.5, snow: .1, leaves: .09, embers: -.12, stars: 0, bubbles: -.1, petals: .08, none: 0 }[kind]
      d.y = (d.y + speed * d.s * dt + 1) % 1
      const x = (((d.x * w * 1.2 - drift * d.s + Math.sin(this.time * .9 + d.p) * (kind === 'rain' ? 0 : 22)) % (w + 40)) + w + 40) % (w + 40) - 20, y = d.y * (h + 40) - 20, r = 3.4 * d.s
      if (kind === 'rain') { c.strokeStyle = '#cfe6ff77'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 3, y + 16 * d.s); c.stroke(); continue }
      c.fillStyle = kind === 'snow' ? '#ffffffd0' : kind === 'embers' ? '#ff9a4acc' : kind === 'bubbles' ? '#d6f5ff55' : kind === 'petals' ? '#ffb7d5cc' : kind === 'leaves' ? ['#ffb347cc', '#8fd06acc', '#ff8a5acc'][Math.floor(d.p) % 3] : '#ffffff'
      if (kind === 'stars') { c.globalAlpha = .25 + .5 * Math.abs(Math.sin(this.time * 1.4 + d.p)); c.fillRect(x, y, r * .7, r * .7); c.globalAlpha = 1; continue }
      c.beginPath()
      if (kind === 'leaves' || kind === 'petals') c.ellipse(x, y, r * 1.6, r * .8, this.time + d.p, 0, TAU)
      else c.arc(x, y, kind === 'bubbles' ? r * 1.8 : r, 0, TAU)
      c.fill()
    }
  }
}
