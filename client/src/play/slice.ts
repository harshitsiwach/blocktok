import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Popups } from '../maker/flat.ts'
import { Career, type Mission } from './career.ts'
import { clamp, ease, lerp, newHud, pick, type Build, type Engine } from './engine.ts'

type Ctx = CanvasRenderingContext2D
type Parts = [skin: number[], flesh: number[], extra: number[]]
type Treat = 'freeze' | 'frenzy' | 'double'
type Name = 'melon' | 'orange' | 'lemon' | 'kiwi' | 'apple' | 'dragon' | 'berry' | 'maki' | 'coco' | 'bomb' | Treat
interface Food { size: number; juice: number; gloss: number; profile: (t: number, a: number) => [r: number, y: number]; skin: (c: Ctx) => void; flesh: (c: Ctx) => void; extra?: () => T.BufferGeometry[]; leaf?: number }
interface Thing { name: Name; mesh: T.Mesh; parts: Parts; r: number; x: number; y: number; vx: number; vy: number; axis: T.Vector3; spin: number; depth: number; safe: number; halo?: T.Sprite; giant?: { hits: number; need: number; time: number; last: number }; gold?: boolean; cracked?: boolean; paint: T.Material[] }
interface Splat { mesh: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>; age: number; size: number }

const TAU = Math.PI * 2, G = 11.5, FOV = 42, INK = '#22130f'
const treats: Treat[] = ['freeze', 'frenzy', 'double']
const foods: Name[] = ['melon', 'orange', 'lemon', 'kiwi', 'apple', 'dragon', 'berry', 'maki']
const plural: Partial<Record<Name, string>> = { melon: 'watermelons', orange: 'oranges', lemon: 'lemons', kiwi: 'kiwis', apple: 'apples', dragon: 'dragon fruits', berry: 'strawberries', maki: 'maki rolls' }
// Blade edge and shine, one for every level.
const blades = [['#22130f', '#fff6e2'], ['#c92a2a', '#ffe9a8'], ['#1d3563', '#a8ecff'], ['#0c5a45', '#b9ffdc'], ['#5a1f8f', '#ffc1f6'], ['#a34a12', '#fff2ac'], ['#101010', '#ff4d6d']] as const
// Morning, late afternoon, and a festival night: the paper takes on the colour of the hour.
const hours: [name: string, note: string, tint: number][] = [['Morning market', '', 0xffffff], ['Golden hour', 'Coconuts take two cuts', 0xffcf9a], ['Lantern night', 'The last orders', 0x8f97d6]]
const missions: Mission[] = [
  { id: 'fruit', text: n => `Slice ${n} foods`, start: 60, step: 60, keep: true }, { id: 'orders', text: n => `Fill ${n} orders`, start: 3, step: 3, keep: true }, { id: 'swing', text: n => `Slice ${n} in one swing`, start: 4, step: 1, most: 8 },
  { id: 'perfect', text: n => `Cut ${n} exactly in half`, start: 12, step: 14, keep: true }, { id: 'gold', text: n => `Find ${n} golden ${n === 1 ? 'food' : 'foods'}`, start: 2, step: 2, keep: true }, { id: 'score', text: n => `Score ${n.toLocaleString('en-US')}`, start: 3000, step: 1500 },
  { id: 'coco', text: n => `Open ${n} coconuts`, start: 5, step: 5, keep: true }, { id: 'clean', text: n => `Finish ${n} ${n === 1 ? 'round' : 'rounds'} without a bomb`, start: 1, step: 1, keep: true }, { id: 'giant', text: n => `Hit giants ${n} times`, start: 40, step: 40, keep: true },
]
const canvasOf = (w: number, h: number, draw: (c: Ctx) => void) => { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; draw(canvas.getContext('2d')!); return canvas }
const fill = (c: Ctx, colour: string | CanvasGradient) => { c.fillStyle = colour; c.fillRect(0, 0, c.canvas.width, c.canvas.height) }
const dots = (c: Ctx, n: number, colour: string, size: number) => { c.fillStyle = colour; for (let i = 0; i < n; i++) { c.beginPath(); c.arc(Math.random() * 256, Math.random() * 128, size * (.5 + Math.random()), 0, TAU); c.fill() } }
const disc = (c: Ctx, r: number, colour: string | CanvasGradient) => { c.fillStyle = colour; c.beginPath(); c.arc(128, 128, r * 128, 0, TAU); c.fill() }
const radial = (c: Ctx, stops: [number, string][]) => { const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); for (const [at, colour] of stops) g.addColorStop(at, colour); return g }
const seeds = (c: Ctx, n: number, at: number, colour: string, w: number, h: number) => { c.fillStyle = colour; for (let i = 0; i < n; i++) { const a = i / n * TAU + (i % 2) * .1, r = (at + (i % 3) * .07) * 128; c.save(); c.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); c.rotate(a + Math.PI / 2); c.beginPath(); c.ellipse(0, 0, w, h, 0, 0, TAU); c.fill(); c.restore() } }
const citrus = (rim: string, flesh: string, deep: string) => (c: Ctx) => {
  fill(c, rim)
  disc(c, .94, '#fff7e2')
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * TAU, g = radial(c, [[.1, flesh], [1, deep]])
    c.fillStyle = g
    c.beginPath()
    c.moveTo(128 + Math.cos(a) * 12, 128 + Math.sin(a) * 12)
    c.arc(128, 128, 110, a - .27, a + .27)
    c.closePath()
    c.fill()
    c.strokeStyle = '#ffffff66'
    c.lineWidth = 2
    for (const k of [-.12, 0, .12]) { c.beginPath(); c.moveTo(128 + Math.cos(a + k) * 40, 128 + Math.sin(a + k) * 40); c.lineTo(128 + Math.cos(a + k) * 92, 128 + Math.sin(a + k) * 92); c.stroke() }
  }
  disc(c, .08, '#fff7e2')
}
const ball = (w: number, h: number) => (_t: number, a: number): [number, number] => [Math.sin(a) * w, -Math.cos(a) * h]
const leafy = (n: number, y: number, long: number, wide: number, droop: number) => () => Array.from({ length: n }, (_, i) => new T.ConeGeometry(wide, long, 4).scale(1, 1, .3).translate(0, long / 2, 0).rotateX(Math.PI / 2 + droop).rotateY(i / n * TAU).translate(0, y, 0))
const larder: Record<Name, Food> = {
  melon: {
    size: .84, juice: 0xff3148, gloss: .3, profile: ball(1, 1.16), flesh: c => { fill(c, '#1f6b30'); disc(c, .96, '#e7f6cf'); disc(c, .89, radial(c, [[0, '#ff6470'], [.8, '#ff2c44'], [1, '#ff8f93']])); seeds(c, 18, .5, '#23121a', 4, 8) },
    skin: c => { fill(c, '#46b04a'); c.lineJoin = 'round'; for (let i = 0; i < 9; i++) { c.strokeStyle = i % 2 ? '#1b6b34' : '#14552a'; c.lineWidth = 9 + i % 3 * 3; c.beginPath(); for (let y = -4; y <= 132; y += 11) c.lineTo(i * 28.5 + 10 + Math.sin(y * .6 + i) * 4.5, y); c.stroke() } },
  },
  orange: { size: .62, juice: 0xff8f12, gloss: .42, profile: ball(1, .95), leaf: 0x3f9b46, extra: leafy(5, .92, .26, .1, -.1), flesh: citrus('#ff8a0f', '#ffc04a', '#ff9413'), skin: c => { fill(c, '#ff9417'); dots(c, 420, '#ef7a0466', 1.6); dots(c, 120, '#ffc06a88', 1.2) } },
  lemon: { size: .56, juice: 0xffdf26, gloss: .38, profile: (_t, a) => [Math.sin(a) * .86, -Math.cos(a) * (1.02 + .26 * Math.abs(Math.cos(a)) ** 9)], flesh: citrus('#ffd21c', '#fff39a', '#ffe13d'), skin: c => { fill(c, '#ffdb1f'); dots(c, 360, '#e8b80666', 1.5) } },
  kiwi: {
    size: .54, juice: 0x86d32c, gloss: .8, profile: ball(.9, 1.08), skin: c => { fill(c, '#8b6230'); for (let i = 0; i < 1500; i++) { c.strokeStyle = i % 2 ? '#a87d44' : '#6d4a20'; c.beginPath(); const x = Math.random() * 256, y = Math.random() * 128; c.moveTo(x, y); c.lineTo(x + 2, y + 5); c.stroke() } },
    flesh: c => { fill(c, '#7b5527'); disc(c, .95, radial(c, [[0, '#eef7b8'], [.3, '#b8e04e'], [.75, '#7cc51f'], [1, '#9ad63d']])); c.strokeStyle = '#e4f5a455'; c.lineWidth = 3; for (let i = 0; i < 26; i++) { const n = i / 26 * TAU; c.beginPath(); c.moveTo(128 + Math.cos(n) * 38, 128 + Math.sin(n) * 38); c.lineTo(128 + Math.cos(n) * 112, 128 + Math.sin(n) * 112); c.stroke() } seeds(c, 30, .4, '#1d1a10', 2.6, 5.4); disc(c, .2, '#fbfbdf') },
  },
  apple: {
    size: .64, juice: 0xffc94d, gloss: .2, profile: (t, a) => [Math.sin(a) * (1 + .07 * Math.sin(a * 2 - 1)), -Math.cos(a) * .94 - .3 * Math.exp(-(((1 - t) / .13) ** 2)) + .14 * Math.exp(-((t / .1) ** 2))], leaf: 0x4a8f3c, extra: () => [new T.CylinderGeometry(.045, .03, .46, 6).translate(.02, .8, 0), new T.ConeGeometry(.15, .5, 4).scale(1, 1, .25).rotateZ(-1).translate(.28, .98, 0)],
    skin: c => { const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#ffcf4a'); g.addColorStop(.24, '#f0392f'); g.addColorStop(1, '#c3152b'); fill(c, g); for (let i = 0; i < 90; i++) { c.fillStyle = '#ffd98a3d'; c.fillRect(Math.random() * 256, Math.random() * 70, 1.6, 12 + Math.random() * 34) } },
    flesh: c => { fill(c, '#d42235'); disc(c, .95, radial(c, [[0, '#fff8dc'], [.8, '#fff1c4'], [1, '#ffe7a0']])); disc(c, .26, '#f5e3a6'); seeds(c, 5, .13, '#5a2f14', 5, 10) },
  },
  dragon: {
    size: .68, juice: 0xff4d9d, gloss: .45, profile: ball(.88, 1.1), leaf: 0x9fd24a, extra: () => [...leafy(6, .72, .5, .17, -.85)(), ...leafy(6, .06, .42, .16, -.7)(), ...leafy(5, -.5, .36, .14, -.55)()],
    skin: c => { fill(c, '#ff2f86'); dots(c, 90, '#ff7ab577', 5); dots(c, 26, '#c5e06a88', 3) }, flesh: c => { fill(c, '#ff2f86'); disc(c, .93, '#ff9cc6'); disc(c, .88, '#fffafd'); for (let i = 0; i < 150; i++) { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 104; c.fillStyle = '#221622'; c.beginPath(); c.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 2.6, 0, TAU); c.fill() } },
  },
  berry: {
    size: .56, juice: 0xff1f3d, gloss: .28, profile: (t, a) => [Math.sin(a) ** .8 * lerp(.45, 1, t), -Math.cos(a) * 1.12], leaf: 0x3fa045, extra: leafy(7, .98, .55, .17, .28),
    skin: c => { fill(c, '#f5203c'); for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) { c.fillStyle = '#ffdc7a'; c.beginPath(); c.ellipse(x * 16 + (y % 2) * 8, 10 + y * 13.5, 1.6, 3.4, 0, 0, TAU); c.fill() } },
    flesh: c => { fill(c, '#e3142f'); disc(c, .94, radial(c, [[0, '#fff0ee'], [.35, '#ffb3b0'], [.75, '#ff4a58'], [1, '#ff2c42']])); c.strokeStyle = '#ffd6d2aa'; c.lineWidth = 2; for (let i = 0; i < 30; i++) { const n = i / 30 * TAU; c.beginPath(); c.moveTo(128 + Math.cos(n) * 40, 128 + Math.sin(n) * 40); c.lineTo(128 + Math.cos(n) * 108, 128 + Math.sin(n) * 108); c.stroke() } },
  },
  maki: {
    size: .7, juice: 0xff8a62, gloss: .6, profile: t => t < .3 ? [t / .3 * .92, -.62] : t > .7 ? [(1 - t) / .3 * .92, .62] : [.92 + Math.sin((t - .3) / .4 * Math.PI) * .03, lerp(-.62, .62, (t - .3) / .4)],
    skin: c => { fill(c, '#16241d'); dots(c, 260, '#2d463a', 2); for (const [from, to, colour] of [[0, .13, '#ff8a5e'], [.13, .16, '#7cc34a'], [.16, .285, '#fffdf6']] as const) { c.fillStyle = colour; c.fillRect(0, from * 128, 256, (to - from) * 128 + 1); c.fillRect(0, (1 - to) * 128, 256, (to - from) * 128 + 1) } },
    flesh: c => { fill(c, '#16241d'); disc(c, .92, '#fffdf6'); for (let i = 0; i < 170; i++) { const a = Math.random() * TAU, r = 56 + Math.random() * 56; c.save(); c.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); c.rotate(Math.random() * 6); c.fillStyle = i % 2 ? '#ffffff' : '#e9e2d0'; c.beginPath(); c.ellipse(0, 0, 7, 3.4, 0, 0, TAU); c.fill(); c.restore() } disc(c, .42, '#ff8a5e'); c.strokeStyle = '#ffd2bd'; c.lineWidth = 4; for (const y of [-26, -6, 14, 34]) { c.beginPath(); c.moveTo(86, 128 + y); c.quadraticCurveTo(128, 112 + y, 170, 128 + y); c.stroke() } c.fillStyle = '#7cc34a'; c.fillRect(84, 74, 88, 18) },
  },
  coco: {
    size: .66, juice: 0xf3f0e6, gloss: .85, profile: (t, a) => [Math.sin(a) * .98, -Math.cos(a) * 1.02 - .1 * Math.exp(-(((1 - t) / .1) ** 2))], leaf: 0x8b6236, extra: () => [new T.ConeGeometry(.22, .34, 7).translate(0, 1.16, 0)],
    skin: c => { fill(c, '#6d4424'); for (let i = 0; i < 1300; i++) { c.strokeStyle = ['#8c5c33', '#4d2f18', '#a9794a'][i % 3]; c.lineWidth = 1.4; c.beginPath(); const x = Math.random() * 256, y = Math.random() * 128; c.moveTo(x, y); c.lineTo(x + (Math.random() - .5) * 5, y + 6 + Math.random() * 15); c.stroke() } c.fillStyle = '#2a170c'; for (const [x, y] of [[104, 116], [128, 121], [152, 116]]) { c.beginPath(); c.arc(x, y, 5, 0, TAU); c.fill() } },
    flesh: c => { fill(c, '#4d2f18'); disc(c, .94, '#8a5a30'); disc(c, .86, radial(c, [[0, '#e8efef'], [.55, '#ffffff'], [1, '#fffaf0']])); disc(c, .5, '#dfeaf0'); disc(c, .47, radial(c, [[0, '#f4fbff'], [1, '#d5e5ee']])) },
  },
  bomb: { size: .66, juice: 0x2a2030, gloss: .22, profile: ball(1, 1), leaf: 0xc9a06a, extra: () => [new T.CylinderGeometry(.24, .28, .24, 10).translate(0, 1.02, 0), new T.TorusGeometry(.26, .05, 6, 12, 2.4).rotateZ(.5).translate(-.22, 1.2, 0)], skin: c => { fill(c, '#1c1622'); c.fillStyle = '#e2342c'; c.fillRect(0, 54, 256, 20); c.font = '900 30px sans-serif'; c.fillStyle = '#ffd23f'; for (const x of [20, 84, 148, 212]) c.fillText('!', x, 75) }, flesh: c => fill(c, '#2a2030') },
  freeze: { size: .66, juice: 0x7fe3ff, gloss: .1, profile: ball(.96, 1), skin: c => { fill(c, '#8fe4ff'); dots(c, 90, '#ffffffbb', 4); c.strokeStyle = '#ffffff'; c.lineWidth = 4; for (const x of [42, 128, 214]) for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI; c.beginPath(); c.moveTo(x - Math.cos(a) * 24, 64 - Math.sin(a) * 24); c.lineTo(x + Math.cos(a) * 24, 64 + Math.sin(a) * 24); c.stroke() } }, flesh: c => { fill(c, '#5fcff5'); disc(c, .92, radial(c, [[0, '#ffffff'], [1, '#a5ecff']])) } },
  frenzy: { size: .66, juice: 0xffb51f, gloss: .12, profile: (t, a) => [Math.sin(a) * (1 + .06 * Math.sin(a * 2)), -Math.cos(a) * .95 - .26 * Math.exp(-(((1 - t) / .13) ** 2))], leaf: 0x3fa045, extra: () => [new T.ConeGeometry(.18, .6, 4).scale(1, 1, .25).rotateZ(-.9).translate(.26, .98, 0)], skin: c => { fill(c, '#ffbf2b'); dots(c, 120, '#fff0a8aa', 4); dots(c, 60, '#ff8f1caa', 5) }, flesh: c => { fill(c, '#ff9f1c'); disc(c, .92, radial(c, [[0, '#fffbe0'], [1, '#ffd84d']])) } },
  double: { size: .66, juice: 0xb06bff, gloss: .16, profile: ball(1, .96), skin: c => { fill(c, '#8b45e8'); c.font = '900 54px sans-serif'; c.fillStyle = '#ffe27a'; for (const x of [6, 92, 178]) c.fillText('x2', x, 84) }, flesh: c => { fill(c, '#6f2fca'); disc(c, .92, radial(c, [[0, '#f4e6ff'], [1, '#c795ff']])) } },
}

// Eight numbers per corner: position, normal and texture coordinates.
const pour = (into: number[], g: T.BufferGeometry, scale: number) => {
  const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, n = flat.attributes.normal
  for (let i = 0; i < p.count; i++) into.push(p.getX(i) * scale, p.getY(i) * scale, p.getZ(i) * scale, n.getX(i), n.getY(i), n.getZ(i), 0, 0)
}
function carve({ profile, extra }: Food, r: number): Parts {
  const around = 28, up = 20, skin: number[] = [], extras: number[] = []
  const corner = (i: number, k: number) => {
    const t = i / up, at = (x: number) => { const c = clamp(x, 0, 1); return profile(c, c * Math.PI) }, [w, y] = at(t), [w0, y0] = at(t - .012), [w1, y1] = at(t + .012), size = Math.hypot(w1 - w0, y1 - y0) || 1, a = k / around * TAU, pole = t < .001 ? -1 : t > .999 ? 1 : 0
    const nr = pole ? 0 : (y1 - y0) / size, ny = pole || -(w1 - w0) / size
    return [Math.cos(a) * w * r, y * r, Math.sin(a) * w * r, Math.cos(a) * nr, ny, Math.sin(a) * nr, k / around, t]
  }
  for (let i = 0; i < up; i++) for (let k = 0; k < around; k++) { const a = corner(i, k), b = corner(i, k + 1), c = corner(i + 1, k + 1), d = corner(i + 1, k); if (i) skin.push(...a, ...c, ...b); if (i < up - 1) skin.push(...a, ...d, ...c) ; if (!i) skin.push(...a, ...d, ...c) }
  for (const g of extra?.() ?? []) pour(extras, g, r)
  return [skin, [], extras]
}
function shape([skin, flesh, extra]: Parts) {
  const all = [...skin, ...flesh, ...extra], n = all.length / 8, p = new Float32Array(n * 3), m = new Float32Array(n * 3), u = new Float32Array(n * 2), g = new T.BufferGeometry()
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { p[i * 3 + k] = all[i * 8 + k]; m[i * 3 + k] = all[i * 8 + 3 + k] } u[i * 2] = all[i * 8 + 6]; u[i * 2 + 1] = all[i * 8 + 7] }
  g.setAttribute('position', new T.BufferAttribute(p, 3))
  g.setAttribute('normal', new T.BufferAttribute(m, 3))
  g.setAttribute('uv', new T.BufferAttribute(u, 2))
  g.addGroup(0, skin.length / 8, 0)
  g.addGroup(skin.length / 8, flesh.length / 8, 1)
  g.addGroup((skin.length + flesh.length) / 8, extra.length / 8, 2)
  return g
}
// A true plane cut. Works on whole food and on pieces that were already cut, so halves can be sliced again.
function split(parts: Parts, n: T.Vector3, d: number): [Parts, Parts] {
  const front: Parts = [[], [], []], back: Parts = [[], [], []], rim: T.Vector3[] = []
  parts.forEach((data, m) => {
    for (let i = 0; i < data.length; i += 24) {
      const v = [data.slice(i, i + 8), data.slice(i + 8, i + 16), data.slice(i + 16, i + 24)], h = v.map(p => p[0] * n.x + p[1] * n.y + p[2] * n.z - d), up: number[][] = [], down: number[][] = []
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3
        ;(h[k] >= 0 ? up : down).push(v[k])
        if (h[k] >= 0 === h[j] >= 0) continue
        const t = h[k] / (h[k] - h[j]), p = v[k].map((x, q) => x + (v[j][q] - x) * t)
        up.push(p)
        down.push(p)
        if (m < 2) rim.push(new T.Vector3(p[0], p[1], p[2]))
      }
      for (let k = 1; k < up.length - 1; k++) front[m].push(...up[0], ...up[k], ...up[k + 1])
      for (let k = 1; k < down.length - 1; k++) back[m].push(...down[0], ...down[k], ...down[k + 1])
    }
  })
  if (rim.length < 3) return [front, back]
  const middle = rim.reduce((a, p) => a.add(p), new T.Vector3()).divideScalar(rim.length), a = new T.Vector3(Math.abs(n.x) < .8 ? 1 : 0, Math.abs(n.x) < .8 ? 0 : 1, 0).cross(n).normalize(), b = new T.Vector3().crossVectors(n, a), q = new T.Vector3()
  const ring = rim.map(p => ({ p, a: Math.atan2(q.subVectors(p, middle).dot(b), q.dot(a)) })).sort((x, y) => x.a - y.a), point = ({ p, a: turn }: { p: T.Vector3; a: number }, way: number) => [p.x, p.y, p.z, n.x * way, n.y * way, n.z * way, .5 + Math.cos(turn) * .497, .5 + Math.sin(turn) * .497]
  const heart = (way: number) => [middle.x, middle.y, middle.z, n.x * way, n.y * way, n.z * way, .5, .5]
  ring.forEach((one, i) => { const two = ring[(i + 1) % ring.length]; back[1].push(...heart(1), ...point(one, 1), ...point(two, 1)); front[1].push(...heart(-1), ...point(two, -1), ...point(one, -1)) })
  return [front, back]
}

function scenery() {
  const w = 1800, h = 1200, cloud = (c: Ctx, x: number, y: number, s: number) => { for (const [dx, dy, l] of [[0, 0, 3.4], [-1.1, .5, 3], [.9, 1, 3.8], [-.4, 1.5, 2.2]]) { c.fillStyle = '#fff7e4'; c.strokeStyle = '#d8ac5e'; c.lineWidth = 3; c.beginPath(); c.roundRect(x + (dx - l / 2) * s, y + dy * s, l * s, s * .46, s * .23); c.fill(); c.stroke() } }
  return canvasOf(w, h, c => {
    fill(c, '#f3e2bf')
    let g = c.createRadialGradient(900, 520, 100, 900, 560, 1050)
    g.addColorStop(0, '#fdf3dc'); g.addColorStop(.6, '#f5e4c044'); g.addColorStop(1, '#d9b67c')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 1700; i++) { c.strokeStyle = i % 3 ? '#a77d4117' : '#ffffff55'; c.beginPath(); const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6; c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18, x + Math.cos(a + .6) * 34, y + Math.sin(a + .6) * 34); c.stroke() }
    g = c.createLinearGradient(0, 160, 0, 860)
    g.addColorStop(0, '#ee5238'); g.addColorStop(1, '#d5362c')
    c.fillStyle = g
    c.beginPath(); c.arc(900, 500, 330, 0, TAU); c.fill()
    c.strokeStyle = '#d5362c66'; c.lineWidth = 4
    c.beginPath(); c.arc(900, 500, 356, 0, TAU); c.stroke()
    for (const [x, top, wide, colour, snow] of [[1280, 640, 620, '#8ea9b8', false], [420, 610, 640, '#7d9bb0', false], [860, 560, 900, '#38527c', true]] as const) {
      const base = 1010, side = (k: number) => x + k * wide / 2
      c.fillStyle = colour
      c.beginPath(); c.moveTo(side(-1), base); c.quadraticCurveTo(side(-.28), base - 60, x - 46, top); c.lineTo(x - 14, top + 14); c.lineTo(x + 12, top - 2); c.lineTo(x + 46, top + 4); c.quadraticCurveTo(side(.28), base - 60, side(1), base); c.fill()
      if (snow) { c.fillStyle = '#fff8ea'; c.beginPath(); c.moveTo(x - 46, top); c.lineTo(x - 14, top + 14); c.lineTo(x + 12, top - 2); c.lineTo(x + 46, top + 4); c.quadraticCurveTo(x + 66, top + 70, x + 104, top + 140); for (const [dx, dy] of [[70, 108], [44, 168], [14, 116], [-16, 182], [-46, 120], [-78, 160], [-108, 142]]) c.lineTo(x + dx, top + dy); c.quadraticCurveTo(x - 64, top + 60, x - 46, top); c.fill() }
    }
    cloud(c, 380, 300, 74); cloud(c, 1430, 250, 82); cloud(c, 1180, 720, 60); cloud(c, 590, 760, 54)
  })
}
const waves = (deep: string, line: string) => canvasOf(1024, 256, c => {
  for (let row = 0; row < 7; row++) for (let i = -1; i < 9; i++) { const x = i * 128 + (row % 2) * 64, y = 66 + row * 32; for (const [r, colour] of [[64, line], [59, deep], [44, line], [39, deep], [24, line], [19, deep], [8, line]] as const) { c.fillStyle = colour; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill() } }
})
const blot = (seed: number) => canvasOf(256, 256, c => {
  c.fillStyle = '#fff'
  const r = (n: number) => { const x = Math.sin(seed * 97 + n * 13.7) * 43758.5; return x - Math.floor(x) }
  c.beginPath()
  for (let i = 0; i <= 26; i++) { const a = i / 26 * TAU, s = 46 + r(i % 26) * 34; c.lineTo(128 + Math.cos(a) * s, 128 + Math.sin(a) * s) }
  c.fill()
  c.strokeStyle = '#fff'
  for (let i = 0; i < 15; i++) { const a = r(i + 40) * TAU, far = 74 + r(i + 60) * 44, s = 3 + r(i + 80) * 9; c.lineWidth = s * .9; c.beginPath(); c.moveTo(128 + Math.cos(a) * 40, 128 + Math.sin(a) * 40); c.lineTo(128 + Math.cos(a) * far * .86, 128 + Math.sin(a) * far * .86); c.stroke(); c.beginPath(); c.arc(128 + Math.cos(a) * far, 128 + Math.sin(a) * far, s, 0, TAU); c.fill() }
})

export const slice: Build = ({ root, canvas, sound, touch, calm }): Engine => {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(FOV, 1, .1, 60), hud = newHud(), overlay = document.createElement('canvas'), ink = overlay.getContext('2d')!, popups = new Popups()
  overlay.className = 'maker-overlay'
  canvas.after(overlay)
  const pmrem = new T.PMREMGenerator(renderer), room = new RoomEnvironment(), glow = pmrem.fromScene(room, .04)
  scene.environment = glow.texture
  scene.environmentIntensity = .5
  room.dispose()
  pmrem.dispose()
  const lamp = new T.DirectionalLight(0xfff4de, 2.3)
  lamp.position.set(-4, 7, 9)
  lamp.castShadow = true
  lamp.shadow.mapSize.set(1024, 1024)
  Object.assign(lamp.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 26 })
  scene.add(lamp, new T.HemisphereLight(0xffffff, 0xffd9a0, .9))
  const texture = (c: HTMLCanvasElement) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t }
  const v1 = new T.Vector3(), v2 = new T.Vector3(), q1 = new T.Quaternion(), m4 = new T.Matrix4(), tint = new T.Color()

  const paper = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: texture(scenery()) })), dusk = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ color: 0x3a1a08, opacity: .26 }))
  paper.position.z = -3.4
  dusk.position.z = -3.3
  dusk.receiveShadow = true
  const seas = ([['#3f8296', '#f6e8c8', -2.2], ['#1d3563', '#f6e8c8', 2.4]] as const).map(([deep, line, z]) => { const map = texture(waves(deep, line)); map.wrapS = T.RepeatWrapping; const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: z > 0 })); m.position.z = z; m.renderOrder = z > 0 ? 5 : 0; scene.add(m); return m })
  scene.add(paper, dusk)

  // Shared materials and whole shapes per food. Pieces get their own geometry.
  const pantry = {} as Record<Name, { paint: T.Material[]; whole: T.BufferGeometry; parts: Parts }>
  for (const [name, f] of Object.entries(larder) as [Name, Food][]) {
    const parts = carve(f, f.size), skin = texture(canvasOf(256, 128, f.skin)), glowing = treats.includes(name as Treat)
    skin.wrapS = T.RepeatWrapping
    skin.flipY = false
    pantry[name] = { parts, whole: shape(parts), paint: [new T.MeshStandardMaterial({ map: skin, roughness: f.gloss, side: T.DoubleSide, ...(glowing ? { emissiveMap: skin, emissive: 0xffffff, emissiveIntensity: .35 } : {}) }), new T.MeshStandardMaterial({ map: texture(canvasOf(256, 256, f.flesh)), roughness: .34 }), new T.MeshStandardMaterial({ color: f.leaf ?? 0x4a8f3c, roughness: .6, side: T.DoubleSide })] }
  }
  const goldPaint = new T.MeshStandardMaterial({ color: 0xffc62e, roughness: .16, metalness: .95, emissive: 0x7a4300, emissiveIntensity: .55, side: T.DoubleSide })
  // Paper lanterns rise over the last twenty seconds.
  const lanterns = new T.InstancedMesh(new T.SphereGeometry(.42, 18, 14).scale(1, 1.18, 1), new T.MeshBasicMaterial({ map: texture(canvasOf(64, 256, c => { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#c2381d'); g.addColorStop(.3, '#ff8a2e'); g.addColorStop(.62, '#ffd98a'); g.addColorStop(1, '#d9481f'); fill(c, g); c.fillStyle = '#7a1e1240'; for (let y = 30; y < 230; y += 17) c.fillRect(0, y, 64, 3); c.fillStyle = '#2a1712'; c.fillRect(0, 0, 64, 26); c.fillRect(0, 232, 64, 24) })) }), 14), lantern = Array.from({ length: 14 }, (_, i) => ({ x: (i * .618) % 1, y: (i * .37) % 1, s: .5 + (i * .29) % .7, z: -2.9 + (i % 4) * .25 }))
  lanterns.frustumCulled = false
  lanterns.count = 0
  scene.add(lanterns)
  const burst = texture(canvasOf(256, 256, c => { c.translate(128, 128); for (let i = 0; i < 16; i++) { c.rotate(TAU / 16); c.fillStyle = '#ffffffd9'; c.beginPath(); c.moveTo(-9, -52); c.lineTo(0, -126); c.lineTo(9, -52); c.fill() } const g = c.createRadialGradient(0, 0, 40, 0, 0, 100); g.addColorStop(0, '#ffffffcc'); g.addColorStop(1, '#ffffff00'); c.fillStyle = g; c.fillRect(-128, -128, 256, 256) }))

  const blots = [1, 2, 3, 4].map(n => texture(blot(n))), splats: Splat[] = Array.from({ length: 30 }, () => { const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 })); mesh.position.z = -3.2; mesh.visible = false; scene.add(mesh); return { mesh, age: 99, size: 1 } })
  const DROPS = 300, drops = new T.InstancedMesh(new T.SphereGeometry(1, 7, 5), new T.MeshStandardMaterial({ roughness: .15 }), DROPS), drop = Array.from({ length: DROPS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 0, colour: new T.Color() }))
  const petals = new T.InstancedMesh(new T.PlaneGeometry(.15, .1), new T.MeshBasicMaterial({ color: 0xff9fb8, side: T.DoubleSide }), 34), petal = Array.from({ length: 34 }, (_, i) => ({ x: Math.random(), y: Math.random(), z: -2.6 + (i % 5) * .9, s: .5 + Math.random(), a: Math.random() * TAU }))
  drops.frustumCulled = petals.frustumCulled = false
  drops.count = 0
  scene.add(drops, petals)
  let splatAt = 0, dropAt = 0
  const splash = (x: number, y: number, size: number, colour: number, n: number, dx = 0, dy = 0) => {
    const s = splats[splatAt = (splatAt + 1) % splats.length], back = (camera.position.z + 3.2) / camera.position.z
    s.age = 0
    s.size = size * (1.5 + Math.random() * .8)
    s.mesh.visible = true
    s.mesh.position.set(x * back, y * back, -3.2 + splatAt * .001)
    s.mesh.rotation.z = Math.random() * TAU
    s.mesh.material.map = blots[splatAt % 4]
    s.mesh.material.color.setHex(colour)
    s.mesh.material.needsUpdate = true
    for (let i = 0; i < n; i++) {
      const p = drop[dropAt = (dropAt + 1) % DROPS], a = Math.random() * TAU, v = 1.5 + Math.random() * 5
      Object.assign(p, { x: x + Math.cos(a) * size * .3, y: y + Math.sin(a) * size * .3, z: Math.random() * .8, vx: Math.cos(a) * v + dx * 3, vy: Math.sin(a) * v + dy * 3 + 1.6, vz: (Math.random() - .3) * 3, life: .5 + Math.random() * .6, size: size * (.04 + Math.random() * .09) })
      p.colour.setHex(colour).offsetHSL(0, 0, Math.random() * .1)
    }
  }

  const engine: Engine = { hud, over: null, thumb: null, frame, begin, press: () => {}, release, resize, dispose }
  let things: Thing[] = [], waiting: { wait: number; name: Name; x: number; vx: number; high: number }[] = [], halfW = 5, halfH = 4, px = 1, live = false, clock = 0, left = 60, gap = 1, meter = 0, fever = 0, ice = 0, twice = 0, streak = 0, best = 0, cuts = 0, banner = 0, shake = 0, stop = 0, plan: number[] = [], order: Treat[] = [], hadGiant = false, finale = false, swing = { n: 0, at: -9, x: 0, y: 0 }, slashed = 0, demoCut = 0, hour = 0, night = 0, bombs = 0, ticket: { name: Name; have: number; need: number; time: number } | null = null, ticketWait = 5, given = 0
  const career = new Career('slice', missions), hue = new T.Color()
  const mission = (id: string, n: number, best = false) => {
    const done = live || id === 'clean' || id === 'score' ? career.count(id, n, best) : null
    if (!done) return
    hud.score += 200
    sound.effect('win')
    say(done.up ? `Level ${career.level + 1}` : 'Mission done!', done.up ? `New blade. Every point now counts ${Math.round(career.worth * 100)}%` : done.text)
  }
  const say = (text: string, note?: string) => { hud.banner = { id: ++banner, text, note } }

  function toss(name: Name, x: number, vx: number, high: number, giant?: Thing['giant']) {
    // Now and then one of them is solid gold.
    const gold = live && !giant && foods.includes(name) && Math.random() < .035, paint = gold ? [goldPaint, pantry[name].paint[1], goldPaint] : pantry[name].paint
    const f = larder[name], big = giant ? 2.15 : halfW < 3.4 ? .92 : 1, mesh = new T.Mesh(pantry[name].whole, paint), r = f.size * big, y = -halfH - r
    mesh.castShadow = true
    mesh.scale.setScalar(big)
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
    scene.add(mesh)
    const t: Thing = { name, mesh, parts: pantry[name].parts, r, x, y, vx, vy: Math.sqrt(2 * G * Math.max(1, high - y)), axis: new T.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).normalize(), spin: 1.4 + Math.random() * 2.6, depth: 0, safe: 0, giant, gold, paint }
    if (treats.includes(name as Treat) || name === 'bomb' || gold) {
      t.halo = new T.Sprite(new T.SpriteMaterial({ map: burst, color: name === 'bomb' ? 0xe2342c : gold ? 0xffb300 : f.juice, transparent: true, depthWrite: false, opacity: name === 'bomb' ? .42 : .95 }))
      t.halo.scale.setScalar(r * (name === 'bomb' ? 3.1 : 4.4))
      scene.add(t.halo)
    }
    things.push(t)
    if (live) sound.tone(name === 'bomb' ? 120 : 210 + Math.random() * 60, .16, .05, 'sine', name === 'bomb' ? 90 : 420)
  }
  function drop1(t: Thing) { scene.remove(t.mesh); if (t.halo) { scene.remove(t.halo); t.halo.material.dispose() } if (t.depth) t.mesh.geometry.dispose() }

  // Half of what comes up is what was ordered, so a ticket can always be filled.
  const dish = (): Name => ticket && Math.random() < .5 ? ticket.name : hour > 0 && Math.random() < .13 ? 'coco' : pick(foods)
  function serve() {
    const t = 60 - left, hot = fever > 0, n = hot ? 3 : 1 + Math.floor(Math.random() * Math.min(4.6, 1.5 + t / 14)), way = Math.random(), wide = halfW * .74, high = () => halfH * (.22 + Math.random() * .52)
    if (hot || (way < .22 && t > 6)) for (let i = 0; i < n; i++) { const side = Math.random() < .5 ? -1 : 1; waiting.push({ wait: i * .1, name: dish(), x: side * halfW * .95, vx: -side * halfW * (.5 + Math.random() * .22), high: high() }) }
    else if (way < .5) { const y = high(), start = -(n - 1) / 2; for (let i = 0; i < n; i++) waiting.push({ wait: i * .07, name: dish(), x: (start + i) * Math.min(1.7, wide * 2 / Math.max(1, n)), vx: (Math.random() - .5) * .3, high: y }) }
    else if (way < .68) { const x = (Math.random() - .5) * wide * 1.4; for (let i = 0; i < n; i++) waiting.push({ wait: i * .17, name: dish(), x, vx: -x * .28 + (Math.random() - .5) * .5, high: high() }) }
    else for (let i = 0; i < n; i++) { const x = (Math.random() - .5) * wide * 2; waiting.push({ wait: i * .05, name: dish(), x, vx: -x * (.24 + Math.random() * .3), high: high() }) }
    if (!hot && t > 7 && Math.random() < .2 + t * .005) { const x = (Math.random() - .5) * wide * 2; waiting.push({ wait: .1 + Math.random() * .3, name: 'bomb', x, vx: -x * .4, high: high() }) }
    gap = hot ? .34 : lerp(1.5, .82, t / 60) + n * .13
  }

  function begin() {
    clear()
    Object.assign(hud, newHud())
    left = 60; gap = .5; meter = fever = ice = twice = streak = best = cuts = 0; hadGiant = finale = false; engine.over = null; stop = shake = 0; swing = { n: 0, at: -9, x: 0, y: 0 }; hour = bombs = given = 0; ticket = null; ticketWait = 3.5
    career.start()
    plan = [48, 36, 21, 10]
    order = [...treats, pick(treats)].sort(() => Math.random() - .5)
    live = true
    say('Ready your blade!')
  }
  function clear() { things.forEach(drop1); things = []; waiting = []; popups.list = []; splats.forEach(s => { s.age = 99; s.mesh.visible = false }) }
  function release() { strokes.clear() }
  function gain(n: number, x: number, y: number, big = false) { const worth = Math.round(n * hud.combo * (twice > 0 ? 2 : 1) * career.worth); hud.score += worth; if (live) popups.add(x, y, `+${worth}`, false, big ? '#ff8f5a' : '#ffe27a') }

  function part(t: Thing, dx: number, dy: number, offset: number) {
    // The cut plane contains the swipe and the line of sight.
    const way = v1.set(dx, dy, 0).normalize().clone(), n = new T.Vector3(way.y, -way.x, 0), local = n.clone().applyQuaternion(q1.copy(t.mesh.quaternion).invert()), k = t.mesh.scale.x, halves = split(t.parts, local, clamp(offset, -.5, .5) * t.r / k)
    halves.forEach((parts, i) => {
      if (parts[0].length + parts[1].length < 72) return
      // Spin each piece about its own middle, not the middle of the food it came from.
      const c = new T.Vector3(), count = parts[0].length / 8 + parts[1].length / 8
      for (const list of [parts[0], parts[1]]) for (let j = 0; j < list.length; j += 8) { c.x += list[j]; c.y += list[j + 1]; c.z += list[j + 2] }
      c.divideScalar(count)
      for (const list of parts) for (let j = 0; j < list.length; j += 8) { list[j] -= c.x; list[j + 1] -= c.y; list[j + 2] -= c.z }
      const g = shape(parts), mesh = new T.Mesh(g, t.paint), side = i ? -1 : 1
      g.computeBoundingSphere()
      mesh.quaternion.copy(t.mesh.quaternion)
      mesh.scale.copy(t.mesh.scale)
      mesh.castShadow = true
      scene.add(mesh)
      c.multiplyScalar(k).applyQuaternion(mesh.quaternion)
      things.push({ name: t.name, mesh, parts, r: g.boundingSphere!.radius * k, x: t.x + c.x, y: t.y + c.y, vx: t.vx * .7 + n.x * side * 2.1 + way.x * 1.1, vy: Math.max(t.vy * .5, -1) + n.y * side * 2.1 + way.y * 1.1 + 1.5, axis: way, spin: side * (3.4 + Math.random() * 2.6), depth: t.depth + 1, safe: .2, paint: t.paint })
    })
  }

  function strike(t: Thing, dx: number, dy: number, offset: number) {
    const f = larder[t.name], giant = t.giant
    slash(t.x, t.y, dx, dy, t.r)
    if (giant) {
      if (clock - giant.last < .055) return
      giant.last = clock
      giant.hits++
      cuts++
      mission('giant', 1)
      shake = Math.max(shake, .22)
      splash(t.x + (Math.random() - .5) * t.r, t.y + (Math.random() - .5) * t.r, .9, f.juice, 12, dx, dy)
      gain(5, t.x + (Math.random() - .5) * t.r * 1.4, t.y + t.r * .7)
      sound.tone(300 + giant.hits * 34, .09, .16, 'triangle', 600 + giant.hits * 40)
      sound.hiss(.08, .26, 1500)
      if (giant.hits >= giant.need) pop(t)
      return
    }
    if (t.name === 'bomb') {
      hud.hurt++
      bombs++
      shake = 1
      streak = 0
      meter = 0
      left = Math.max(.1, left - 5)
      hud.combo = 1
      hud.score = Math.max(0, hud.score - 50)
      say('Boom!', '5 seconds lost')
      splash(t.x, t.y, 2.4, 0x2a2030, 44)
      sound.effect('boom')
      navigator.vibrate?.(80)
      for (const o of things) if (o !== t) { const ox = o.x - t.x, oy = o.y - t.y, far = Math.hypot(ox, oy) || 1; o.vx += ox / far * 7; o.vy += oy / far * 7 }
      swing.n = 0
      return remove(t)
    }
    if (t.name === 'coco' && !t.depth && !t.cracked) {
      // The first cut only cracks the shell and knocks it back up.
      t.cracked = true
      t.safe = .16
      t.vy = Math.max(t.vy, 2) + 2.6
      t.vx *= .5
      t.spin *= 2.4
      splash(t.x, t.y, .8, 0x8b6236, 12, dx, dy)
      if (live) gain(5, t.x, t.y)
      shake = Math.max(shake, .14)
      sound.tone(240, .08, .3, 'square', 110)
      return sound.effect('break')
    }
    const perfect = !t.depth && Math.abs(offset) < .13
    part(t, dx, dy, perfect ? 0 : offset)
    remove(t)
    splash(t.x, t.y, t.r * (t.depth ? .8 : 1.35), f.juice, t.depth ? 8 : 18, dx, dy)
    sound.hiss(.1, .28, 900 + Math.random() * 900)
    sound.tone(190, .1, .17, 'sine', 80)
    if (!live) return
    cuts++
    if (t.depth) { hud.score += 3 * hud.combo * (twice > 0 ? 2 : 1); return }
    streak++
    mission('fruit', 1)
    if (t.name === 'coco') mission('coco', 1)
    if (perfect) { popups.add(t.x, t.y + 1, 'Perfect', false, '#7dffb0'); sound.tone(1300, .09, .08, 'triangle', 1900); mission('perfect', 1) }
    if (t.gold) { gain(100, t.x, t.y + .6, true); say('Golden!', back(2)); sound.effect('heal'); mission('gold', 1) }
    if (ticket?.name === t.name && ++ticket.have >= ticket.need) {
      const { need } = ticket
      ticket = null
      ticketWait = 2.4
      gain(40 * need, t.x, t.y + 1.2, true)
      say('Order up!', back(3))
      sound.effect('gate')
      mission('orders', 1)
    }
    hud.combo = Math.min(5, 1 + Math.floor(streak / 14))
    gain(perfect ? 20 : 10, t.x, t.y)
    if (!fever && (meter += .055) >= 1) rage()
    if (clock - swing.at > .3) swing.n = 0
    swing = { n: swing.n + 1, at: clock, x: t.x, y: t.y }
    stop = Math.min(.05, .012 * swing.n)
    if (t.name === 'freeze') { ice = 5; say('Freeze!', 'Everything slows down'); sound.effect('portal') }
    if (t.name === 'frenzy') rage()
    if (t.name === 'double') { twice = 8; say('Double points!'); sound.effect('heal') }
  }
  // Good play buys time, but a round always ends.
  function back(n: number) { const add = Math.min(n, 18 - given); given += add; left = Math.min(60, left + add); return add > 0 ? `${add} seconds back` : undefined }
  function rage() { fever = 6; meter = 1; gap = 0; say('Frenzy!', 'Slice everything'); sound.effect('fast') }
  function pop(t: Thing) {
    const f = larder[t.name]
    gain(finale ? 100 : 150, t.x, t.y + 1, true)
    shake = 1
    for (let i = 0; i < 5; i++) splash(t.x + (Math.random() - .5) * 3, t.y + (Math.random() - .5) * 3, 1.7, f.juice, 26)
    // Cut it to ribbons for the finish.
    let bits: Thing[] = [t]
    remove(t)
    for (let k = 0; k < 3; k++) { const from = things.length; for (const b of bits) { const a = Math.random() * TAU; part(b, Math.cos(a), Math.sin(a), (Math.random() - .5) * .4) } if (k) bits.forEach(b => { drop1(b); things.splice(things.indexOf(b), 1) }); bits = things.slice(k ? from - bits.length : from) }
    for (const b of bits) { b.vx += (Math.random() - .5) * 9; b.vy += Math.random() * 7; b.safe = .4 }
    sound.effect('boom')
    sound.effect('lap')
  }
  const remove = (t: Thing) => { const at = things.indexOf(t); if (at >= 0) things.splice(at, 1); drop1(t) }

  // Blade
  interface Stroke { points: { x: number; y: number; t: number }[] }
  const strokes = new Map<number, Stroke>(), marks: { x: number; y: number; dx: number; dy: number; r: number; age: number }[] = []
  const slash = (x: number, y: number, dx: number, dy: number, r: number) => { marks.push({ x, y, dx, dy, r, age: 0 }); if (marks.length > 14) marks.shift() }
  function draw(stroke: Stroke, x: number, y: number) {
    const now = performance.now() / 1000, last = stroke.points.at(-1)
    stroke.points.push({ x, y, t: now })
    if (stroke.points.length > 26) stroke.points.shift()
    if (!last || now - last.t > .12) return
    const far = Math.hypot(x - last.x, y - last.y), speed = far / Math.max(.004, now - last.t), size = Math.min(root.clientWidth, root.clientHeight)
    if (speed < size * .75 || far < 1.5) return
    if (live && now - slashed > .22 && speed > size * 2.4) { slashed = now; sound.hiss(.11, .1, 2400) }
    const ax = (last.x - root.clientWidth / 2) / px, ay = (root.clientHeight / 2 - last.y) / px, bx = (x - root.clientWidth / 2) / px, by = (root.clientHeight / 2 - y) / px, sx = bx - ax, sy = by - ay, long = sx * sx + sy * sy || 1e-6
    for (const t of [...things]) {
      if (t.safe > 0 || t.depth > 2 || (t.depth && t.r < .3)) continue
      const k = clamp(((t.x - ax) * sx + (t.y - ay) * sy) / long, 0, 1), dx = t.x - ax - sx * k, dy = t.y - ay - sy * k
      if (Math.hypot(dx, dy) > t.r * (t.name === 'bomb' ? .74 : .98) + (touch && t.name !== 'bomb' ? .16 : 0)) continue
      const size2 = Math.sqrt(long), off = -((t.x - ax) * sy - (t.y - ay) * sx) / size2 / t.r
      strike(t, sx / size2, sy / size2, off)
    }
  }
  const off: (() => void)[] = [], on = (kind: string, run: (e: PointerEvent) => void) => { root.addEventListener(kind, run as EventListener); off.push(() => root.removeEventListener(kind, run as EventListener)) }
  const strokeAt = (e: PointerEvent, s: Stroke) => { const box = root.getBoundingClientRect(); for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) draw(s, p.clientX - box.left, p.clientY - box.top) }
  on('pointerdown', e => { if (!live || (e.target as Element).closest('button')) return; if (e.pointerType !== 'mouse') { try { root.setPointerCapture(e.pointerId) } catch { /* Synthetic pointer. */ } } strokes.set(e.pointerId, { points: [] }); strokeAt(e, strokes.get(e.pointerId)!) })
  on('pointermove', e => { if (!live || paused) return; let s = strokes.get(e.pointerId); if (!s && e.pointerType === 'mouse') strokes.set(e.pointerId, s = { points: [] }); if (s) strokeAt(e, s) })
  for (const kind of ['pointerup', 'pointercancel']) on(kind, e => { if (e.pointerType !== 'mouse') strokes.delete(e.pointerId) })
  let paused = false

  function blade(dt: number) {
    const w = overlay.width, k = w / Math.max(1, root.clientWidth), now = performance.now() / 1000, thick = Math.max(9, Math.min(root.clientWidth, root.clientHeight) * .019)
    ink.setTransform(1, 0, 0, 1, 0, 0)
    ink.clearRect(0, 0, w, overlay.height)
    ink.setTransform(k, 0, 0, k, 0, 0)
    for (const s of strokes.values()) {
      const p = s.points.filter(a => now - a.t < .17)
      if (p.length < 2) continue
      for (const [colour, wide] of [[fever > 0 ? '#e2342c' : blades[career.level % blades.length][0], 1], [blades[career.level % blades.length][1], .42]] as const) {
        const a: [number, number][] = [], b: [number, number][] = []
        p.forEach((q, i) => { const o = p[Math.min(p.length - 1, i + 1)], u = p[Math.max(0, i - 1)], size = Math.hypot(o.x - u.x, o.y - u.y) || 1, t = i / (p.length - 1), r = thick * wide * Math.sin(Math.min(1, t * 1.12) * Math.PI * .84) * (1 - (now - q.t) / .3); a.push([q.x - (o.y - u.y) / size * r, q.y + (o.x - u.x) / size * r]); b.unshift([q.x + (o.y - u.y) / size * r, q.y - (o.x - u.x) / size * r]) })
        ink.fillStyle = colour
        ink.beginPath()
        for (const [x, y] of [...a, ...b]) ink.lineTo(x, y)
        ink.fill()
      }
    }
    for (let i = marks.length; i--;) {
      const m = marks[i], t = (m.age += dt) / .2
      if (t > 1) { marks.splice(i, 1); continue }
      const [x, y] = place(m.x, m.y), long = m.r * px * (1.5 + t * 1.5), wide = m.r * px * .13 * (1 - t)
      ink.save()
      ink.translate(x, y)
      ink.rotate(Math.atan2(-m.dy, m.dx))
      for (const [colour, s] of [[INK, 1.7], ['#ffffff', 1]] as const) { ink.fillStyle = colour; ink.beginPath(); ink.moveTo(-long, 0); ink.quadraticCurveTo(0, -wide * s, long, 0); ink.quadraticCurveTo(0, wide * s, -long, 0); ink.fill() }
      ink.restore()
    }
    popups.draw(ink, dt, place, halfW < 3.4 ? 46 : 62, root.clientWidth)
  }
  const place = (x: number, y: number): [number, number] => [root.clientWidth / 2 + x * px, root.clientHeight / 2 - y * px]

  function play(dt: number, demo: boolean) {
    const slow = ice > 0 ? .42 : things.some(t => t.giant) ? .5 : 1, step = dt * slow
    clock += dt
    if (!demo && !engine.over) {
      ice = Math.max(0, ice - dt)
      twice = Math.max(0, twice - dt)
      if (fever > 0) { fever = Math.max(0, fever - dt); meter = fever / 6 }
      if (!finale) {
        const giant = things.some(t => t.giant), now = left > 40 ? 0 : left > 20 ? 1 : 2
        if (now > hour) { hour = now; say(hours[now][0], hours[now][1]); sound.effect('gate') }
        // One order at a time. Missing it costs nothing, a new one comes in.
        if (ticket) { if (!giant && (ticket.time -= dt) <= 0) { ticket = null; ticketWait = 1.6 } }
        else if (!giant && fever <= 0 && left > 4 && (ticketWait -= dt) <= 0) { ticket = { name: pick(foods), have: 0, need: 2 + Math.floor(Math.random() * (hour + 1.99)), time: 11 }; sound.tone(660, .12, .08, 'triangle', 990) }
        if (!giant) left = Math.max(0, left - dt * (ice > 0 ? .5 : 1))
        if (plan.length && left < plan[0]) { plan.shift(); const x = (Math.random() - .5) * halfW; toss(order.pop() ?? 'frenzy', x, -x * .4, halfH * .6) }
        if (!hadGiant && left < 30) { hadGiant = true; waiting = []; toss('melon', 0, 0, .3, { hits: 0, need: 12, time: 4.4, last: -1 }); say('Giant melon!', 'Slash it again and again') }
        else if (!giant && left > 0 && (gap -= dt) <= 0) serve()
        if (left <= 0) { finale = true; waiting = []; for (const t of [...things]) if (t.name === 'bomb') remove(t); toss('dragon', 0, 0, .3, { hits: 0, need: 60, time: 3.4, last: -1 }); say('Last bite!', 'Slash like crazy'); sound.effect('gate') }
      }
      if (swing.n >= 2 && clock - swing.at > .3) {
        if (swing.n >= 3) { const bonus = swing.n * 10; best = Math.max(best, swing.n); mission('swing', swing.n, true); gain(bonus, swing.x, swing.y + .7, true); say(`${swing.n} slice combo!`, swing.n > 5 ? 'Legendary' : swing.n > 4 ? 'Amazing' : undefined); sound.effect('lap') }
        swing.n = 0
      }
    } else if (demo && (gap -= dt) <= 0) { gap = .55; const x = (Math.random() - .5) * halfW * 1.3; toss(pick(foods), x, -x * .3, halfH * (.25 + Math.random() * .5)) }
    for (const w of waiting) if ((w.wait -= step) <= 0) toss(w.name, w.x, w.vx, w.high)
    waiting = waiting.filter(w => w.wait > 0)

    for (const t of [...things]) {
      t.safe -= dt
      if (t.giant && !engine.over) {
        t.y = lerp(t.y, halfH * .02 + Math.sin(clock * 2) * .12, ease(dt, 3.4))
        t.giant.time -= dt
        t.mesh.scale.setScalar(2.15 * (1 + Math.max(0, .12 - (clock - t.giant.last)) * .7))
        if (t.giant.time <= 0) { if (finale) pop(t); else { t.giant = undefined; t.vy = 1 } }
        if (finale && !things.some(o => o.giant)) { if (!bombs) mission('clean', 1); mission('score', hud.score, true); career.save(); engine.over = { won: true, reason: `${cuts} cuts${best > 2 ? `, best combo ${best}` : ''}` }; live = false; ticket = null; sound.effect('win') }
      } else {
        t.vy -= G * step
        t.x += t.vx * step
        t.y += t.vy * step
      }
      t.mesh.position.set(t.x, t.y, t.depth ? .4 : 0)
      t.mesh.quaternion.premultiply(q1.setFromAxisAngle(t.axis, t.spin * step))
      if (t.halo) { t.halo.position.set(t.x, t.y, -.9); t.halo.material.rotation = clock * (t.name === 'bomb' ? 3 : 1.1); if (t.name === 'bomb' && Math.random() < dt * 60) { const p = drop[dropAt = (dropAt + 1) % DROPS]; v1.set(-.42, 1.32, 0).multiplyScalar(t.r).applyQuaternion(t.mesh.quaternion); Object.assign(p, { x: t.x + v1.x, y: t.y + v1.y, z: v1.z, vx: (Math.random() - .5) * 3, vy: Math.random() * 3, vz: 1, life: .3, size: .05 }); p.colour.setHex(Math.random() < .5 ? 0xffc93d : 0xff6a2a) } }
      if (demo && !t.depth && t.vy < .6 && t.y > -halfH * .4 && clock - demoCut > .16) {
        demoCut = clock
        const a = Math.random() * Math.PI, dx = Math.cos(a), dy = Math.sin(a), s: Stroke = { points: [] }, now = performance.now() / 1000
        for (let i = 0; i <= 12; i++) { const [x, y] = place(t.x + dx * (i / 6 - 1) * t.r * 2.2, t.y + dy * (i / 6 - 1) * t.r * 2.2); s.points.push({ x, y, t: now - (12 - i) * .008 }) }
        strokes.set(-1, s)
        strike(t, dx, dy, (Math.random() - .5) * .4)
      } else if (t.y < -halfH - t.r - .3 && t.vy < 0) {
        if (!t.depth && t.name !== 'bomb' && !treats.includes(t.name as Treat) && !demo && !fever && !t.giant && !engine.over && live) { streak = Math.max(0, streak - 14); hud.combo = Math.min(5, 1 + Math.floor(streak / 14)); meter = Math.max(0, meter - .06) }
        remove(t)
      }
    }
  }

  function effects(dt: number) {
    let n = 0
    for (const p of drop) {
      if (p.life <= 0) continue
      p.life -= dt
      p.vy -= 13 * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      const s = p.size * Math.min(1, p.life * 4), speed = Math.hypot(p.vx, p.vy)
      drops.setMatrixAt(n, m4.compose(v1.set(p.x, p.y, p.z), q1.setFromAxisAngle(v2.set(0, 0, 1), Math.atan2(p.vy, p.vx)), v2.set(s * (1 + speed * .09), s, s)))
      drops.setColorAt(n++, tint.copy(p.colour))
    }
    drops.count = n
    drops.instanceMatrix.needsUpdate = true
    if (drops.instanceColor) drops.instanceColor.needsUpdate = true
    for (const s of splats) if (s.mesh.visible) { s.age += dt; const t = Math.min(1, s.age / .13); s.mesh.scale.set(s.size * (1 - (1 - t) ** 3), s.size * (1 - (1 - t) ** 3) * (1 + Math.min(.16, s.age * .03)), 1); s.mesh.material.opacity = .82 * clamp((4.6 - s.age) / 2.4, 0, 1); if (s.age > 4.6) s.mesh.visible = false }
    petal.forEach((p, i) => { p.y -= dt * .055 * p.s; p.x += dt * .022 * p.s; if (p.y < -.1) { p.y = 1.1; p.x = Math.random() * 1.2 - .3 } petals.setMatrixAt(i, m4.compose(v1.set((p.x * 2 - 1) * halfW * 1.3 + Math.sin(clock + p.a) * .3, (p.y * 2 - 1) * halfH * 1.2, p.z), q1.setFromEuler(new T.Euler(clock * p.s + p.a, p.a, clock * .8 * p.s)), v2.setScalar(p.s))) })
    petals.instanceMatrix.needsUpdate = true
    // The light follows the hour, and lanterns rise once it is dark.
    ;(paper.material as T.MeshBasicMaterial).color.lerp(hue.setHex(hours[hour][2]), ease(dt, 1.2))
    for (const m of seas) (m.material as T.MeshBasicMaterial).color.copy((paper.material as T.MeshBasicMaterial).color)
    night = lerp(night, hour === 2 ? 1 : 0, ease(dt, .9))
    lamp.intensity = 2.3 - night * .5
    lanterns.count = night > .02 ? lantern.length : 0
    if (lanterns.count) {
      lantern.forEach((l, i) => { l.y = (l.y + dt * .022 * l.s) % 1.2; lanterns.setMatrixAt(i, m4.compose(v1.set((l.x * 2 - 1) * halfW * 1.15 + Math.sin(clock * .7 + i) * .2, (l.y * 2.4 - 1.3) * halfH, l.z), q1.identity(), v2.setScalar(l.s * Math.min(1, night * 1.4)))) })
      lanterns.instanceMatrix.needsUpdate = true
    }
    petals.visible = !calm
    seas.forEach((m, i) => { const map = (m.material as T.MeshBasicMaterial).map!; map.offset.x = clock * (i ? .012 : -.008) + (i ? .3 : 0); m.position.y = m.userData.y + Math.sin(clock * (i ? 1.1 : .8)) * .06 })
  }

  function frame(dt: number, phase: 'demo' | 'live' | 'still') {
    const real = dt, demo = phase === 'demo'
    paused = phase === 'still'
    if (paused) dt = 0
    if (stop > 0) { stop -= real; dt *= .2 }
    if (dt > 0) play(dt, demo)
    effects(dt)
    shake = Math.max(0, shake - real * 2.2)
    const s = calm ? 0 : shake
    camera.position.x = (Math.random() - .5) * s * .35
    camera.position.y = (Math.random() - .5) * s * .35
    if (!demo) {
      hud.chips = [{ icon: 'time', text: `${Math.ceil(left)}s`, low: left <= 10 }]
      if (twice > 0) hud.chips.push({ icon: 'bolt', text: 'x2' })
      if (ice > 0) hud.chips.push({ icon: 'shield', text: `${Math.ceil(ice)}s` })
      hud.goals = career.shown
      hud.ticket = ticket && !engine.over ? { text: `${ticket.need} ${plural[ticket.name]}`, have: ticket.have, need: ticket.need, time: Math.round(ticket.time / 11 * 40) / 40, tone: `#${larder[ticket.name].juice.toString(16).padStart(6, '0')}` } : null
      hud.bars = [{ label: fever > 0 ? 'Frenzy!' : 'Frenzy', value: Math.round(meter * 40) / 40, tone: fever > 0 ? '#ff9f1c' : '#e2342c' }]
    }
    renderer.render(scene, camera)
    blade(dt)
    if (real > .03 && quality > .5 && ++late > 45) { late = 0; quality *= .84; resize() } else if (real < .02) late = Math.max(0, late - 1)
  }
  let quality = 1, late = 0
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2_900_000 / (w * h))), tan = Math.tan(FOV * Math.PI / 360)
    renderer.setPixelRatio(ratio * quality)
    renderer.setSize(w, h, false)
    overlay.width = Math.round(w * ratio)
    overlay.height = Math.round(h * ratio)
    camera.aspect = w / h
    camera.position.z = w < h ? 14.2 : h < 480 ? 9.6 : 11
    camera.updateProjectionMatrix()
    halfH = tan * camera.position.z
    halfW = halfH * camera.aspect
    px = h / 2 / halfH
    for (const m of [paper, dusk]) { const reach = tan * (camera.position.z - m.position.z), k = Math.max(reach * 2 * camera.aspect / 1.5, reach * 2) * 1.05; m.scale.set(k * 1.5, k, 1) }
    seas.forEach((m, i) => { const reach = tan * (camera.position.z - m.position.z), high = reach * (i ? .3 : .42), wide = reach * 2 * camera.aspect * 1.12; m.scale.set(wide, high, 1); m.userData.y = -reach + high * (i ? .36 : .52); (m.material as T.MeshBasicMaterial).map!.repeat.x = wide / (high * 4) })
  }
  function dispose() {
    off.forEach(run => run())
    clear()
    overlay.remove()
    for (const p of Object.values(pantry)) { p.whole.dispose(); for (const m of p.paint) { (m as T.MeshStandardMaterial).map?.dispose(); m.dispose() } }
    scene.traverse(node => { const mesh = node as T.Mesh; mesh.geometry?.dispose(); for (const m of [mesh.material].flat()) if (m) { (m as T.MeshBasicMaterial).map?.dispose(); m.dispose() } })
    blots.forEach(b => b.dispose())
    burst.dispose()
    glow.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  resize()
  return engine
}
