import * as T from 'three'
import { dice, look } from '../storm/air.ts'
import { ball, cable, cut, join, model, put, ring, rod, slab, smooth, turned } from '../storm/parts.ts'
import type { Palette } from '../storm/sky.ts'
import type { Storm } from '../storm/storm.ts'
import type { Recipe } from '../storm/surface.ts'

type G = T.BufferGeometry
const Q = Math.PI / 2, TAU = Math.PI * 2
const lacquer: Recipe = { low: 0x8c1c12, high: 0xd8402a, groove: 0x3a0a06, bumps: [9, .14], grain: [24, 3, .22], wear: .35, dirt: .5, rough: [.38, .2], seed: 51 }
const charred: Recipe = { low: 0x15120f, high: 0x3a322b, bumps: [12, .2], grain: [24, 3, .5], rough: [.74, .16], seed: 52 }
const timber: Recipe = { low: 0x4b3322, high: 0x9c7450, groove: 0x1c120a, bumps: [9, .14], grain: [22, 3, .7], wear: .3, dirt: .4, rough: [.72, .18], seed: 53 }
const rope: Recipe = { low: 0x9c8350, high: 0xe6d2a0, groove: 0x54431f, grid: 'ribs', cells: [14, 14], deep: .6, bumps: [20, .3], rough: [.9, .08], seed: 54 }
export const leaf: Recipe = { low: 0x9a9a9a, high: 0xf4f4f4, groove: 0x5c5c5c, grid: 'ribs', cells: [9, 9], deep: .16, bumps: [10, .2], rough: [.52, .2], seed: 55 }

// Morning market, late afternoon and festival night, each with the same storm coming in over the bay.
export const skies: Palette[] = look.sky ? [
  { low: 0xffb088, mid: 0x4f92b8, high: 0x153450, sun: 0xff8f5c, dark: 0x0e2436, lit: 0x8fc0d8, under: 0x1c4658, cover: .78, power: 1.25, gap: .8 }, { low: 0xff8a3e, mid: 0x7a4a66, high: 0x28193c, sun: 0xff7428, dark: 0x21142a, lit: 0xc48a8c, under: 0x38283a, cover: .78, power: 1.25, gap: 1.05 },
  { low: 0x3c62ac, mid: 0x131c46, high: 0x05071a, sun: 0x8fb0ff, dark: 0x080c20, lit: 0x3d5092, under: 0x0c1634, cover: .72, power: 1.1, gap: 1, stars: .7 },
] : [0xfff4dd, 0xffd6a4, 0x8f97d6].map(low => ({ low, mid: low, high: new T.Color(low).multiplyScalar(.72).getHex(), sun: 0xe2452f, dark: 0, lit: 0, under: low }))
// Plain paper with a red sun on it, until the storm is switched on.
export const paperSky = 'vec3 clearSky(vec3 d){ vec3 c = mix(uLow, uHigh, smoothstep(-.1, .7, d.y)); float a = distance(d, uSunAt); if (uCover <= 0.) return mix(c, uSunTint, smoothstep(.215, .21, a)); return c + uSunTint * (.5 * smoothstep(.5, 0., a) + 1.6 * smoothstep(.075, .068, a)); }'

// A lone volcano: a hollow slope, gullies running down it, and snow that reaches further down each gully.
function volcano(seed: number, wide: number, high: number) {
  const A = 128, R = 34, roll = dice(seed), pos: number[] = [], faces: number[] = [], k = [0, 1, 2, 3].map(() => roll() * 9), gully = (a: number, t: number) => { const w = a + Math.sin(t * 7 + k[0]) * .05; return Math.abs(Math.sin(w * 9 + k[1])) * .5 + Math.abs(Math.sin(w * 21 + k[2] + t * 2)) * .32 + Math.abs(Math.sin(w * 47 + k[3])) * .18 }, tint: number[] = [], c = new T.Color(), d = new T.Color()
  for (let r = 0; r <= R; r++) for (let i = 0; i <= A; i++) {
    const t = r / R, a = i / A * TAU, g = gully(i === A ? 0 : a, t), rim = Math.max(0, 1 - t / .06), y = high * ((1 - t) ** 1.75) - g * high * .07 * Math.sin(Math.min(1, t * 1.4) * Math.PI) - rim * high * .05 + (r === 1 ? Math.sin(a * 5 + k[0]) * high * .015 : 0), far = wide * (t * .94 + .045) * (1 + Math.sin(a * 3 + k[1]) * .03)
    pos.push(Math.cos(a) * far, y, Math.sin(a) * far)
    c.setHex(0x2f4562).lerp(d.setHex(0x4c5f74), g).lerp(d.setHex(0xf6f9ff), T.MathUtils.smoothstep(y / high + (1 - g) * .26 + Math.sin(a * 31) * .03, .58, .66))
    tint.push(c.r, c.g, c.b)
  }
  for (let r = 0; r < R; r++) for (let i = 0; i < A; i++) { const a = r * (A + 1) + i; faces.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1) }
  let g: G = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  g.setIndex(faces)
  g = smooth(g, .4)
  const p = g.attributes.position, uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) + p.getZ(i) * .4; uv[i * 2 + 1] = p.getY(i) * 1.6 + p.getZ(i) * .3 }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  return g
}

// The bay behind the food, the gate standing in it, and one lantern close by that lights everything.
export function buildShore(storm: Storm) {
  const { surfaces } = storm, root = new T.Group(), red = surfaces.wear(lacquer, { tile: 2.4, clear: .4 }), black = surfaces.wear(charred, { tile: 1.4 }), wood = surfaces.wear(timber, { tile: 1.5 }), cord = surfaces.wear(rope, { tile: .5 }), white = surfaces.plain({ color: 0xf4efe2, roughness: .8, side: T.DoubleSide }), gilt = surfaces.plain({ color: 0xe8b64a, roughness: .25, metalness: 1 })
  const land = surfaces.wear({ low: 0xa8aeb8, high: 0xffffff, bumps: [6, .5], ridges: [5, .8], rough: [.86, .12], seed: 57 }, { tile: 34, vertexColors: true, relief: 1.2, soak: .2 })
  const peaks = ([[3, 78, 40, -4, -190], [8, 46, 15, 74, -215], [14, 54, 17, -92, -225]] as const).map(([seed, wide, high, x, z]) => { const m = new T.Mesh(volcano(seed, wide, high), land); m.userData.at = [x, z]; root.add(m); return m })

  const gate = new T.Group(), arch = (w: number, h: number, lift: number): [number, number][] => { const n = 12, edge = (y: number, way: number) => Array.from({ length: n + 1 }, (_, i): [number, number] => { const t = (way > 0 ? i : n - i) / n * 2 - 1; return [t * w, y + lift * Math.abs(t) ** 2.6] }); return [...edge(0, 1), ...edge(h, -1)] }
  const body: G[] = [], dark: G[] = [], ties: G[] = [], shine: G[] = []
  for (const s of [-1, 1]) {
    body.push(put(rod(.46, 8.6, 20, .38), s * 3.2, 2.6, 0, [0, 0, s * .035]), ...[-1, 1].flatMap(z => [put(rod(.26, 5.4, 14, .23), s * 3.45, 1, z * 1.7, [z * -.05, 0, 0]), put(slab(.16, .26, 1.9, .04), s * 3.4, 2.9, z * .9), put(slab(.16, .26, 1.9, .04), s * 3.4, .7, z * .9)]))
    dark.push(put(rod(.56, 1.5, 20, .52), s * 3.34, -1.2, 0), put(rod(.42, .3, 18), s * 3.06, 6.95, 0), ...[-1, 1].map(z => put(turned([[.34, 0], [.36, .06], [.05, .34], [0, .36]], 14), s * 3.45, 3.66, z * 1.7)))
    shine.push(put(ring(.43, .035, 24, 7), s * 3.14, 5.2, 0, [Q]), put(ring(.5, .035, 24, 7), s * 3.28, 1.4, 0, [Q]))
  }
  body.push(put(cut(arch(5.1, .42, .5), .74, .04), 0, 7.05, 0), put(slab(8, .5, .36, .05), 0, 5.35, 0), put(slab(.5, 1.3, .4, .05), 0, 6.3, 0))
  dark.push(put(cut(arch(5.5, .34, .58), 1.02, .05), 0, 7.5, 0))
  shine.push(put(slab(.9, 1.15, .1, .03), 0, 6.3, .26))
  ties.push(cable([[-3.05, 4.85, .2], [-1.6, 4.3, .3], [0, 4.1, .34], [1.6, 4.3, .3], [3.05, 4.85, .2]], .13, 40, 9))
  const paper = [-2, -1, 0, 1, 2].map(i => put(cut([[0, 0], [.16, 0], [.16, -.3], [.3, -.3], [.3, -.62], [.44, -.62], [.44, -.98], [.26, -.98], [.26, -.66], [.12, -.66], [.12, -.34], [0, -.34]], .02, .004), i * 1.05 - .2, 4.16 + i * i * .1, .34))
  gate.add(model(join(body), red), model(join(dark), black), model(join(ties), cord), model(join(shine), gilt), model(join(paper), white))
  root.add(gate)

  // The lantern hangs from a pole at the edge of the picture and swings in the wind.
  const stand = new T.Group(), swing = new T.Group(), ribs: [number, number][] = Array.from({ length: 33 }, (_, i) => { const t = i / 32; return [.2 + .5 * Math.sin(Math.PI * (.14 + t * .72)) ** .7 + (i % 2 ? .012 : -.008), -.72 + t * 1.44] })
  const shade = document.createElement('canvas'), x = shade.getContext('2d')!
  shade.width = 512; shade.height = 256
  const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#b3381a'); g.addColorStop(.3, '#ff9d3c'); g.addColorStop(.58, '#ffdf9a'); g.addColorStop(1, '#c9501f')
  x.fillStyle = g; x.fillRect(0, 0, 512, 256); x.fillStyle = '#5a140c2e'; for (let y = 8; y < 250; y += 8) x.fillRect(0, y, 512, 2)
  x.fillStyle = '#1d0c0a'; x.textAlign = 'center'; x.font = '900 120px serif'; for (const at of [64, 320]) { x.beginPath(); x.arc(at + 64, 128, 46, 0, TAU); x.lineWidth = 12; x.strokeStyle = '#1d0c0a'; x.stroke(); for (let k = 0; k < 3; k++) { x.save(); x.translate(at + 64, 128); x.rotate(k * TAU / 3); x.beginPath(); x.arc(0, -17, 15, 0, TAU); x.fill(); x.restore() } }
  const map = new T.CanvasTexture(shade)
  map.colorSpace = T.SRGBColorSpace
  map.wrapS = T.RepeatWrapping
  const skin = new T.Mesh(turned(ribs, 44), new T.MeshBasicMaterial({ map, color: new T.Color().setScalar(look.bloom ? 1.45 : 1), toneMapped: false }))
  swing.add(skin, model(join([turned([[0, .68], [.3, .7], [.34, .74], [.34, .84], [.28, .88], [0, .9]], 24), turned([[0, -.88], [.26, -.86], [.32, -.82], [.32, -.72], [.28, -.69], [0, -.68]], 24), put(rod(.018, .5, 6), 0, 1.1, 0)]), black), model(join([put(ring(.33, .018, 24, 6), 0, .79, 0, [Q]), put(ring(.31, .018, 24, 6), 0, -.77, 0, [Q]), put(ring(.05, .012, 14, 6), 0, 1.36, 0)]), gilt), model(join([put(rod(.012, .3, 5), 0, -1, 0), put(rod(.05, .34, 9, .03), 0, -1.28, 0), ...[0, 1, 2, 3, 4, 5].map(i => put(rod(.008, .3, 4), Math.cos(i) * .035, -1.5, Math.sin(i) * .035))]), cord))
  swing.children.forEach(o => { o.position.y -= 1.4 })
  stand.add(swing, model(join([put(rod(.085, 3.6, 12, .07), -1.3, .1, -.05, [0, 0, Q + .05]), put(rod(.16, 9, 14, .14), -2.1, -3.6, -.05)]), wood), model(join([put(ring(.1, .03, 16, 7), 0, .06, 0, [0, Q]), ...[0, 1, 2].map(i => put(ring(.1, .026, 16, 7), -.06 - i * .05, .06, 0, [0, Q])), ...[0, 1, 2, 3].map(i => put(ring(.175, .03, 18, 7), -2.1, .16 - i * .06, -.05, [Q])) ]), cord))
  root.add(stand)
  // The lantern is its own light. It must not stand in its own shadow.
  stand.traverse(o => { o.castShadow = false })
  storm.land(gate)
  return {
    root, map,
    // Everything keeps its place in the picture whatever shape the screen is.
    place(halfW: number, halfH: number, far: number, tide: number) {
      const wide = (z: number) => halfW * (far - z) / far
      for (const m of peaks) { const [px, z] = m.userData.at as [number, number]; m.position.set(px * Math.min(1, wide(z) / 110), tide - .5, z) }
      gate.position.set(Math.min(13, wide(-25) * .5), tide + .9, -25)
      gate.rotation.y = -.34
      stand.position.set(-halfW * (halfW < 3.4 ? .66 : .76), halfH * .98, -1.3)
      stand.scale.setScalar(halfW < 3.4 ? .8 : 1)
    },
    frame(time: number) { swing.rotation.set(Math.sin(time * 1.1) * .05, Math.sin(time * .5) * .4, Math.sin(time * 1.7) * .07 + Math.sin(time * .9) * .04); swing.updateWorldMatrix(true, false); return storm.lamp.position.set(0, -1.4, .1).applyMatrix4(swing.matrixWorld) },
  }
}

// Stems, leaves and fuses: drawn on the food and cut along with it, but never part of what the blade has to hit.
const blade = (long: number, wide: number, bend = .3): G => { const g = new T.PlaneGeometry(1, 1, 4, 9), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) + .5, x = p.getX(i) * 2, w = wide * Math.sin(Math.PI * Math.min(1, t * .94 + .03)) ** .8 * (1 - t * .25); p.setXYZ(i, x * w, t * long, Math.abs(x) * w * .28 - t * t * long * bend) } g.computeVertexNormals(); return g }
const crown = (n: number, y: number, r: number, long: number, wide: number, lean: number, bend = .3, turn = 0) => Array.from({ length: n }, (_, i) => blade(long, wide, bend).rotateX(lean).translate(0, 0, r).rotateY(i / n * TAU + turn).translate(0, y, 0))
export const trims: Record<string, () => G[]> = {
  melon: () => [cable([[0, 1.12, 0], [.03, 1.25, 0], [.14, 1.34, .05], [.2, 1.28, .12], [.14, 1.24, .16]], .035, 20, 8), ...crown(5, 1.13, .02, .16, .06, 1.35)],
  orange: () => [...crown(5, .93, .02, .17, .075, 1.35, .1), put(rod(.05, .1, 9, .06), 0, .98, 0)], lemon: () => [put(turned([[.09, 0], [.1, .03], [.05, .07], [.045, .13], [0, .14]], 12), 0, 1.24, 0), ...crown(5, 1.25, .02, .1, .04, 1.3)],
  kiwi: () => [put(turned([[.1, 0], [.09, .04], [.03, .06], [0, .05]], 12), 0, 1.06, 0), put(turned([[.07, 0], [.05, .04], [0, .05]], 12), 0, -1.07, 0, [Math.PI])],
  apple: () => [cable([[.0, .55, 0], [.02, .78, 0], [.07, .96, .02], [.15, 1.08, .03]], .04, 14, 8), put(blade(.56, .17, .5), .07, .86, 0, [.5, .6, -1.15])], dragon: () => [...crown(6, .78, .55, .62, .15, .3, .5), ...crown(7, .3, .76, .5, .15, .45, .55, .4), ...crown(7, -.2, .82, .46, .14, .5, .5), ...crown(6, -.66, .64, .36, .12, .7, .4, .5), ...crown(5, 1.02, .08, .5, .1, .25, .7)],
  berry: () => [...crown(9, 1.02, .04, .52, .12, 1.5, .55), cable([[0, 1.02, 0], [.03, 1.16, 0], [.1, 1.3, .03]], .035, 10, 7)], maki: () => Array.from({ length: 11 }, (_, i) => put(ball(.085, 10), Math.cos(i * 2.4) * .1 * Math.sqrt(i), .66, Math.sin(i * 2.4) * .1 * Math.sqrt(i))),
  coco: () => Array.from({ length: 16 }, (_, i) => put(rod(.012, .34, 4, .004), Math.cos(i * 2.4) * .1, 1.1, Math.sin(i * 2.4) * .1, [Math.sin(i * 2.4) * .6, 0, -Math.cos(i * 2.4) * .6])),
  bomb: () => [turned([[.33, .92], [.33, 1.04], [.28, 1.08], [.28, 1.18], [.22, 1.2], [0, 1.2]], 22), put(ring(.3, .025, 22, 7), 0, 1.05, 0, [Q]), cable([[0, 1.16, 0], [-.06, 1.36, .02], [-.24, 1.44, .05], [-.36, 1.34, .02], [-.42, 1.32, 0]], .045, 24, 8), ...Array.from({ length: 12 }, (_, i) => put(ball(.045, 8), Math.cos(i * TAU / 12) * 1, 0, Math.sin(i * TAU / 12) * 1)), put(ring(1, .03, 44, 7), 0, .17, 0, [Q]), put(ring(1, .03, 44, 7), 0, -.17, 0, [Q])],
  freeze: () => Array.from({ length: 12 }, (_, i) => { const y = 1 - (i + .5) / 6, a = i * 2.4, r = Math.sqrt(1 - y * y), o = new T.Object3D(); o.position.set(Math.cos(a) * r * .94, y * .96, Math.sin(a) * r * .94); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), o.position.clone().normalize()); o.updateMatrix(); return new T.ConeGeometry(.11, .42, 6).translate(0, .14, 0).applyMatrix4(o.matrix) }),
  frenzy: () => [cable([[0, .68, 0], [.03, .84, 0], [.1, .98, 0]], .05, 10, 8), put(blade(.66, .16, .6), .06, .88, 0, [.4, .8, -1])], double: () => [put(ring(1.02, .05, 44, 8), 0, 0, 0, [Q + .3]), put(ring(1.02, .05, 44, 8), 0, 0, 0, [Q - .3, 0, .5])],
}
// How each skin takes the light: bumps, pores, roughness and how wet or waxy it is.
export const skins: Record<string, { grain: [number, number]; pits: [number, number]; rough: [number, number]; relief: number; clear: number }> = {
  melon: { grain: [10, .12], pits: [20, 0], rough: [.34, .14], relief: .7, clear: .5 }, orange: { grain: [30, .05], pits: [46, .22], rough: [.4, .1], relief: 1, clear: .35 }, lemon: { grain: [24, .08], pits: [38, .24], rough: [.38, .1], relief: 1, clear: .35 }, kiwi: { grain: [90, .8], pits: [20, 0], rough: [.86, .1], relief: 1.3, clear: 0 },
  apple: { grain: [20, .03], pits: [60, .03], rough: [.24, .1], relief: .25, clear: .9 }, dragon: { grain: [16, .16], pits: [12, .1], rough: [.44, .16], relief: .8, clear: .3 }, berry: { grain: [30, .1], pits: [22, .3], rough: [.3, .12], relief: 1.4, clear: .7 }, maki: { grain: [50, .5], pits: [34, -.2], rough: [.6, .2], relief: 1.2, clear: .2 }, coco: { grain: [70, .9], pits: [9, .2], rough: [.9, .08], relief: 1.6, clear: 0 },
  bomb: { grain: [40, .16], pits: [26, .08], rough: [.32, .2], relief: .8, clear: .4 }, freeze: { grain: [14, .3], pits: [9, .3], rough: [.1, .1], relief: 1, clear: 1 }, frenzy: { grain: [24, .05], pits: [40, .05], rough: [.26, .1], relief: .4, clear: .7 }, double: { grain: [16, .05], pits: [20, .03], rough: [.2, .08], relief: .6, clear: 1 },
}
