import * as T from 'three'
import { join, measure, put, ring, rod, slab, turned } from '../storm/parts.ts'

type G = T.BufferGeometry
const Q = Math.PI / 2
const seen = (image: HTMLCanvasElement, n: number) => { const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true })!; c.width = c.height = n; x.imageSmoothingQuality = 'high'; x.drawImage(image, 0, 0, n, n); return x.getImageData(0, 0, n, n).data }
// How far every spot lies from the outline, in steps of the grid.
function inward(inside: (i: number) => boolean, n: number) {
  const d = new Float32Array(n * n), at = (x: number, y: number) => x < 0 || y < 0 || x >= n || y >= n ? 0 : d[y * n + x]
  for (let i = 0; i < d.length; i++) d[i] = inside(i) ? 99 : 0
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[y * n + x]) d[y * n + x] = Math.min(d[y * n + x], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41)
  for (let y = n; y--;) for (let x = n; x--;) if (d[y * n + x]) d[y * n + x] = Math.min(d[y * n + x], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.41, at(x - 1, y + 1) + 1.41)
  return d
}

// Turns a drawing into a figurine: full and round like a vinyl toy, or `flat` like a shape cut from thick card.
// It is the same from both sides, so a character turns around instead of being mirrored.
export function puff(image: HTMLCanvasElement, thick = .34, flat = false, cells = 46): G {
  const n = cells + 1, data = seen(image, n), d = inward(i => data[i * 4 + 3] > 118, n), far = Math.max(1.5, flat ? 1.3 : Math.min(cells * .2, d.reduce((a, b) => Math.max(a, b), 0) * .9))
  let h = d.map(v => { const t = Math.min(1, v / far); return flat ? t : Math.sqrt(1 - (1 - t) ** 2) })
  // Lighter parts stand a little prouder, which gives faces and folds their shape.
  if (!flat) h = h.map((v, i) => v * (.86 + .14 * (data[i * 4] * .3 + data[i * 4 + 1] * .6 + data[i * 4 + 2] * .1) / 255))
  for (let k = 0; k < (flat ? 1 : 3); k++) { const old = h; h = h.map((v, i) => { const x = i % n, y = i / n | 0; let s = v * 4, w = 4; for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < n && Y < n) { s += old[Y * n + X]; w++ } } return s / w }) }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], faces: number[] = [], up = (x: number, y: number) => h[Math.min(n - 1, Math.max(0, y)) * n + Math.min(n - 1, Math.max(0, x))], half = thick / 2, v = new T.Vector3()
  for (const s of [1, -1]) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    v.set((up(x - 1, y) - up(x + 1, y)) * half * cells / 2, (up(x, y + 1) - up(x, y - 1)) * half * cells / 2, s).normalize()
    pos.push(x / cells - .5, .5 - y / cells, s * (up(x, y) * half + .002)); nor.push(v.x, v.y, v.z); uv.push(x / cells, 1 - y / cells)
  }
  for (const [s, from] of [[1, 0], [-1, n * n]]) for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
    const a = y * n + x, b = a + 1, c = a + n, e = c + 1
    if (Math.max(data[a * 4 + 3], data[b * 4 + 3], data[c * 4 + 3], data[e * 4 + 3]) < 10) continue
    if (s > 0) faces.push(a, c, b, b, c, e); else faces.push(from + a, from + b, from + c, from + b, from + e, from + c)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(faces)
  return g
}

// Pixel art becomes a sculpture in cubes, thicker towards its middle.
export function cubes(image: HTMLCanvasElement): G {
  const n = image.width, data = image.getContext('2d')!.getImageData(0, 0, n, n).data, d = inward(i => data[i * 4 + 3] > 90, n), pos: number[] = [], nor: number[] = [], col: number[] = [], c = new T.Color(), deep = (x: number, y: number) => x < 0 || y < 0 || x >= n || y >= n || !d[y * n + x] ? 0 : 1 + Math.min(3, Math.floor(d[y * n + x] * .62))
  const face = (p: number[][], m: number[]) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(p[i][0] / n - .5, p[i][1] / n - .5, p[i][2] / n); nor.push(...m); col.push(c.r, c.g, c.b) } }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const z = deep(x, y), i = (y * n + x) * 4, a = x, b = x + 1, u = n - y, v = n - y - 1
    if (!z) continue
    c.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, T.SRGBColorSpace)
    face([[a, v, z], [b, v, z], [b, u, z], [a, u, z]], [0, 0, 1])
    face([[b, v, -z], [a, v, -z], [a, u, -z], [b, u, -z]], [0, 0, -1])
    const walls: [number, number, (p: number, q: number) => void][] = [
      [0, -1, (p, q) => face([[a, u, q], [b, u, q], [b, u, p], [a, u, p]], [0, 1, 0])], [0, 1, (p, q) => face([[a, v, p], [b, v, p], [b, v, q], [a, v, q]], [0, -1, 0])],
      [-1, 0, (p, q) => face([[a, v, p], [a, v, q], [a, u, q], [a, u, p]], [-1, 0, 0])], [1, 0, (p, q) => face([[b, v, q], [b, v, p], [b, u, p], [b, u, q]], [1, 0, 0])],
    ]
    for (const [dx, dy, run] of walls) {
      const next = deep(x + dx, y + dy)
      if (next >= z) continue
      if (!next) run(-z, z)
      else { run(next, z); run(-z, -next) }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  return measure(g)
}

export type Part = 'paint' | 'trim' | 'dark' | 'metal' | 'glass' | 'lamp' | 'rear'
const sides = (run: (s: number) => G[]) => [-1, 1].flatMap(run)
// A kart or a car, one metre long and looking along +x. Wheels come separately so they can turn.
export function vehicle(car: boolean): { body: Partial<Record<Part, G>>; tyre: G; rim: G; wheels: [number, number, number][] } {
  const r = car ? .165 : .17, tyre = join([put(turned([[r * .56, -.075], [r * .9, -.085], [r, -.055], [r, .055], [r * .9, .085], [r * .56, .075]], 22), 0, 0, 0, [Q]), ...Array.from({ length: 12 }, (_, i) => put(slab(.05, .03, .15, .008), Math.cos(i * .5236) * r, Math.sin(i * .5236) * r, 0, [0, 0, i * .5236 + Q]))]), rim = join([put(rod(r * .56, .13, 16), 0, 0, 0, [Q]), put(ring(r * .5, .016, 18, 6), 0, 0, .07), put(ring(r * .5, .016, 18, 6), 0, 0, -.07), ...Array.from({ length: 5 }, (_, i) => put(slab(r, .03, .15, .01), 0, 0, 0, [0, 0, i * .628]))])
  const wheels: [number, number, number][] = [[.42, .17, .36], [.42, .17, -.36], [-.42, .17, .36], [-.42, .17, -.36]]
  const body: Partial<Record<Part, G[]>> = car ? {
    paint: [put(slab(1.36, .2, .62, .09, 3), 0, .29, 0), put(slab(.46, .13, .58, .06, 3), .42, .38, 0, [0, 0, -.1]), put(slab(.36, .13, .58, .06, 3), -.46, .39, 0), put(slab(.56, .05, .52, .025), -.08, .67, 0), ...sides(s => [.42, -.42].map(x => put(ring(.2, .035, 18, 7, Math.PI), x, .2, s * .31)))],
    glass: [put(slab(.62, .24, .5, .07, 3), -.08, .54, 0)], trim: [put(slab(.07, .09, .62, .03), .68, .24, 0), put(slab(.07, .09, .62, .03), -.69, .24, 0), put(slab(1.1, .03, .64, .012), 0, .3, 0), ...sides(s => [put(slab(.06, .05, .1, .02), .2, .47, s * .33), put(slab(.03, .25, .03, .01), -.09, .55, s * .25)])],
    dark: [put(slab(1.2, .1, .56, .04), 0, .17, 0), ...[0, 1, 2].map(i => put(slab(.02, .02, .34, .006), .692, .3 + i * .032, 0))], metal: [put(rod(.025, .12, 8), -.72, .17, .17, [0, 0, Q]), put(rod(.025, .12, 8), -.72, .17, -.17, [0, 0, Q])],
    lamp: sides(s => [put(rod(.055, .03, 14), .69, .34, s * .22, [0, 0, Q])]), rear: sides(s => [put(slab(.03, .05, .12, .012), -.69, .36, s * .22)]),
  } : {
    paint: [put(slab(.74, .13, .36, .06, 3), .2, .24, 0), put(slab(.3, .1, .3, .05, 3), .62, .2, 0, [0, 0, -.12]), ...sides(s => [put(slab(.5, .14, .15, .05, 3), 0, .2, s * .33)]), put(slab(.1, .05, .74, .02), -.66, .62, 0), put(slab(.16, .03, .7, .012), -.62, .59, 0, [0, 0, .3])],
    trim: [put(slab(.05, .09, .76, .03), .78, .15, 0), ...sides(s => [put(slab(.5, .025, .05, .01), 0, .28, s * .33), put(slab(.16, .17, .02, .008), -.64, .6, s * .37)]), put(slab(.2, .012, .1, .005), .5, .262, 0)],
    dark: [put(slab(1.24, .05, .4, .02), 0, .12, 0), put(slab(.1, .36, .34, .045, 3), -.24, .38, 0, [0, 0, .2]), put(slab(.3, .07, .34, .03), -.08, .24, 0), put(ring(.085, .016, 20, 7), .22, .42, 0, [0, Q, 0]), ...sides(s => [put(slab(.04, .22, .03, .01), -.62, .47, s * .2)])],
    metal: [put(rod(.016, .24, 7), .3, .34, 0, [0, 0, .9]), put(slab(.24, .2, .26, .04), -.48, .28, 0), ...[0, 1, 2, 3].map(i => put(slab(.22, .012, .28, .005), -.48, .2 + i * .05, 0)), ...sides(s => [put(rod(.03, .3, 10, .038), -.7, .3, s * .1, [0, 0, Q - .25]), put(rod(.02, .8, 7), 0, .13, s * .2, [0, 0, Q])]), put(rod(.018, .8, 7), .42, .17, 0, [Q]), put(rod(.018, .8, 7), -.42, .17, 0, [Q])],
    lamp: sides(s => [put(rod(.042, .03, 12), .775, .22, s * .11, [0, 0, Q])]), rear: [put(slab(.03, .03, .2, .01), -.735, .42, 0)],
  }
  return { body: Object.fromEntries(Object.entries(body).map(([k, list]) => [k, join(list)])), tyre, rim, wheels }
}
export const raft = (): { bark: G; ends: G; rope: G } => ({
  bark: join([-.27, 0, .27].map((z, i) => put(rod(.16, 1.02 + (i % 2) * .05, 14, .15), 0, .08, z, [0, 0, Q]))), ends: join([-.27, 0, .27].flatMap((z, i) => [-1, 1].map(s => put(rod(.135, .012, 14), s * (.512 + (i % 2) * .025), .08, z, [0, 0, Q])))),
  rope: join([-.3, .3].flatMap(x => [-.27, 0, .27].map(z => put(ring(.165, .022, 18, 6), x, .08, z, [0, Q])))),
})
