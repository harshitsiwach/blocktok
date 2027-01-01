import * as T from 'three'
import { dice } from '../storm/air.ts'
import { ball, crowd, cut, join, model, put, ring, rock, rod, slab, turned } from '../storm/parts.ts'
import type { Storm } from '../storm/storm.ts'
import type { Recipe } from '../storm/surface.ts'

type G = T.BufferGeometry
type Spin = [x?: number, y?: number, z?: number]
export interface Block { x: number; z: number; w: number; d: number; h: number }
const HALFTURN = Math.PI / 2

const deck: Recipe = { low: 0x262b3c, high: 0x4d5672, groove: 0x0a0c14, grid: 'panels', cells: [4, 4], gap: .022, deep: .45, bumps: [16, .1], rivets: .45, scratches: .5, wear: .5, dirt: .5, rough: [.5, .22], metal: [.35, .5], seed: 3 }
const hull: Recipe = { low: 0x343a66, high: 0x666fa6, groove: 0x10122a, grid: 'panels', cells: [3, 3], gap: .02, deep: .35, bumps: [18, .08], rivets: .35, scratches: .6, wear: .8, dirt: .6, rough: [.46, .2], metal: [.25, .6], seed: 5 }
const iron: Recipe = { low: 0x1b1e2a, high: 0x3d4356, bumps: [22, .22], ridges: [9, .12], scratches: .4, wear: .5, rough: [.6, .2], metal: [.75, .2], seed: 7 }
const stone: Recipe = { low: 0x25242f, high: 0x5f5d6c, bumps: [6, .5], ridges: [5, .7], pits: [12, -.12], rough: [.82, .16], dirt: .5, seed: 9 }
// Nearly white, so each machine can be painted its own colour.
const alloy: Recipe = { low: 0xb4b4ba, high: 0xf0f0f4, groove: 0x3a3a42, grid: 'panels', cells: [3, 4], gap: .02, deep: .3, bumps: [20, .06], rivets: .3, scratches: .7, wear: .7, dirt: .35, rough: [.36, .18], metal: [.55, .4], seed: 11 }

// The glowing seams of the deck, on black so only the lines give light.
function seams() {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!, roll = dice(7)
  canvas.width = canvas.height = 256
  c.fillRect(0, 0, 256, 256)
  c.strokeStyle = '#5b6cff'; c.lineWidth = 2; c.strokeRect(1, 1, 254, 254)
  for (let i = 0; i < 9; i++) { c.fillStyle = '#5b6cff'; c.fillRect(Math.floor(roll() * 8) * 32 + 12, Math.floor(roll() * 8) * 32 + 12, 8, 3) }
  const t = new T.CanvasTexture(canvas)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  t.repeat.setScalar(9 / 62)
  return t
}

// The platform in the storm. Everything solid keeps exactly the bounds the round is played with.
export function buildArena(storm: Storm, layout: Block[], pads: readonly (readonly [number, number])[], half: number) {
  const { surfaces } = storm, roll = dice(41), root = new T.Group(), heavy: G[] = [], steel: G[] = [], plate: G[] = [], cold: G[] = [], hot: G[] = [], red: G[] = []
  for (const [i, b] of layout.entries()) {
    const { x, z, w, d, h } = b, glow = h > 2.2 ? hot : cold, at = (g: G, px: number, y: number, pz: number, spin: Spin = []) => put(g, x + px, y, z + pz, spin)
    heavy.push(at(slab(w - .16, h - .14, d - .16, .06), 0, h / 2 - .03, 0))
    plate.push(at(slab(w, .1, d, .035), 0, h - .05, 0))
    steel.push(at(slab(w, .16, d, .05), 0, .08, 0))
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { steel.push(at(slab(.2, h - .08, .2, .05), sx * (w / 2 - .1), h / 2 - .04, sz * (d / 2 - .1))); for (const y of [.3, h - .34]) steel.push(at(rod(.035, .04, 6), sx * (w / 2 - .1), y, sz * d / 2 - sz * .01, [HALFTURN])) }
    for (const [long, deep, turn] of [[w, d, 0], [d, w, HALFTURN], [w, d, Math.PI], [d, w, -HALFTURN]]) {
      const n = Math.max(1, Math.round((long - .4) / 1.5)), step = (long - .5) / n, side = (g: G, px: number, y: number, out: number, spin: Spin = []) => put(put(g, px, y, deep / 2 + out, spin), x, 0, z, [0, turn])
      for (let k = 0; k < n; k++) {
        const px = (k - (n - 1) / 2) * step, high = Math.max(.3, (h - .5) * (h > 4 ? .3 : .66)), mid = h > 4 ? .9 : h / 2 - .03
        heavy.push(side(slab(step * .84, high, .07, .025), px, mid, -.05))
        if ((k + i) % 2) for (let s = 0; s < 4; s++) steel.push(side(slab(step * .56, .035, .05, .012), px, mid - high * .24 + s * high * .16, -.018, [.5]))
        else { steel.push(side(slab(step * .3, high * .34, .04, .015), px - step * .14, mid + high * .12, -.02)); steel.push(side(rod(.028, high * .8, 7), px + step * .28, mid, -.012)) }
        if (h > 4) for (const y of [2.3, 3.5, 4.6]) heavy.push(side(slab(step * .84, .9, .06, .025), px, y, -.05))
      }
      glow.push(side(slab(long - .46, .035, .03, .01), 0, h - .15, -.012))
      if (h > 4) { for (const y of [1.7, 2.9, 4.1]) steel.push(side(slab(long, .12, .08, .03), 0, y, -.04)); glow.push(side(slab(.05, h - 1.6, .03, .01), long * .34, h / 2, -.012)) }
    }
    if (h > 4) {
      // Masts and dishes stand on the towers, out of everybody's way.
      steel.push(at(rod(.06, 2.6, 8, .025), w * .28, h + 1.3, d * .28), at(rod(.3, .16, 12), w * .28, h + .08, d * .28), at(turned([[0, 0], [.3, .05], [.52, .2], [.56, .24], [.5, .22], [.28, .09], [0, .05]], 20), -w * .2, h + .62, 0, [.7, i, 0]), at(rod(.05, .6, 7), -w * .2, h + .3, 0), at(slab(w * .4, .3, d * .3, .05), 0, h + .14, -d * .24))
      red.push(at(ball(.07, 10), w * .28, h + 2.64, d * .28))
      for (let y = .5; y < h - .2; y += .36) steel.push(at(rod(.022, .46, 6), 0, y, d / 2 + .005, [0, 0, HALFTURN]))
    }
  }
  // The rim: a railing, then a strip of lower deck that is under water, with machinery standing in it. Nobody can walk out there.
  for (let s = 0; s < 4; s++) {
    const side = (g: G, px: number, y: number, out: number, spin: Spin = []) => put(put(g, px, y, half + out, spin), 0, 0, 0, [0, s * HALFTURN])
    steel.push(side(slab(half * 2 + 8, 1, .5, .08), 0, -1.6, 4)); for (let k = -9; k <= 9; k++) { const px = k * 3.1; steel.push(side(slab(.14, 1.15, .14, .04), px, .55, .75), side(slab(.3, .1, .3, .03), px, .05, .75), side(slab(.16, .5, 3.2, .05), px, -1.3, 2.4), side(slab(.22, 1.5, .22, .04), px, -.7, .78)); if (k % 3 === 0) red.push(side(slab(.1, .06, .1, .02), px, 1.16, .75)) }
    for (const y of [.5, 1.04]) steel.push(side(rod(.04, half * 2 + 1.5, 8), 0, y, .75, [0, 0, HALFTURN]))
    for (const [px, tall] of [[-17, 1.5], [6, 1.1], [19, 1.7]]) { heavy.push(side(slab(3.4, tall + 1.3, 1.6, .08), px, (tall - 1.3) / 2, 2.4)); steel.push(side(slab(3.5, .1, 1.7, .03), px, tall, 2.4)); for (let k = 0; k < 6; k++) steel.push(side(slab(.1, tall - .2, .06, .02), px - 1.4 + k * .56, tall / 2, 1.58)); steel.push(side(rod(.09, 2.6, 9), px + 2.2, .3, 2, [0, 0, HALFTURN])) }
    steel.push(side(rod(.2, 9, 10, .12), -23, 3.6, 2.6, [.5]), side(rod(.05, 6, 6), -23, 5, 5.6, [-.25]), side(slab(.9, .9, .9, .1), -23, .4, 2.2))
  }
  const metres = (w: number) => join([new T.PlaneGeometry(w, w).rotateX(-HALFTURN)]), lines = seams()
  const floor = surfaces.wear(deck, { tile: 7, emissive: 0x2a36b8, glow: .6 }), ground = new T.Mesh(metres(half * 2 + 1.7), floor), sunk = new T.Mesh(metres(half * 2 + 8), surfaces.wear(deck, { tile: 7 }))
  floor.emissiveMap = lines
  ground.receiveShadow = true
  sunk.position.y = -1.15
  const ironwork = surfaces.wear(iron, { tile: 1.6 }), strips = (colour: number, n: number) => new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(n), toneMapped: false })
  root.add(ground, sunk, model(join(heavy), surfaces.wear(hull, { tile: 2.6 })), model(join(steel), ironwork), model(join(plate), surfaces.wear(deck, { tile: 3, pools: .6 })))
  for (const [g, colour, n] of [[cold, 0x59e8ff, 1.5], [hot, 0xff4f9e, 1.6], [red, 0xff3b30, 2.4]] as const) root.add(new T.Mesh(join(g), strips(colour, n)))

  // Stacks of rock standing in the sea, in place of the old towers.
  const cliff = surfaces.wear(stone, { tile: 7 }), m = new T.Matrix4(), v = new T.Vector3(), s = new T.Vector3(), q = new T.Quaternion(), up = new T.Vector3(0, 1, 0), stacks = [0, 1, 2].map(k => { const c = crowd(join([put(rock(k + 3, 4, [1, 1, .9], 18, .09), 0, 0, 0)], { scale: 6 }), cliff, 20, false); c.receiveShadow = false; root.add(c); return c })
  for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283 + Math.sin(i * 7) * .05, r = 50 + (i * 37 % 46), h = 9 + (i * 53 % 30), c = stacks[i % 3]; c.setMatrixAt(c.count++, m.compose(v.set(Math.cos(a) * r, -3, Math.sin(a) * r), q.setFromAxisAngle(up, roll() * 6), s.set(2.4 + roll() * 2.2, h * 1.14 - 2.5, 2.4 + roll() * 2.2))) }

  // Launch pads: a heavy collar around the light.
  for (const [x, z] of pads) root.add(model(put(join([turned([[1.1, .02], [1.16, .1], [1.34, .12], [1.5, .05], [1.52, 0]], 36), ...[0, 1, 2, 3, 4, 5].map(k => put(slab(.34, .09, .2, .03), Math.cos(k * 1.047) * 1.33, .1, Math.sin(k * 1.047) * 1.33, [0, -k * 1.047]))]), x, 0, z), ironwork))

  // One warm light hangs over the middle: a caged furnace, held up by its own four fans.
  const lamp = new T.Group(), cage: G[] = [turned([[.2, .74], [.62, .78], [.66, .92], [.4, 1.06], [.16, 1.1]], 24), turned([[.12, -1.02], [.34, -.98], [.5, -.84], [.46, -.74], [.2, -.72]], 24)]
  for (let k = 0; k < 6; k++) cage.push(put(ring(.84, .035, 20, 7, Math.PI), 0, 0, 0, [0, k * Math.PI / 3, -HALFTURN]))
  for (let k = 0; k < 4; k++) { const a = k * HALFTURN + .78, x = Math.cos(a) * 1.25, z = Math.sin(a) * 1.25; cage.push(put(ring(.3, .055, 22, 8), x, .95, z, [HALFTURN]), put(slab(.56, .02, .07, .008), x, .95, z, [0, a]), put(slab(.07, .02, .56, .008), x, .95, z, [0, a]), put(rod(.045, .8, 8), x * .62, .95, z * .62, [0, -a, HALFTURN])) }
  lamp.add(model(join(cage), ironwork), new T.Mesh(ball(.56, 24), new T.MeshBasicMaterial({ color: new T.Color(0xffa24d).multiplyScalar(5), toneMapped: false })))
  lamp.position.set(0, 5.9, 0)
  root.add(lamp)
  storm.land(root)
  return { root, floor, lamp }
}

export interface Shape { body?: G[]; dark?: G[]; light?: G[] }
interface Plan extends Shape { parts: (Shape & { at: [number, number, number]; spin?: Spin })[] }
const both = (run: (side: number) => G[]) => [-1, 1].flatMap(run)
const around = (n: number, run: (a: number, i: number) => G) => Array.from({ length: n }, (_, i) => run(i / n * Math.PI * 2, i))

// Every machine is built once and shared. The lights sit exactly where the weak spots are.
const plans: Record<string, (r: number) => Plan> = {
  skimmer: () => ({
    body: [put(ball(1, 28), 0, 0, 0, [], [.44, .3, .62]), put(cut([[-.42, 0], [.3, 0], [.06, .16], [-.4, .36]], .06), 0, .22, -.1, [0, HALFTURN]), put(slab(.5, .09, .34, .04), 0, .21, .32, [.42]), ...both(x => [put(slab(.16, .2, .5, .06), x * .33, -.06, .24, [0, x * .24, x * .3]), put(slab(.1, .12, .34, .04), x * .26, .14, -.34, [0, x * .1])])],
    dark: [put(ring(.245, .055, 28), 0, 0, .46), put(slab(.34, .12, .7, .05), 0, -.24, -.02), put(rod(.018, .5, 6), .1, -.36, .36, [1.25]), ...both(x => [put(turned([[.1, 0], [.15, .04], [.17, .24], [.13, .3]], 16), x * .18, .02, -.52, [-HALFTURN]), ...[0, 1, 2].map(k => put(slab(.02, .07, .16, .006), x * .43, .03, .08 - k * .13))])],
    light: [put(ball(.2, 20), 0, 0, .46), ...both(x => [put(rod(.1, .02, 14), x * .18, .02, -.8, [HALFTURN])])],
    parts: [-1, 1].map(x => ({
      at: [x * .72, .06, -.12] as [number, number, number],
      body: [put(cut((x > 0 ? [[-.34, -.14], [.3, -.34], [.44, -.1], [.3, .24], [-.34, .3]] : [[.34, .3], [-.3, .24], [-.44, -.1], [-.3, -.34], [.34, -.14]]) as [number, number][], .08, .025), 0, 0, 0, [HALFTURN]), put(slab(.08, .3, .3, .03), x * .4, .1, -.1, [0, 0, x * -.3])],
      dark: [put(ring(.23, .05, 24), x * .04, .03, .02, [HALFTURN]), ...[0, 1, 2].map(k => put(slab(.42, .012, .07, .005), x * .04, .05, .02, [.2, k * 1.05])), put(rod(.05, .1, 10), x * .04, .05, .02)], light: [put(slab(.045, .045, .5, .015), x * .47, .03, -.02)],
    })),
  }),
  crawler: () => ({
    body: [put(ball(1, 24), 0, 0, 0, [], [.4, .25, .54]), ...[0, 1, 2].map(i => put(slab(.6 - i * .09, .08, .26, .035), 0, .2 - i * .045, .2 - i * .24, [-.16 - i * .14])), ...both(x => [put(cut([[0, 0], [.3, .05], [.36, -.06], [.24, -.02], [.06, -.08]], .06, .015), x * .13, -.08, .46, [0, -HALFTURN + x * .3])])],
    dark: [put(slab(.5, .13, .84, .05), 0, -.13, 0), ...both(x => [put(ball(.11, 12), x * .4, -.1, .3), put(ball(.11, 12), x * .4, -.1, -.3), put(rod(.012, .42, 5), x * .12, .3, .5, [.9, 0, x * -.3])]), put(ring(.17, .035, 18), 0, .3, -.16, [HALFTURN])],
    light: [...both(x => [put(ball(.085, 12), x * .14, .1, .44)]), put(slab(.34, .045, .05, .015), 0, .1, .5), put(new T.OctahedronGeometry(.2), 0, .4, -.16, [], [.8, 1.4, .8])],
    parts: [[-1, .3], [1, .3], [-1, -.3], [1, -.3]].map(([x, z]) => ({ at: [x * .47, -.15, z] as [number, number, number], body: [put(slab(.1, .38, .12, .035), x * .1, .1, 0, [0, 0, x * -.9])], dark: [put(ball(.07, 10), x * .24, .2, 0), put(rod(.05, .52, 7, .03), x * .3, -.06, 0, [0, 0, x * .24]), put(rod(.055, .12, 7, .005), x * .36, -.34, 0, [Math.PI, 0, x * .24])] })),
  }),
  lancer: () => ({
    body: [turned([[.02, -.98], [.16, -.8], [.34, -.32], [.38, .1], [.33, .5], [.2, .84], [.02, 1]], 8), ...around(4, a => put(put(cut([[0, -.66], [.17, -.34], [.22, .2], [.1, .74], [0, .5]], .07), .3, 0, 0), 0, 0, 0, [0, a + .785])), put(slab(.46, .1, .2, .04), 0, .58, .28, [.5])],
    dark: [put(ring(.3, .05, 20), 0, -.44, 0, [HALFTURN]), put(ring(.27, .045, 20), 0, .66, 0, [HALFTURN]), put(ring(.25, .05, 26), 0, .34, .36), turned([[.02, -1.62], [.07, -1.3], [.17, -1.02], [.2, -.82]], 12), ...around(3, a => put(rod(.02, .5, 6), Math.cos(a) * .15, -1.1, Math.sin(a) * .15, [Math.sin(a) * .2, 0, -Math.cos(a) * .2]))],
    light: [put(ball(.21, 20), 0, .34, .34), ...around(4, a => put(slab(.03, .56, .03, .01), Math.sin(a) * .37, -.12, Math.cos(a) * .37, [0, a]))],
    parts: [{ at: [0, 0, 0], spin: [1.57], dark: [ring(.86, .045, 48, 9), ...around(6, a => put(slab(.16, .13, .13, .03), Math.cos(a) * .86, Math.sin(a) * .86, 0, [0, 0, a]))], light: [ring(.86, .018, 48, 7).translate(0, 0, .045), ring(.86, .018, 48, 7).translate(0, 0, -.045), ...around(6, a => put(slab(.06, .15, .05, .01), Math.cos(a) * .9, Math.sin(a) * .9, 0, [0, 0, a]))] }],
  }),
  burster: () => ({
    body: [...around(6, a => put(put(slab(.3, .09, .3, .05), 0, .36, 0), 0, 0, 0, [0, 0, a + .52])), ...[-1, 1].map(z => put(turned([[0, 0], [.2, .02], [.26, .1], [.22, .14]], 18), 0, 0, z * .36, [z * HALFTURN]))],
    dark: around(6, a => put(put(rod(.1, .1, 8), 0, .43, 0), 0, 0, 0, [0, 0, a])), light: around(6, a => put(put(rod(.075, .26, 8, .006), 0, .58, 0), 0, 0, 0, [0, 0, a])),
    parts: [{ at: [0, 0, 0], light: [ball(.3, 18)] }, { at: [0, 0, 0], dark: [ring(.52, .05, 34, 8)], body: around(4, a => put(slab(.16, .12, .16, .03), Math.cos(a) * .52, Math.sin(a) * .52, 0, [0, 0, a])) }, { at: [0, 0, 0], spin: [1.57], dark: [ring(.52, .05, 34, 8)], body: around(4, a => put(slab(.16, .12, .16, .03), Math.cos(a + .6) * .52, Math.sin(a + .6) * .52, 0, [0, 0, a + .6])) }],
  }),
  guard: () => ({
    body: [put(slab(.84, .6, .54, .12, 3), 0, .2, 0), put(slab(.58, .34, .44, .1, 3), 0, -.26, 0), put(slab(.36, .32, .4, .11, 3), 0, .74, 0), put(cut([[-.2, 0], [.18, 0], [.1, .12], [-.18, .16]], .05), 0, .88, -.02, [0, HALFTURN]), ...both(x => [put(slab(.36, .4, .1, .04), x * .2, .24, .28, [0, x * .24]), put(slab(.2, .26, .3, .05), x * .32, -.58, 0, [0, 0, x * .24])])],
    dark: [put(rod(.13, .16, 14), 0, .55, 0), put(turned([[.06, -1.36], [.2, -1.24], [.38, -.94], [.4, -.72], [.3, -.5]], 14), 0, 0, 0), put(ring(.3, .065, 24), 0, .12, -.34), put(slab(.62, .5, .14, .06), 0, .16, -.28), ...both(x => [put(rod(.05, .5, 9), x * .34, .2, -.36), put(slab(.05, .1, .26, .02), x * .2, .74, .02)]), ...[0, 1, 2].map(k => put(slab(.36, .03, .03, .01), 0, -.16 - k * .09, .235))],
    light: [put(slab(.3, .075, .06, .02), 0, .76, .2), put(ball(.1, 12), 0, .74, .22), put(ball(.26, 20), 0, .12, -.4), put(slab(.06, .14, .04, .01), 0, .22, .33)],
    parts: [-1, 1].map(x => ({ at: [x * .62, .1, .1] as [number, number, number], body: [put(slab(.3, .32, .42, .1, 3), 0, .26, -.08), put(slab(.22, .4, .24, .06), x * .02, -.2, .1, [-.5])], dark: [put(rod(.08, .3, 10), 0, .02, -.02), put(slab(.18, .16, .2, .05), x * .02, -.42, .24), put(ring(.1, .03, 14), x * .16, .26, -.08, [0, HALFTURN])], light: [put(slab(.03, .2, .03, .01), x * .14, -.16, .22, [-.5])] })),
  }),
  bruiser: k => ({
    body: [put(ball(.82 * k, 32), 0, 0, 0, [], [1, .9, .94]), put(slab(1.1 * k, .2 * k, .9 * k, .08 * k), 0, .62 * k, -.1 * k, [-.12]), put(slab(.9 * k, .16 * k, .34 * k, .05 * k), 0, .5 * k, .56 * k, [.5]), put(slab(.8 * k, .22 * k, .34 * k, .07 * k), 0, -.34 * k, .62 * k, [-.34]), ...both(x => [put(slab(.16 * k, .5 * k, .4 * k, .05 * k), x * .44 * k, .1 * k, .6 * k, [0, x * .5]), put(turned([[.16 * k, 0], [.15 * k, .2 * k], [.1 * k, .5 * k], [.02 * k, .82 * k]], 12), x * .48 * k, .6 * k, -.1 * k, [-.2, 0, x * -.42])])],
    dark: [put(ring(.36 * k, .075 * k, 34), 0, .16 * k, .68 * k), put(rod(.42 * k, .2 * k, 18), 0, -.66 * k, 0), ...both(x => [put(slab(.14 * k, .34 * k, .16 * k, .04 * k), x * .42 * k, -.72 * k, .24 * k, [.24, 0, x * .3]), put(slab(.14 * k, .34 * k, .16 * k, .04 * k), x * .42 * k, -.72 * k, -.3 * k, [-.24, 0, x * .3]), put(slab(.3 * k, .08 * k, .36 * k, .03 * k), x * .5 * k, -.9 * k * .88, .3 * k), put(slab(.3 * k, .08 * k, .36 * k, .03 * k), x * .5 * k, -.9 * k * .88, -.36 * k), put(rod(.09 * k, .46 * k, 12, .11 * k), x * .3 * k, .62 * k, -.66 * k, [-.6])]), ...[0, 1, 2, 3].map(i => put(slab(.5 * k, .035 * k, .05 * k, .01 * k), 0, (.3 - i * .1) * k, -.8 * k))],
    light: [put(ball(.3 * k, 26), 0, .16 * k, .68 * k), ...both(x => [put(rod(.07 * k, .03 * k, 12), x * .3 * k + 0, .83 * k, -.79 * k, [-.6]), put(slab(.05 * k, .05 * k, .36 * k, .012 * k), x * .3 * k, .74 * k, .06 * k)])],
    parts: [
      ...[-1, 1].map(x => ({
        at: [x * k * .98, -.05, .1] as [number, number, number], body: [put(slab(.34 * k, .78 * k, .86 * k, .1 * k, 3), 0, 0, 0), put(slab(.1 * k, .5 * k, .6 * k, .04 * k), x * .17 * k, .04 * k, 0), put(slab(.3 * k, .2 * k, .5 * k, .05 * k), 0, .42 * k, -.06 * k, [-.2])],
        dark: [put(rod(.12 * k, .5 * k, 16), 0, -.06 * k, .56 * k, [HALFTURN]), put(ring(.13 * k, .035 * k, 18), 0, -.06 * k, .8 * k), put(rod(.06 * k, .46 * k, 12), 0, .2 * k, .54 * k, [HALFTURN]), put(rod(.16 * k, .3 * k, 14), x * -.14 * k, 0, 0, [0, 0, HALFTURN])], light: [put(slab(.04 * k, .44 * k, .05 * k, .012 * k), x * .225 * k, .04 * k, .18 * k), put(slab(.04 * k, .44 * k, .05 * k, .012 * k), x * .225 * k, .04 * k, -.18 * k), put(rod(.085 * k, .02 * k, 14), 0, -.06 * k, .82 * k, [HALFTURN])],
      })),
      ...(k > 2 ? [[1.5, 1.3], [1.32, 1.9]].map(([r, tip]) => ({ at: [0, 0, 0] as [number, number, number], spin: [tip] as Spin, dark: [ring(r * k, .07 * k, 64, 9), ...around(8, a => put(slab(.24 * k, .2 * k, .2 * k, .04 * k), Math.cos(a) * r * k, Math.sin(a) * r * k, 0, [0, 0, a]))], light: [ring(r * k, .025 * k, 64, 7).translate(0, 0, .07 * k), ...around(8, a => put(slab(.08 * k, .22 * k, .08 * k, .015 * k), Math.cos(a) * (r + .1) * k, Math.sin(a) * (r + .1) * k, 0, [0, 0, a]))] })) : []),
    ],
  }),
}
export function forge(storm: Storm, stats: Record<string, { r: number; colour: number; body: number }>) {
  const { surfaces } = storm, gear = surfaces.wear(iron, { tile: .9 }), made = new Map<string, { shapes: [G, 'body' | 'dark' | 'light'][]; parts: { at: [number, number, number]; spin: Spin; shapes: [G, 'body' | 'dark' | 'light'][] }[] }>()
  const lights = Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, new T.MeshBasicMaterial({ color: new T.Color(s.colour).multiplyScalar(1.5), toneMapped: false })]))
  const fuse = (s: Shape) => (['body', 'dark', 'light'] as const).filter(k => s[k]?.length).map(k => [join(s[k]!), k] as [G, 'body' | 'dark' | 'light'])
  for (const [kind, { r }] of Object.entries(stats)) { const plan = (plans[kind] ?? plans.bruiser)(r); made.set(kind, { shapes: fuse(plan), parts: plan.parts.map(p => ({ at: p.at, spin: p.spin ?? [], shapes: fuse(p) })) }) }
  // Pickups and grenades, one shape each.
  const gift = { health: join([slab(.9, .3, .3, .09), slab(.3, .9, .3, .09), put(ring(.86, .05, 30), 0, 0, 0)]), shield: join([cut([[0, .72], [.56, .5], [.5, -.2], [0, -.74], [-.5, -.2], [-.56, .5]], .22, .05), put(ring(.92, .045, 30), 0, 0, 0)]), over: join([cut([[.16, .84], [-.42, -.1], [-.04, -.1], [-.16, -.84], [.42, .12], [.04, .12]], .24, .05), put(ring(.95, .045, 30), 0, 0, 0)]), bomb: join([ball(.8, 16), put(ring(.82, .09, 20), 0, 0, 0), put(ring(.82, .09, 20), 0, 0, 0, [HALFTURN]), put(rod(.24, .34, 10), 0, .9, 0)]) }
  return {
    gift,
    build(kind: string) {
      const s = stats[kind], g = new T.Group(), body = surfaces.wear(alloy, { tile: 1.1, tint: new T.Color(s.body).multiplyScalar(1.5).getHex(), loose: true }), paints = { body, dark: gear, light: lights[kind] }, { shapes, parts: plans } = made.get(kind)!
      const dress = (into: T.Object3D, list: [G, 'body' | 'dark' | 'light'][]) => { for (const [shape, k] of list) into.add(model(shape, paints[k], k !== 'light')) }
      dress(g, shapes)
      const parts = plans.map(({ at, spin, shapes }) => { const p = new T.Group(); p.position.set(...at); p.rotation.set(spin[0] ?? 0, spin[1] ?? 0, spin[2] ?? 0); dress(p, shapes); g.add(p); return p as T.Object3D })
      storm.land(g)
      return { g, body, parts }
    },
    dispose() { for (const { shapes, parts } of made.values()) for (const [g] of [...shapes, ...parts.flatMap(p => p.shapes)]) g.dispose(); for (const g of Object.values(gift)) g.dispose(); for (const m of Object.values(lights)) m.dispose() },
  }
}
