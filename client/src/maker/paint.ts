import { randomSource } from '../../../shared/flight.ts'
import type { Creation, Scene, Style } from '../../../shared/maker/doc.ts'
import { css, darken, lcdShades, lighten, luma, mix, rgb, sheet } from './art.ts'

type Look = Creation['look']
type C = CanvasRenderingContext2D
type Points = [number, number][]

const skies: Record<Scene, [top: string, low: string, far: string, near: string]> = {
  meadow: ['#58b9ff', '#d4f3ff', '#7fcf9a', '#4aa866'], desert: ['#ff9a5a', '#ffe2a6', '#d9824f', '#b8613c'], snow: ['#8ec3ee', '#f2fbff', '#a9c6e4', '#7f9fc4'], city: ['#17123f', '#ff6fa8', '#3a2a78', '#1e174d'],
  space: ['#070818', '#231a52', '#3a2f80', '#1a1644'], sea: ['#2aa7dc', '#0c3f78', '#1c6fa3', '#0f4a7c'], candy: ['#ffb3de', '#fff0f8', '#ff8cc6', '#c77dff'], cave: ['#14121f', '#2b2740', '#3a3557', '#221f36'],
  lava: ['#22090f', '#a1311f', '#5b1a20', '#2f0d16'], spooky: ['#120c2c', '#5a3a86', '#33245f', '#1c1440'], sky: ['#4aa8ff', '#e8f8ff', '#ffffff', '#cfeaff'], court: ['#2b3f6b', '#6f8fc4', '#3c5488', '#2c3f6c'],
}
export const skyOf = (scene: Scene) => skies[scene]
export const isDark = (look: Look) => look.style === 'neon' || luma(skies[look.scene][1]) < .35

interface Brush { rays: boolean; shape: (points: Points | Path2D, colour: string, smooth?: boolean) => void; dot: (x: number, y: number, r: number, colour: string) => void; glow: (x: number, y: number, r: number, colour: string) => void }

function curve(points: Points, smooth: boolean) {
  const p = new Path2D()
  points.forEach(([x, y], i) => {
    if (!i) p.moveTo(x, y)
    else if (smooth && i < points.length - 1) p.quadraticCurveTo(x, y, (x + points[i + 1][0]) / 2, (y + points[i + 1][1]) / 2)
    else p.lineTo(x, y)
  })
  p.closePath()
  return p
}

function brush(c: C, style: Style, h: number): Brush {
  const paint = (path: Path2D, colour: string) => {
    c.save()
    if (style === 'neon') {
      c.strokeStyle = lighten(colour, .12)
      c.shadowColor = colour
      c.shadowBlur = 12
      c.lineWidth = 4.5
      c.stroke(path)
      c.shadowBlur = 0
      c.fillStyle = darken(colour, .86)
      c.fill(path)
    } else if (style === 'ink') {
      c.strokeStyle = '#1a1720'
      c.lineWidth = 6.5
      c.lineJoin = 'round'
      c.stroke(path)
      c.fillStyle = lighten(colour, .6)
      c.fill(path)
    } else if (style === 'paper') {
      c.shadowColor = '#1a10304d'
      c.shadowBlur = 9
      c.shadowOffsetY = 6
      c.fillStyle = colour
      c.fill(path)
      c.shadowColor = 'transparent'
      c.strokeStyle = lighten(colour, .45)
      c.lineWidth = 4
      c.stroke(path)
      c.fill(path)
    } else if (style === 'toy') {
      const g = c.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, lighten(colour, .26))
      g.addColorStop(1, darken(colour, .12))
      c.fillStyle = g
      c.fill(path)
    } else {
      c.fillStyle = colour
      c.fill(path)
    }
    c.restore()
  }
  return {
    rays: style === 'toy' || style === 'paper' || style === 'pixel',
    shape: (points, colour, smooth = false) => paint(points instanceof Path2D ? points : curve(points, smooth), colour),
    dot: (x, y, r, colour) => { const p = new Path2D(); p.arc(x, y, r, 0, 7); paint(p, colour) },
    glow: (x, y, r, colour) => {
      if (style === 'ink' || style === 'lcd') return
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, colour)
      g.addColorStop(1, `${colour.slice(0, 7)}00`)
      c.fillStyle = g
      c.fillRect(x - r, y - r, r * 2, r * 2)
    },
  }
}

const box = (x: number, y: number, w: number, h: number, r = 0) => { const p = new Path2D(); p.roundRect(x, y, w, h, r); return p }
const ridge = (rand: () => number, w: number, h: number, base: number, tall: number, step: number): Points => {
  const points: Points = [[-40, h + 20], [-40, base]], n = Math.round(w / step), heights = Array.from({ length: n }, () => rand())
  for (let i = 0; i <= n; i++) points.push([i * step, base - heights[i % n] * tall])
  return [...points, [w + 40, base - heights[0] * tall], [w + 40, h + 20]]
}
function cloud(b: Brush, x: number, y: number, s: number, colour: string) {
  const p = new Path2D()
  for (const [dx, dy, r] of [[-1.1, .1, .55], [-.4, -.25, .75], [.45, -.1, .65], [1.1, .15, .45]]) { p.moveTo(x + (dx + r) * s, y + dy * s); p.arc(x + dx * s, y + dy * s, r * s, 0, 7) }
  p.roundRect(x - 1.5 * s, y + .05 * s, 3 * s, .55 * s, .27 * s)
  b.shape(p, colour)
}

function far(b: Brush, scene: Scene, w: number, h: number, rand: () => number, c1: string, c2: string, sun: boolean) {
  const spots = (n: number) => Array.from({ length: n }, (_, i) => (i + .2 + rand() * .6) * w / n)
  switch (scene) {
    case 'meadow': case 'snow':
      if (scene === 'snow') for (const x of spots(4)) { const s = 150 + rand() * 90, y = h * .74; b.shape([[x - s, y + 60], [x, y - s], [x + s, y + 60]], c1); b.shape([[x - s * .3, y - s * .7], [x, y - s], [x + s * .3, y - s * .7], [x + s * .1, y - s * .62], [x, y - s * .72], [x - s * .13, y - s * .6]], '#ffffff') }
      for (const x of spots(4)) cloud(b, x, h * (.14 + rand() * .24), 34 + rand() * 26, '#ffffff')
      b.shape(ridge(rand, w, h, h * .8, h * .2, 150), c1, true)
      break
    case 'desert':
      if (sun) b.glow(w * .7, h * .42, 210, '#fff3b0cc')
      if (sun) b.dot(w * .7, h * .42, 58, '#fff0a8')
      for (const x of spots(4)) { const s = 60 + rand() * 70, y = h * .8, t = h * (.16 + rand() * .2); b.shape([[x - s, y + 60], [x - s * .8, y - t], [x - s * .2, y - t * 1.08], [x + s * .7, y - t], [x + s, y + 60]], c1) }
      b.shape(ridge(rand, w, h, h * .86, h * .09, 190), mix(c1, c2, .5), true)
      break
    case 'city':
      if (sun) b.glow(w * .25, h * .26, 170, '#ffd9f088')
      if (sun) b.dot(w * .25, h * .26, 40, '#ffe9f6')
      for (let x = -20; x < w; x += 58 + rand() * 40) { const t = h * (.2 + rand() * .4), bw = 46 + rand() * 40; b.shape(box(x, h - t - 40, bw, t + 80), c1); for (let y = h - t - 24; y < h - 50; y += 22) for (let i = 9; i < bw - 10; i += 14) if (rand() < .4) b.shape(box(x + i, y, 6, 9), rand() < .7 ? '#ffd76e' : '#7ef0ff') }
      break
    case 'space':
      for (let i = 0; i < 120; i++) b.glow(rand() * w, rand() * h, 1.5 + rand() * 3, '#ffffffdd')
      b.glow(w * .3, h * .5, 280, '#7a3fd055'); b.glow(w * .8, h * .3, 240, '#2f7fd055')
      b.dot(w * .72, h * .3, 62, '#ff9d6b'); b.shape((() => { const p = new Path2D(); p.ellipse(w * .72, h * .3, 104, 17, -.32, 0, 7); p.ellipse(w * .72, h * .3, 82, 9, -.32, 0, 7); return p })(), '#ffe0b0')
      b.dot(w * .18, h * .68, 28, '#6ad0ff')
      break
    case 'sea':
      if (b.rays) for (const x of spots(5)) b.shape([[x, -20], [x + 46, -20], [x + 150, h + 20], [x + 30, h + 20]], '#7fdcff22')
      b.shape(ridge(rand, w, h, h * .84, h * .16, 130), c1, true)
      break
    case 'candy':
      for (const x of spots(4)) cloud(b, x, h * (.12 + rand() * .24), 36 + rand() * 24, '#ffffff')
      b.shape(ridge(rand, w, h, h * .82, h * .18, 170), c1, true)
      for (const x of spots(5)) { const y = h * (.6 + rand() * .12), r = 26 + rand() * 16; b.shape(box(x - 4, y, 8, h), '#ffffff'); b.dot(x, y, r, ['#ff6fae', '#8be0c8', '#ffd35c'][rand() * 3 | 0]); b.dot(x, y, r * .55, '#ffffff') }
      break
    case 'cave':
      for (const x of spots(9)) { const s = 20 + rand() * 34, t = h * (.1 + rand() * .3); b.shape([[x - s, -20], [x + s, -20], [x, t]], c1) }
      for (const x of spots(5)) { b.glow(x, h * .7, 90, '#6de3ff55'); b.shape([[x - 12, h * .82], [x - 5, h * .66], [x + 6, h * .7], [x + 13, h * .82]], '#7de6ff') }
      b.shape(ridge(rand, w, h, h * .88, h * .18, 90), c1)
      break
    case 'lava':
      b.glow(w * .5, h * .9, 420, '#ff6a2a88')
      b.shape([[w * .3, h + 20], [w * .45, h * .34], [w * .49, h * .37], [w * .54, h * .33], [w * .74, h + 20]], c1)
      b.shape([[w * .455, h * .35], [w * .49, h * .38], [w * .535, h * .34], [w * .52, h * .55], [w * .5, h * .48], [w * .475, h * .66]], '#ff9a3c')
      b.shape(ridge(rand, w, h, h * .86, h * .15, 90), mix(c1, c2, .6))
      break
    case 'spooky':
      if (sun) { b.glow(w * .68, h * .3, 230, '#fff2c088'); b.dot(w * .68, h * .3, 66, '#fff4cf') }
      b.shape(ridge(rand, w, h, h * .84, h * .2, 160), c1, true)
      for (const [x, t] of [[w * .22, 150], [w * .26, 210], [w * .3, 130]]) { b.shape(box(x, h * .84 - t, 40, t + 60), c2); b.shape([[x - 7, h * .84 - t], [x + 20, h * .84 - t - 56], [x + 47, h * .84 - t]], c2); b.shape(box(x + 15, h * .84 - t + 26, 10, 16, 4), '#ffc94d') }
      break
    case 'sky':
      if (sun) { b.glow(w * .8, h * .2, 220, '#fffbd0aa'); b.dot(w * .8, h * .2, 46, '#fff6b0') }
      for (const x of spots(6)) cloud(b, x, h * (.2 + rand() * .6), 42 + rand() * 44, c1)
      break
    case 'court':
      for (const x of spots(5)) { b.glow(x, h * .1, 150, '#ffffff33'); b.shape(box(x - 40, h * .07, 80, 14, 5), '#f4f8ff') }
      for (let y = 0; y < 5; y++) for (let x = 0; x < w; x += 26) b.dot(x + (y % 2) * 13, h * .52 + y * 24, 9, ['#f0a878', '#ffd0a4', '#8a5a44', '#f6c49a', '#c98a5f'][rand() * 5 | 0])
      break
  }
}

function near(b: Brush, scene: Scene, w: number, h: number, rand: () => number, colour: string) {
  const spots = (n: number) => Array.from({ length: n }, (_, i) => (i + .2 + rand() * .6) * w / n)
  switch (scene) {
    case 'meadow':
      b.shape(ridge(rand, w, h, h * .9, h * .12, 120), colour, true)
      for (const x of spots(7)) { const y = h * (.8 + rand() * .06), s = 24 + rand() * 18; b.shape(box(x - 4, y, 8, 80), '#7a5233'); b.dot(x, y - s * .4, s, mix(colour, '#2f8f4f', .5)); b.dot(x + s * .5, y, s * .7, mix(colour, '#2f8f4f', .3)) }
      break
    case 'snow':
      b.shape(ridge(rand, w, h, h * .92, h * .09, 130), '#e9f5ff', true)
      for (const x of spots(8)) { const y = h * .92, s = 22 + rand() * 20; for (let i = 0; i < 3; i++) b.shape([[x - s * (1 - i * .24), y - i * s * .7], [x, y - s * 1.25 - i * s * .7], [x + s * (1 - i * .24), y - i * s * .7]], i === 2 ? '#f4fbff' : colour) }
      break
    case 'desert':
      b.shape(ridge(rand, w, h, h * .95, h * .08, 170), colour, true)
      for (const x of spots(5)) { const y = h * .9, s = 10 + rand() * 6; const p = new Path2D(); p.roundRect(x - s / 2, y - s * 6, s, s * 8, s); p.roundRect(x - s * 2.2, y - s * 4, s * 2, s * .9, s); p.roundRect(x - s * 2.2, y - s * 5.4, s * .9, s * 2.2, s); p.roundRect(x, y - s * 3, s * 2.3, s * .9, s); p.roundRect(x + s * 1.5, y - s * 4.6, s * .9, s * 2.2, s); b.shape(p, '#3f8f5c') }
      break
    case 'city':
      for (let x = -10; x < w; x += 90 + rand() * 60) { const t = h * (.12 + rand() * .22), bw = 74 + rand() * 50; b.shape(box(x, h - t, bw, t + 40), colour); for (let y = h - t + 14; y < h - 20; y += 24) for (let i = 10; i < bw - 12; i += 18) if (rand() < .3) b.shape(box(x + i, y, 8, 11), '#ff7bd0') }
      break
    case 'space': for (const x of spots(4)) { const y = h * (.75 + rand() * .2), s = 14 + rand() * 18; b.shape(Array.from({ length: 8 }, (_, i) => [x + Math.cos(i * .785) * s * (.75 + rand() * .4), y + Math.sin(i * .785) * s * (.75 + rand() * .4)]), '#6a5fa8') } break
    case 'sea':
      for (const x of spots(10)) { const t = h * (.12 + rand() * .24); b.shape([[x - 7, h + 20], [x - 13, h - t * .5], [x, h - t], [x + 4, h - t * .5], [x + 7, h + 20]], rand() < .5 ? '#1fa08a' : colour, true) }
      for (const x of spots(4)) { b.dot(x, h * .97, 30, '#ff7f8a'); b.dot(x + 24, h * .98, 20, '#ffb347') }
      break
    case 'candy': b.shape(ridge(rand, w, h, h * .94, h * .1, 110), colour, true); for (const x of spots(6)) { const y = h * .9; b.shape([[x - 17, y + 34], [x - 24, y], [x + 24, y], [x + 17, y + 34]], '#ffcf7a'); b.dot(x, y - 6, 24, '#ffffff'); b.dot(x, y - 28, 7, '#ff3d6e') } break
    case 'cave': b.shape(ridge(rand, w, h, h * .97, h * .14, 70), colour); break
    case 'lava': for (const x of spots(9)) { const s = 26 + rand() * 34; b.shape([[x - s, h + 20], [x - s * .2, h - s * 2.2], [x + s * .2, h - s * 1.8], [x + s, h + 20]], colour) } break
    case 'spooky':
      b.shape(ridge(rand, w, h, h * .95, h * .07, 120), colour, true)
      for (const x of spots(5)) { const y = h * .93, s = 26 + rand() * 18; b.shape([[x - 6, y + 40], [x - 3, y - s], [x - s, y - s * 2], [x - s * .9, y - s * 2.1], [x, y - s * 1.35], [x + s * .8, y - s * 2.3], [x + s * .9, y - s * 2.2], [x + 5, y - s * .9], [x + 7, y + 40]], darken(colour, .4)) }
      for (const x of spots(4)) b.shape(box(x, h * .9, 22, 44, 11), '#7f78a8')
      break
    case 'sky': for (const x of spots(4)) cloud(b, x, h * (.86 + rand() * .1), 60 + rand() * 40, colour); break
    case 'court': b.shape(box(-20, h * .82, w + 40, h * .3), colour); for (let x = 0; x < w; x += 120) b.shape(box(x + 14, h * .85, 92, 30, 5), ['#ff7a59', '#ffd25a', '#59c2ff'][(x / 120) % 3]); break
  }
}

export interface Backdrop { sky: HTMLCanvasElement; far: HTMLCanvasElement; near: HTMLCanvasElement; crisp: boolean }
const backdrops = new Map<string, Backdrop>()
// A real storm has a sun of its own, so `sun` leaves the painted one out.
export function backdrop({ style, scene, ground }: Look, sun = true): Backdrop {
  const key = `${style}|${scene}|${style === 'lcd' ? ground : ''}|${sun}`
  let found = backdrops.get(key)
  if (found) return found
  const crisp = style === 'pixel' || style === 'lcd', w = 1200, h = 600, scale = crisp ? .25 : 1
  const [top, low, a, b2] = skies[scene], rand = randomSource(scene.length * 977 + 11)
  const layer = (draw: (b: Brush, c: C) => void, solid = false) => {
    const [canvas, c] = sheet(w * scale, h * scale)
    c.scale(scale, scale)
    draw(brush(c, style, h), c)
    if (crisp) {
      const image = c.getImageData(0, 0, canvas.width, canvas.height), d = image.data, shades = lcdShades(ground).map(rgb)
      for (let i = 0; i < d.length; i += 4) {
        if (!solid) d[i + 3] = d[i + 3] > 110 ? 255 : 0
        if (style === 'lcd') {
          const x = i / 4 % canvas.width, y = i / 4 / canvas.width | 0, l = (d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) / 255, s = shades[solid ? 3 : Math.max(2, Math.min(3, Math.floor(l * 1.7 + 1.9 + ((x + y) % 2 ? .22 : 0))))]
          d[i] = s[0]; d[i + 1] = s[1]; d[i + 2] = s[2]
        } else for (let k = 0; k < 3; k++) d[i + k] = Math.round(d[i + k] / 14) * 14
      }
      c.putImageData(image, 0, 0)
    }
    return canvas
  }
  found = {
    crisp,
    sky: layer((_, c) => {
      const g = c.createLinearGradient(0, 0, 0, h)
      const [t, l] = style === 'neon' ? [darken(top, .8), darken(low, .66)] : style === 'ink' ? ['#fffdf5', lighten(low, .6)] : [top, low]
      g.addColorStop(0, t)
      g.addColorStop(1, l)
      c.fillStyle = g
      c.fillRect(0, 0, w, h)
      if (style === 'paper') for (let i = 0; i < 700; i++) { c.fillStyle = i % 2 ? '#ffffff12' : '#00000009'; c.fillRect(rand() * w, rand() * h, 1 + rand() * 30, 1) }
      if (style === 'neon') { c.strokeStyle = css(rgb(low), .2); c.lineWidth = 1.5; for (let i = 0; i < 26; i++) { c.beginPath(); c.moveTo(0, h * .55 + i * i * 1.1); c.lineTo(w, h * .55 + i * i * 1.1); c.stroke() } }
    }, true),
    far: layer(b => far(b, scene, w, h, rand, a, b2, sun)),
    near: layer(b => near(b, scene, w, h, rand, b2)),
  }
  if (backdrops.size > 12) backdrops.clear()
  backdrops.set(key, found)
  return found
}

const natural = new Set<Scene>(['meadow', 'desert', 'snow', 'sky', 'candy'])
export interface Skin { cap: string; body: string; wall: string; wallTop: string; road: string; floor: string; liquid: string; crate: string }
export function skin(look: Look, side: boolean): Skin {
  const { ground, block, scene } = look
  return {
    cap: ground, body: natural.has(scene) && scene !== 'desert' && scene !== 'candy' ? mix(ground, '#7a4a2c', .74) : scene === 'candy' ? '#f7c98b' : darken(ground, .28),
    wall: side ? block : darken(block, .22), wallTop: lighten(block, .16), floor: ground, road: luma(ground) > .5 ? mix(ground, '#4a4a5c', .74) : lighten(ground, .3),
    liquid: scene === 'lava' || scene === 'spooky' ? '#ff6a2a' : scene === 'candy' ? '#7a4a34' : scene === 'cave' || scene === 'city' ? '#6fe04a' : '#36a9f0', crate: '#c98f52',
  }
}

const tileCache = new Map<string, HTMLCanvasElement>()
export function tileArt(look: Look, side: boolean, c: string, mask: number, variant: number): HTMLCanvasElement {
  const key = `${look.style}|${look.scene}|${look.ground}|${look.block}|${side}|${c}|${mask}|${variant}`
  let found = tileCache.get(key)
  if (!found) {
    found = drawTile(look, side, c, mask, variant)
    if (tileCache.size > 1500) tileCache.clear()
    tileCache.set(key, found)
  }
  return found
}

function drawTile(look: Look, side: boolean, kind: string, mask: number, variant: number) {
  const crisp = look.style === 'pixel' || look.style === 'lcd', S = crisp ? 16 : 64, [canvas, c] = sheet(S)
  const k = skin(look, side), rand = randomSource(kind.charCodeAt(0) * 131 + mask * 17 + variant * 7919 + 3), u = S / 64
  const n = !(mask & 1), e = !(mask & 2), s = !(mask & 4), w = !(mask & 8), { style } = look, neon = style === 'neon', ink = style === 'ink', paper = style === 'paper'
  const rect = (x: number, y: number, rw: number, rh: number, colour: string) => { c.fillStyle = colour; c.fillRect(Math.round(x * u), Math.round(y * u), Math.max(1, Math.round(rw * u)), Math.max(1, Math.round(rh * u))) }
  const round = (r: number) => { const p = new Path2D(), a = r * u; p.roundRect(0, 0, S, S, crisp ? 0 : [n && w ? a : 0, n && e ? a : 0, s && e ? a : 0, s && w ? a : 0]); return p }
  const edges = (colour: string, size: number, glow = false) => {
    c.save()
    c.strokeStyle = colour
    c.lineWidth = size * u
    c.lineCap = 'round'
    if (glow) { c.shadowColor = colour; c.shadowBlur = 9 }
    c.beginPath()
    const o = size * u / 2
    if (n) { c.moveTo(0, o); c.lineTo(S, o) }
    if (e) { c.moveTo(S - o, 0); c.lineTo(S - o, S) }
    if (s) { c.moveTo(S, S - o); c.lineTo(0, S - o) }
    if (w) { c.moveTo(o, S); c.lineTo(o, 0) }
    c.stroke()
    c.restore()
  }
  const fill = (path: Path2D, from: string, to = from) => { const g = c.createLinearGradient(0, 0, 0, S); g.addColorStop(0, from); g.addColorStop(1, to); c.fillStyle = crisp ? from : g; c.fill(path) }
  const speck = (count: number, colour: string, size: number, top = 0) => { for (let i = 0; i < count; i++) rect(rand() * 58, top + rand() * (60 - top), size * (.6 + rand()), size * (.6 + rand()), colour) }
  const flat = neon || ink

  if (kind === '.') {
    if (side) return canvas
    const base = neon ? darken(k.floor, .72) : ink ? lighten(k.floor, .72) : k.floor
    c.fillStyle = base
    c.fillRect(0, 0, S, S)
    if (neon) { c.strokeStyle = css(rgb(lighten(k.floor, .3)), .22); c.lineWidth = 1; c.strokeRect(.5, .5, S - 1, S - 1) }
    else if (variant < 3) speck(3, ink ? '#1a172022' : variant % 2 ? css(rgb(lighten(k.floor, .5)), .35) : css(rgb(darken(k.floor, .5)), .16), crisp ? 5 : 5)
    else if (variant === 3 && look.scene === 'meadow' && !crisp) for (let i = 0; i < 3; i++) { const x = 12 + rand() * 40, y = 12 + rand() * 40; c.fillStyle = i ? '#ffffffcc' : '#ffe066'; c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill() }
  } else if (kind === '-') {
    if (!side) {
      const base = neon ? darken(k.road, .55) : ink ? '#d9d5cf' : k.road
      c.fillStyle = base
      c.fillRect(0, 0, S, S)
      if (!neon) speck(4, css(rgb(lighten(k.road, .5)), .16), 4)
      edges(neon ? lighten(look.block, .1) : ink ? '#1a1720' : lighten(k.road, .72), neon ? 4 : 5, neon)
    } else {
      const p = new Path2D()
      p.roundRect(0, 0, S, 20 * u, crisp ? 0 : [w ? 9 : 0, e ? 9 : 0, e ? 9 : 0, w ? 9 : 0])
      if (paper) { c.shadowColor = '#1a103055'; c.shadowBlur = 5; c.shadowOffsetY = 4 }
      if (neon) { fill(p, darken(look.block, .8)); c.shadowColor = look.block; c.shadowBlur = 10; rect(0, 0, 64, 4, lighten(look.block, .35)) }
      else { fill(p, ink ? '#ffffff' : lighten(k.wall, .22), ink ? '#ffffff' : k.wall); c.shadowColor = 'transparent'; rect(0, 0, 64, ink ? 4 : 5, ink ? '#1a1720' : lighten(k.wall, .5)); if (ink) rect(0, 16, 64, 4, '#1a1720'); else rect(0, 15, 64, 5, darken(k.wall, .2)); rect(30, 6, 3, 9, darken(k.wall, .3)) }
    }
  } else if (kind === '#' || kind === '=' || kind === 'i' || kind === 'l' || kind === 'b' || (kind === 'o' && side)) {
    const colour = kind === '#' ? side ? k.body : k.wall : kind === '=' ? k.wall : kind === 'i' ? '#bfeaff' : kind === 'l' ? '#ffd25a' : kind === 'o' ? '#ff5f7e' : k.crate
    const top = kind === '#' && side ? k.cap : lighten(colour, .24), whole = kind === 'b' || kind === 'l' || kind === 'o'
    if (kind === 'i' && !side) { c.fillStyle = neon ? '#103347' : '#cdeffd'; c.fillRect(0, 0, S, S); c.strokeStyle = '#ffffffaa'; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(10 * u, 50 * u); c.lineTo(34 * u, 18 * u); c.moveTo(34 * u, 54 * u); c.lineTo(50 * u, 32 * u); c.stroke(); return canvas }
    const path = whole ? (() => { const p = new Path2D(); p.roundRect(1.5 * u, 1.5 * u, S - 3 * u, S - 3 * u, crisp ? 0 : 9); return p })() : round(side ? 17 : 12)
    c.save()
    c.clip(path)
    if (neon) { c.fillStyle = darken(kind === '#' && side ? k.cap : colour, .74); c.fillRect(0, 0, S, S); c.strokeStyle = css(rgb(lighten(kind === '#' && side ? k.cap : colour, .2)), .2); c.lineWidth = 1; c.strokeRect(.5, .5, S, S) }
    else if (ink) {
      c.fillStyle = kind === '#' || kind === '=' ? lighten(colour, .6) : lighten(colour, .4)
      c.fillRect(0, 0, S, S)
      c.strokeStyle = '#1a172055'
      c.lineWidth = 2
      if (kind === '#') { c.beginPath(); for (let i = -1; i < 3; i++) { c.moveTo(i * 26 + variant * 4, 64); c.lineTo(i * 26 + 30 + variant * 4, 28) } c.stroke() }
    } else {
      const g = c.createLinearGradient(0, 0, 0, S)
      // Only the top row is shaded. Repeating the gradient underground reads as stripes.
      const deep = kind === '#' && side && !n
      g.addColorStop(0, lighten(colour, style === 'toy' && !(kind === '#' && side) ? .1 : 0))
      g.addColorStop(1, darken(colour, style === 'toy' ? .1 : 0))
      c.fillStyle = deep && !crisp && !paper ? darken(colour, .1) : crisp || paper ? colour : g
      c.fillRect(0, 0, S, S)
      if (kind === '#') { speck(crisp ? 5 : 4, css(rgb(darken(colour, .4)), .28), crisp ? 6 : 7, side ? 18 : 0); speck(3, css(rgb(lighten(colour, .4)), .25), 5, side ? 18 : 0) }
    }
    if (kind === '=' || (kind === '#' && !side)) {
      const line = neon ? css(rgb(lighten(colour, .3)), .55) : ink ? '#1a1720' : css(rgb(darken(colour, .5)), .5)
      if (kind === '=') { rect(0, 19, 64, 3, line); rect(0, 41, 64, 3, line); rect(20, 0, 3, 19, line); rect(46, 22, 3, 19, line); rect(14, 44, 3, 20, line); if (!flat) { rect(0, 0, 64, 2, css(rgb(lighten(colour, .6)), .4)); rect(0, 22, 64, 2, css(rgb(lighten(colour, .6)), .3)) } }
      if (!side) { const t = s ? 42 : 64; if (!flat || kind === '=') rect(0, 0, 64, t, neon ? css(rgb(colour), .12) : ink ? lighten(colour, .82) : k.wallTop); if (s && !neon) rect(0, 42, 64, 3, ink ? '#1a1720' : darken(colour, .35)); if (!flat) rect(0, 0, 64, 4, css(rgb('#ffffff'), n ? .35 : 0)) }
    }
    if (kind === '#' && side && n) {
      if (neon) rect(0, 0, 64, 5, lighten(k.cap, .5))
      else {
        const drip = [0, 5, -2, 4][variant]
        if (ink) { rect(0, 0, 64, 15, lighten(k.cap, .5)); c.strokeStyle = '#1a1720'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 16); for (let x = 0; x < 4; x++) c.quadraticCurveTo(x * 16 + 8, 24 + drip, x * 16 + 16, 16); c.stroke() }
        else if (crisp) { rect(0, 0, 64, 16, k.cap); for (let x = 0; x < 16; x += 2) if (rand() < .6) rect(x * 4, 16, 4, 4, k.cap); rect(0, 0, 64, 4, lighten(k.cap, .35)); for (let x = 0; x < 16; x += 3) rect(x * 4, 12, 4, 4, darken(k.cap, .2)) }
        else {
          c.fillStyle = darken(k.cap, .24)
          for (let x = 0; x < 4; x++) { c.beginPath(); c.arc(x * 16 + 8, 16 + drip * .4, 11 + (x + variant) % 3, 0, 7); c.fill() }
          c.fillStyle = k.cap
          for (let x = 0; x < 4; x++) { c.beginPath(); c.arc(x * 16 + 8, 12 + drip * .4, 11 + (x + variant) % 3, 0, 7); c.fill() }
          rect(0, 0, 64, 15, k.cap)
          rect(0, 0, 64, 5, lighten(k.cap, .38))
        }
      }
    }
    if (kind === 'b') {
      const line = neon ? lighten(colour, .4) : ink ? '#1a1720' : darken(colour, .38)
      c.strokeStyle = line; c.lineWidth = 6 * u; c.strokeRect(5 * u, 5 * u, S - 10 * u, S - 10 * u)
      c.lineWidth = 5 * u; c.beginPath(); c.moveTo(9 * u, 9 * u); c.lineTo(55 * u, 55 * u); c.moveTo(55 * u, 9 * u); c.lineTo(9 * u, 55 * u); c.stroke()
      if (!flat) rect(4, 3, 56, 4, lighten(colour, .4))
    }
    if (kind === 'l') { c.fillStyle = ink ? '#1a1720' : '#8a5a10'; c.beginPath(); c.arc(32 * u, 27 * u, 8 * u, 0, 7); c.fill(); rect(28, 28, 8, 20, ink ? '#1a1720' : '#8a5a10') }
    if (kind === 'o') { const up = '#ffffffd0'; c.strokeStyle = up; c.lineWidth = 6 * u; c.lineCap = 'round'; for (const y of [22, 40]) { c.beginPath(); c.moveTo(16 * u, (y + 10) * u); c.lineTo(32 * u, (y - 4) * u); c.lineTo(48 * u, (y + 10) * u); c.stroke() } }
    if (kind === 'i') { c.strokeStyle = '#ffffffcc'; c.lineWidth = 4 * u; c.beginPath(); c.moveTo(12 * u, 44 * u); c.lineTo(34 * u, 16 * u); c.moveTo(30 * u, 52 * u); c.lineTo(50 * u, 26 * u); c.stroke() }
    c.restore()
    if (whole) { if (neon || ink) { c.strokeStyle = neon ? lighten(colour, .4) : '#1a1720'; c.lineWidth = (neon ? 3 : 4) * u; if (neon) { c.shadowColor = colour; c.shadowBlur = 10 } c.stroke(path) } }
    else if (neon) edges(lighten(kind === '#' && side ? k.cap : colour, .4), 4, true)
    else if (ink) edges('#1a1720', 5)
    else if (crisp) edges(style === 'lcd' ? '#101010' : darken(colour, .62), 4)
    else if (paper) edges(lighten(top, .4), 2.5)
  } else if (kind === '^') {
    const tip = neon ? '#ff4d6d' : ink ? '#1a1720' : '#dfe7f5', low = neon ? '#4a0d1e' : '#8c97b5', up = side
    for (let i = 0; i < 4; i++) {
      c.beginPath()
      if (up) { c.moveTo(i * 16 * u, S); c.lineTo((i * 16 + 8) * u, 20 * u); c.lineTo((i * 16 + 16) * u, S) }
      else { const x = (i % 2) * 32 + 16, y = (i >> 1) * 32 + 20; c.moveTo((x - 11) * u, (y + 9) * u); c.lineTo(x * u, (y - 15) * u); c.lineTo((x + 11) * u, (y + 9) * u) }
      c.closePath()
      if (neon) { c.shadowColor = tip; c.shadowBlur = 9 }
      const g = c.createLinearGradient(0, 16 * u, 0, S)
      g.addColorStop(0, neon ? low : tip)
      g.addColorStop(1, low)
      c.fillStyle = ink ? '#ffffff' : g
      c.fill()
      if (neon || ink) { c.strokeStyle = tip; c.lineWidth = 3; c.stroke() }
    }
  } else if (kind === '~') {
    c.fillStyle = neon ? darken(k.liquid, .55) : ink ? lighten(k.liquid, .5) : k.liquid
    c.fillRect(0, side && n ? 10 * u : 0, S, S)
    if (side && n) { c.fillStyle = lighten(k.liquid, .5); for (let i = 0; i < 4; i++) { c.beginPath(); c.arc((i * 16 + 8) * u, 14 * u, 8 * u, Math.PI, 0); c.fill() } }
    c.strokeStyle = css(rgb(lighten(k.liquid, .6)), .5); c.lineWidth = 3 * u
    for (let i = 0; i < 2; i++) { const y = (24 + i * 24 + variant * 3) * u, x = (6 + rand() * 24) * u; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 8 * u, y - 6 * u, x + 16 * u, y); c.quadraticCurveTo(x + 22 * u, y + 5 * u, x + 28 * u, y); c.stroke() }
  } else if (kind === 'h') {
    const colour = neon ? '#ffd25a' : ink ? '#1a1720' : darken(k.crate, .1)
    for (const x of [12, 46]) rect(x, 0, 7, 64, colour)
    for (const y of [10, 31, 52]) { rect(12, y, 41, 7, lighten(colour, ink ? 0 : .2)) }
  } else if (kind === 'o') {
    c.fillStyle = neon ? '#2a1250' : '#ff9f1c'
    c.fillRect(0, 0, S, S)
    c.strokeStyle = neon ? '#d08bff' : '#fff6c9'; c.lineWidth = 7 * u; c.lineJoin = 'round'
    for (const y of [14, 34]) { c.beginPath(); c.moveTo(14 * u, (y + 14) * u); c.lineTo(32 * u, y * u); c.lineTo(50 * u, (y + 14) * u); c.stroke() }
  } else if (kind === '*') decor(c, look, side, variant, S, u)
  if (style === 'lcd') {
    const image = c.getImageData(0, 0, S, S), d = image.data, shades = lcdShades(look.ground).map(rgb)
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 40) {
      const x = i / 4 % S, y = i / 4 / S | 0, l = (d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) / 255
      const at = kind === '.' ? 3 : Math.max(0, Math.min(3, Math.floor(l * 3.3 + ((x + y) % 2 ? .28 : -.12)))), shade = shades[at]
      d[i] = shade[0]; d[i + 1] = shade[1]; d[i + 2] = shade[2]; d[i + 3] = 255
    }
    c.putImageData(image, 0, 0)
  }
  return canvas
}

let lastFloor: { key: string; canvas: HTMLCanvasElement } | null = null
export function floorArt(doc: Creation, cells: string[]): HTMLCanvasElement {
  const { look, w, h } = doc, crisp = look.style === 'pixel' || look.style === 'lcd', key = `${look.style}|${look.scene}|${look.ground}|${look.block}|${w}|${cells.join('')}`
  if (lastFloor?.key === key) return lastFloor.canvas
  const px = Math.min(crisp ? 16 : 40, Math.floor(4096 / Math.max(w, h))), [canvas, c] = sheet(w * px, h * px), at = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h ? '#' : cells[y * w + x]
  c.imageSmoothingEnabled = !crisp
  const lay = (to: C, tile: string, x: number, y: number, mask: number) => to.drawImage(tileArt(look, false, tile, mask, ((x * 7 + y * 13) ^ (x * y)) % (tile === '.' ? 9 : 4)), x * px, y * px, px + .5, px + .5)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) lay(c, '.', x, y, 15)
  for (const tile of ['~', '-']) {
    if (!cells.includes(tile)) continue
    const wet = (x: number, y: number) => { const t = at(Math.max(0, Math.min(w - 1, x)), Math.max(0, Math.min(h - 1, y))); return t === tile || (tile === '-' && t === 'o') ? 1 : 0 }
    if (crisp) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) === tile) lay(c, tile, x, y, wet(x, y - 1) | wet(x + 1, y) * 2 | wet(x, y + 1) * 4 | wet(x - 1, y) * 8); continue }
    const n = Math.min(14, px), [mask, m] = sheet(w * n, h * n), [edge, e] = sheet(w * n, h * n), area = m.createImageData(mask.width, mask.height), rim = e.createImageData(mask.width, mask.height)
    const shore = rgb(look.style === 'neon' ? lighten(look.block, .15) : look.style === 'ink' ? '#1a1720' : tile === '-' ? lighten(skin(look, false).road, .72) : lighten(skin(look, false).liquid, .72))
    for (let py = 0; py < mask.height; py++) for (let x2 = 0; x2 < mask.width; x2++) {
      const fx = (x2 + .5) / n - .5, fy = (py + .5) / n - .5, ix = Math.floor(fx), iy = Math.floor(fy)
      let v = 0, total = 0
      for (let gy = -1; gy <= 2; gy++) for (let gx = -1; gx <= 2; gx++) { const d = Math.hypot(ix + gx - fx, iy + gy - fy); if (d < 1.6) { const k = (1.6 - d) ** 2; total += k; v += wet(ix + gx, iy + gy) * k } }
      v /= total
      const i = (py * mask.width + x2) * 4
      area.data[i + 3] = Math.max(0, Math.min(1, (v - .44) * 9)) * 255
      rim.data[i] = shore[0]; rim.data[i + 1] = shore[1]; rim.data[i + 2] = shore[2]
      rim.data[i + 3] = Math.max(0, 1 - Math.abs(v - .53) * 11) * 255
    }
    m.putImageData(area, 0, 0)
    e.putImageData(rim, 0, 0)
    const [layer, l] = sheet(canvas.width, canvas.height)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) lay(l, tile, x, y, 15)
    l.globalCompositeOperation = 'destination-in'
    l.drawImage(mask, 0, 0, canvas.width, canvas.height)
    c.drawImage(layer, 0, 0)
    c.drawImage(edge, 0, 0, canvas.width, canvas.height)
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y) === 'i' || at(x, y) === 'o') lay(c, at(x, y), x, y, 0)
  lastFloor = { key, canvas }
  return canvas
}

function decor(c: C, look: Look, side: boolean, variant: number, S: number, u: number) {
  const b = brush(c, look.style === 'pixel' || look.style === 'lcd' ? 'pixel' : look.style, S), { scene } = look
  c.save()
  c.scale(u, u)
  if (!side) { c.fillStyle = '#0a0a2022'; c.beginPath(); c.ellipse(32, 54, 21, 7, 0, 0, 7); c.fill() }
  const tone = scene === 'snow' ? '#5c8f8a' : scene === 'candy' ? '#ff7ab8' : scene === 'spooky' ? '#5b4a7f' : scene === 'lava' ? '#6b2a2a' : scene === 'space' ? '#7a6fd0' : scene === 'cave' ? '#56c8e8' : scene === 'city' ? '#39d0c8' : '#3fae5a'
  if (scene === 'desert') { b.shape(box(26, 16, 13, 46, 6), '#3f9a63'); b.shape(box(10, 26, 9, 18, 4), '#3f9a63'); b.shape(box(10, 38, 20, 8, 4), '#3f9a63'); b.shape(box(46, 20, 9, 18, 4), '#3f9a63'); b.shape(box(36, 32, 18, 8, 4), '#3f9a63') }
  else if (scene === 'cave' || scene === 'space') { b.shape([[14, 62], [22, 26], [32, 62]], tone); b.shape([[26, 62], [38, 12], [50, 62]], lighten(tone, .3)); b.shape([[42, 62], [52, 36], [58, 62]], tone) }
  else if (scene === 'snow') for (let i = 0; i < 3; i++) b.shape([[32 - 22 + i * 5, 58 - i * 15], [32, 30 - i * 13], [32 + 22 - i * 5, 58 - i * 15]], i === 2 ? '#f2faff' : tone)
  else if (scene === 'spooky') { b.shape(box(18, 24, 28, 38, 14), '#8b86ad'); b.shape(box(29, 32, 6, 18, 1), '#4d4770'); b.shape(box(24, 37, 16, 6, 1), '#4d4770') }
  else if (scene === 'city') { b.shape(box(28, 14, 7, 48, 3), '#4b4f7a'); b.dot(32, 13, 10, '#ffe08a'); b.glow(32, 13, 30, '#ffe08a77') }
  else if (scene === 'court') { b.shape(box(20, 38, 24, 24, 4), '#d97b4a'); b.dot(32, 26, 16, tone); b.dot(22, 32, 9, lighten(tone, .15)) }
  else if (variant % 2) { b.dot(20, 48, 14, tone); b.dot(42, 46, 16, tone); b.dot(31, 36, 16, lighten(tone, .14)); if (scene !== 'lava') for (const [x, y] of [[24, 40], [40, 42], [33, 30]]) b.dot(x, y, 3.4, scene === 'candy' ? '#ffffff' : '#ff6f91') }
  else { for (const [x, h, tilt] of [[18, 26, -7], [28, 38, -2], [38, 34, 4], [47, 24, 8]]) b.shape([[x - 4, 62], [x + tilt, 62 - h], [x + 4, 62]], tone); b.dot(28, 24, 7, scene === 'candy' ? '#ffffff' : '#ffd23f'); b.dot(28, 24, 3, '#ff8f3c') }
  c.restore()
}
