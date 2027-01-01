import * as T from 'three'
import { dice, look } from '../storm/air.ts'
import { ball, cable, cover, cut, fuse, join, model, put, ring, rock, rod, skirt, slab, smooth, turned } from '../storm/parts.ts'
import type { Palette } from '../storm/sky.ts'
import type { Storm } from '../storm/storm.ts'
import type { Recipe } from '../storm/surface.ts'
import type { Kind } from './powderKit.ts'

type G = T.BufferGeometry
const Q = Math.PI / 2
const sides = (run: (s: number) => G[]) => [-1, 1].flatMap(run)

export const snowfall: Recipe = { low: 0xccd9ea, high: 0xffffff, groove: 0xdbe5f3, grid: 'ribs', cells: [26, 1], deep: .05, seam: .1, bumps: [9, .5], ridges: [6, .22], grain: [70, 70, .16], vary: 0, rough: [.66, .24], seed: 31 }
const packed: Recipe = { low: 0xc6d4e8, high: 0xffffff, bumps: [7, .5], pits: [16, -.1], rough: [.74, .18], seed: 32 }
const bark: Recipe = { low: 0x2e1e16, high: 0x7a5640, groove: 0x150c08, grid: 'scales', cells: [7, 5], deep: .6, bumps: [12, .2], grain: [20, 4, .4], rough: [.86, .1], seed: 33 }
const needles: Recipe = { low: 0x0f3a30, high: 0x3f8a66, groove: 0x061a16, grid: 'scales', cells: [14, 14], deep: .7, bumps: [20, .2], grain: [40, 18, .5], rough: [.74, .18], seed: 34 }
const granite: Recipe = { low: 0x3a4152, high: 0x8c94a8, bumps: [7, .5], ridges: [5, .6], pits: [22, -.16], rough: [.84, .14], dirt: .4, seed: 35 }
const gold: Recipe = { low: 0xc98a1c, high: 0xffdc7a, bumps: [14, .08], scratches: .5, rough: [.26, .16], metal: [1, 0], seed: 36 }
const planks: Recipe = { low: 0x9c9ca2, high: 0xf0f0f4, groove: 0x2a2a30, grid: 'planks', cells: [6, 1], gap: .02, deep: .5, grain: [26, 3, .45], bumps: [9, .08], wear: .5, dirt: .3, rough: [.62, .2], seed: 37 }
const logs: Recipe = { low: 0x5a3623, high: 0xa9744c, groove: 0x26140b, bumps: [8, .12], grain: [3, 22, .7], rough: [.8, .14], dirt: .4, seed: 38 }
const steel: Recipe = { low: 0x6c7890, high: 0xc3ccdc, bumps: [20, .1], scratches: .9, wear: .5, rough: [.34, .2], metal: [.9, .1], seed: 39 }
const paint: Recipe = { low: 0xc8c8cc, high: 0xffffff, bumps: [18, .05], scratches: .5, wear: .5, dirt: .25, rough: [.4, .16], metal: [.05, .6], seed: 40 }
export const cloth: Recipe = { low: 0xb0b0b6, high: 0xffffff, groove: 0x707078, grid: 'weave', cells: [40, 40], deep: .45, bumps: [5, .5], rough: [.86, .1], seed: 41 }

export function forms(storm: Storm): Record<Kind, [G, T.Material[]]> {
  const { surfaces } = storm, snow = surfaces.wear(packed, { tile: 1.6 }), fir = surfaces.wear(needles, { tile: 1.2, side: T.DoubleSide }), stone = surfaces.wear(granite, { tile: 1.8 }), trunk = surfaces.wear(bark, { tile: .9 }), iron = surfaces.wear(steel, { tile: 1 }), tinted = surfaces.wear(paint, { tile: 1, vertexColors: true }), wood = surfaces.wear(planks, { tile: 1.4, vertexColors: true }), log = surfaces.wear(logs, { tile: 1.2 }), fabric = surfaces.wear(cloth, { tile: .5, vertexColors: true })
  // Things worth picking up glow a little by themselves, or nobody would find them in a storm.
  const shiny = surfaces.wear(gold, { tile: .8, emissive: 0xffa51f, glow: .5 }), lit = new T.MeshBasicMaterial({ vertexColors: true }), candy = surfaces.plain({ vertexColors: true, roughness: .22, metalness: .1, emissive: 0xffffff, emissiveIntensity: .0 })
  const bright = (g: G, colour: number, k = 1.6): [G, number] => [g, new T.Color(colour).multiplyScalar(k).getHex()]
  lit.color.setScalar(look.bloom ? 1.5 : 1)
  const firTiers = [[1.72, 1.5, 1.15], [1.5, 1.4, 1.85], [1.26, 1.35, 2.6], [1.02, 1.25, 3.35], [.76, 1.15, 4.1], [.48, 1.1, 4.85]], rider = (jacket: number, band: number, hat: number) => ({
    cloth: [[put(turned([[.13, 0], [.24, .06], [.25, .26], [.28, .44], [.2, .58], [.09, .64]], 14), 0, .84, -.06, [.12]), jacket], [put(ring(.255, .03, 18, 7), 0, 1.12, -.08, [Q + .12]), band], ...[-.19, .19].flatMap((x): [G, number][] => [[put(rod(.115, .46, 10, .13), x, .6, .0, [.16]), 0x29305a], [put(rod(.095, .36, 10, .1), x, .27, .04, [-.14]), 0x29305a], [put(rod(.085, .46, 9, .075), x * 2.1, 1.16, -.16, [-.7, 0, x * 2.6]), jacket], [put(ball(.075, 9), x * 2.66, .99, -.33), 0x1b2036]])] as [G, number][],
    gear: [[put(ball(.235, 16), 0, 1.72, -.1), hat], [put(slab(.34, .09, .12, .04), 0, 1.74, -.28), 0x1b2036], [put(slab(.3, .34, .16, .06), 0, 1.16, .16), 0x2a3350], ...[-.19, .19].flatMap((x): [G, number][] => [[put(slab(.11, .035, 1.7, .015), x, .03, -.05), 0x35e0ff], [put(slab(.11, .03, .26, .012), x, .1, -.99, [.5]), 0x35e0ff], [put(slab(.14, .16, .3, .05), x, .11, .02), 0x1b2036]])] as [G, number][],
    rods: [-.5, .5].flatMap(x => [put(rod(.014, 1.15, 6), x * 1.05, .74, -.05, [.5]), put(ring(.05, .01, 12, 5), x * 1.05, .28, .2, [Q + .5])]),
  })
  const other = rider(0x8d5bff, 0xffe066, 0xffe066), guest = rider(0x29c4a9, 0xfff1c4, 0xfff1c4), boulder = rock(5, 3, [1.2, .9, 1.05], 12, .08), ballShape = rock(9, 3, [1.25, 1.25, 1.25], 6, .06)
  const wedge = () => { const w = 2.7, l = 3.6, h = 1.9, p = [[-w, 0, l], [w, 0, l], [w, h, -l], [-w, h, -l], [-w, -1.6, -l], [w, -1.6, -l], [-w, -1.6, l], [w, -1.6, l]], g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([[0, 1, 2], [0, 2, 3], [3, 2, 5], [3, 5, 4], [0, 3, 4], [0, 4, 6], [1, 5, 2], [1, 7, 5]].flatMap(f => f.flatMap(i => p[i])), 3)); g.computeVertexNormals(); return g }
  return {
    tree: fuse([[trunk, [put(rod(.27, 1.5, 9, .17), 0, .42, 0), put(rod(.09, 4, 7, .03), 0, 2.9, 0), ...[0, 2, 4].map(k => put(rod(.1, .6, 6, .03), Math.cos(k) * .22, .02, Math.sin(k) * .22, [Math.sin(k) * .9, 0, -Math.cos(k) * .9]))]], [fir, firTiers.map(([r, h, y], i) => put(skirt(r, h, 9 - i, .3, .22), 0, y + .25, 0, [0, i * .9]))], [snow, [...firTiers.map(([r, h, y], i) => put(skirt(r * .76, h * .74, 9 - i, .34, .22), 0, y + .25 + h * .155, 0, [0, i * .9])), put(ball(.13, 8), 0, 5.62, 0)]]]),
    rock: fuse([[stone, [boulder.clone(), put(rock(6, 2, [.5, .36, .45], 9), 1.05, -.45, .5)]], [snow, [cover(boulder, .48, .07)]]]),
    coin: fuse([[shiny, [put(turned([[0, -.045], [.34, -.045], [.37, -.07], [.44, -.07], [.47, -.05], [.47, .05], [.44, .07], [.37, .07], [.34, .045], [0, .045]], 30), 0, 0, 0, [Q]), put(cut(Array.from({ length: 10 }, (_, i) => [Math.sin(i * .6283) * (i % 2 ? .11 : .25), Math.cos(i * .6283) * (i % 2 ? .11 : .25)] as [number, number]), .15, .012), 0, 0, 0)]]]),
    ramp: fuse([[snow, [wedge()]], [wood, [[put(slab(4.9, .12, 7.3, .04), 0, 1.0, -.02, [.257]), 0xff4f6d], ...[[-1.4, 1.5], [0, .2], [1.4, -1.1]].map(([, z], i): [G, number] => [put(cut([[-1.7, -.2], [0, .3], [1.7, -.2], [1.7, .22], [0, .72], [-1.7, .22]], .05, .01), 0, 1.0 - z * .264 + .05, z, [-Q + .262]), i % 2 ? 0xffffff : 0xffca29]), ...sides(s => [put(slab(.16, .3, 7.4, .05), s * 2.5, 1.1, -.02, [.257])]).map((g): [G, number] => [g, 0xffe9c9])]], [tinted, sides(s => [put(rod(.045, 2.4, 8), s * 2.72, 2.5, -3.3)]).map((g): [G, number] => [g, 0xffffff])], [fabric, [-1, 1].map((s): [G, number] => [put(cut([[0, 0], [.8, .18], [.76, -.28], [0, -.5]], .03, .008), s * 2.72 + (s < 0 ? 0 : 0), 3.5, -3.3, [0, s < 0 ? Math.PI : 0]), 0x22b8ff])]]),
    rail: fuse([[iron, [put(rod(.13, 15, 14), 0, .74, 0, [Q]), put(rod(.13, .9, 12), 0, .5, 7.7, [Q + .5]), ...[-6, -2, 2, 6].flatMap(z => [put(rod(.07, 1.7, 9), 0, -.14, z), put(slab(.36, .1, .36, .03), 0, .62, z)])]], [tinted, [[put(slab(.3, .07, 15, .03), 0, .86, 0), 0xffb52e], ...[-5, -3, -1, 1, 3, 5].map((z): [G, number] => [put(slab(.31, .074, .5, .02), 0, .862, z), 0xfff1c4])]], [snow, [-6, -2, 2, 6].map(z => put(ball(.5, 9), 0, -.95, z, [], [1, .6, 1]))]]),
    snowman: fuse([[snow, [put(rock(11, 3, [.64, .6, .62], 4, .03), 0, .5, 0), put(rock(12, 3, [.45, .43, .44], 4, .03), 0, 1.3, 0), put(rock(13, 3, [.33, .32, .32], 3, .02), 0, 1.93, 0)]], [trunk, sides(s => [put(rod(.035, .9, 6, .015), s * .7, 1.5, 0, [0, 0, s * -1]), put(rod(.018, .3, 5, .008), s * .98, 1.78, 0, [.5, 0, s * -.4])])], [tinted, [[put(rod(.075, .44, 9, .006), 0, 1.93, .5, [Q]), 0xff8a2b], ...[[-.11, 2.03, .29], [.11, 2.03, .29], [0, 1.42, .43], [0, 1.24, .44], [0, 1.06, .42]].map(([x, y, z]): [G, number] => [put(ball(.04, 7), x, y, z), 0x14182a]), [put(turned([[0, 0], [.42, 0], [.43, .035], [.25, .05], [.24, .36], [.22, .39], [0, .39]], 18), 0, 2.16, 0, [-.1]), 0x232742], [put(ring(.245, .03, 18, 6), 0, 2.25, 0, [Q]), 0xff4f6d]]], [fabric, [[put(ring(.34, .085, 20, 8), 0, 1.62, 0, [Q]), 0xff4f6d], [put(slab(.16, .5, .06, .02), .18, 1.36, .36, [.1, 0, .2]), 0xff4f6d]]]]),
    gate: fuse([[tinted, [-1, 1].flatMap((x): [G, number][] => [[put(rod(.06, 2.9, 9), x * 3.1, 1.3, 0), 0xffffff], ...[.3, 1.1].map((y): [G, number] => [put(rod(.066, .34, 9), x * 3.1, y, 0), 0x22b8ff])])], [fabric, [-1, 1].map((x): [G, number] => [put(cut([[0, .42], [.56, .38], [1.1, .42], [1.1, -.4], [.56, -.44], [0, -.4]], .05, .012), x * 3.05 - (x > 0 ? 1.1 : 0), 2.2, 0), 0x22b8ff])], [snow, [-1, 1].map(x => put(ball(.3, 9), x * 3.1, .02, 0, [], [1, .5, 1]))]]),
    star: fuse([[lit, [bright(cut(Array.from({ length: 10 }, (_, i) => [Math.sin(i * .6283) * (i % 2 ? .3 : .68), Math.cos(i * .6283) * (i % 2 ? .3 : .68)] as [number, number]), .24, .05), 0x6ff0ff, 1)]], [iron, [ring(.94, .05, 34), ring(1.02, .018, 34)]]]),
    magnet: fuse([[candy, [[put(ring(.5, .19, 26, 12, Math.PI), 0, .06, 0, [0, 0, Math.PI]), 0xff3d5e]]], [iron, [-.5, .5].map(x => put(rod(.19, .34, 16), x, .24, 0))], [lit, [-.5, .5].map(x => bright(put(ring(.25, .03, 18, 6), x, .46, 0, [Q]), 0xffd0da, 1))]]),
    shield: fuse([[lit, [bright(cut([[0, .5], [.4, .36], [.36, -.14], [0, -.54], [-.36, -.14], [-.4, .36]], .2, .05), 0x7dffb0, 1)]], [iron, [ring(.78, .05, 30), put(ring(.78, .05, 30), 0, 0, 0, [0, Q])]]]),
    skier: fuse([[fabric, other.cloth], [tinted, other.gear], [iron, other.rods]]),
    ball: fuse([[snow, [ballShape]], [stone, [[.8, .5, .7], [-.7, .8, -.3], [.1, -.9, .8], [-.5, -.4, .95], [.4, .7, -.9]].map(([x, y, z], i) => put(rock(20 + i, 2, [.3, .24, .28], 8), x, y, z))]]),
    pole: fuse([[tinted, [[put(rod(.07, 2.6, 9), 0, 1.1, 0), 0xff5a2e], ...[1.5, .7].map((y): [G, number] => [put(rod(.076, .4, 9), 0, y, 0), 0xffffff])]], [fabric, [[put(cut([[0, .3], [.88, 0], [0, -.3]], .05, .012), .06, 2.1, 0), 0xffca29]]], [snow, [put(ball(.28, 9), 0, .02, 0, [], [1, .5, 1])]]]),
    arch: fuse([[fabric, [...[-1, 1].flatMap((x): [G, number][] => [[put(new T.CapsuleGeometry(.72, 5, 8, 20), x * 8.6, 2.6, 0), x < 0 ? 0xff4f6d : 0x22b8ff], ...[.6, 2.1, 3.6].map((y): [G, number] => [put(ring(.72, .05, 24, 7), x * 8.6, y, 0, [Q]), 0xffffff])]), [put(new T.CapsuleGeometry(.72, 15.6, 8, 20), 0, 6, 0, [0, 0, Q]), 0xffca29], ...[-6, -3, 0, 3, 6].map((x): [G, number] => [put(ring(.72, .05, 24, 7), x, 6, 0, [0, Q]), 0xffffff]), [put(slab(9, 1.1, .08, .03), 0, 4.75, .3), 0x232a52]]], [iron, [-1, 1].flatMap(x => [put(rod(.02, 5, 5), x * 10.2, 2.6, 1.2, [.25, 0, x * .5]), put(slab(1.9, .3, 1.9, .08), x * 8.6, -.2, 0)])]]),
    cabin: fuse([[log, [...Array.from({ length: 9 }, (_, i) => i).flatMap(i => [...[-2.1, 2.1].map(z => put(rod(.2, 5.9, 8), 0, .02 + i * .36, z, [0, 0, Q])), ...[-2.6, 2.6].map(x => put(rod(.2, 4.9, 8), x, .2 + i * .36, 0, [Q]))]), ...[-2.05, 2.05].map(z => cut([[-2.6, 0], [2.6, 0], [0, 2.1]], .3, .02).translate(0, 3.1, z))]], [wood, [[put(slab(1.1, 1.9, .14, .03), 0, .85, 2.34), 0x8a5b3a], ...[-.62, .62].map((x): [G, number] => [put(slab(.14, 2.1, .2, .03), x, .9, 2.36), 0xd9b48a]), ...[-1.75, 1.75].flatMap((x): [G, number][] => [[put(slab(1.3, .14, .2, .03), x, 1.0, 2.34), 0xd9b48a], [put(slab(1.3, .14, .2, .03), x, 2.1, 2.34), 0xd9b48a], ...[-.62, 0, .62].map((o): [G, number] => [put(slab(.09, 1.1, .18, .02), x + o, 1.55, 2.36), 0xd9b48a])]), [put(slab(2.4, .16, 1.3, .03), 0, -.1, 2.95), 0x9a6b48], ...sides(s => [put(slab(4.1, .16, 5.9, .04), s * 1.72, 4.0, 0, [0, 0, s * -.72])]).map((g): [G, number] => [g, 0x6a4632])]], [snow, [...sides(s => [put(slab(4.2, .36, 6, .16, 3), s * 1.68, 4.24, 0, [0, 0, s * -.72])]), put(slab(1, .26, 1, .1), 1.5, 6.1, .4), put(ball(1, 14), -3, -.1, 1.6, [], [1.2, .5, 2])]], [stone, [put(slab(.8, 2.3, .8, .07), 1.5, 4.9, .4), put(slab(.95, .16, .95, .05), 1.5, 5.9, .4), put(slab(5.9, .5, 4.9, .1), 0, -.35, 0)]], [iron, [-2.6, -1.9, -1.2, .7, 1.5, 2.3].map((x, i) => put(rod(.05, .3 + i % 3 * .16, 6, .004), x, 2.42 - i % 3 * .08, 2.98, [Math.PI]))]]),
    window: fuse([[lit, [...[-1.75, 1.75].map(x => bright(put(slab(1.16, 1, .06, .01), x, 1.55, 2.28), 0xffb04a, 1)), ...[-1.1, 1.1].map(z => bright(put(slab(.06, .95, .9, .01), -2.83, 1.55, z), 0xffb04a, 1)), bright(put(ball(.14, 12), 0, 2.25, 2.62), 0xffd79a, 1)]]]),
    pylon: fuse([[iron, [...[-1, 1].flatMap(x => [-1, 1].map(z => put(rod(.09, 11, 7, .06), x * .42, 5, z * .42, [z * -.045, 0, x * .045]))), ...Array.from({ length: 9 }, (_, i) => i).flatMap(i => [0, Q, Math.PI, -Q].map(a => put(put(rod(.035, 1.5, 5), 0, .6 + i * 1.12, .62 - i * .042, [0, 0, i % 2 ? .9 : -.9]), 0, 0, 0, [0, a]))), put(slab(5.4, .26, .4, .06), 0, 10.3, 0), put(slab(5.4, .1, .7, .03), 0, 10.5, 0), put(slab(1.6, .5, 1.6, .1), 0, -.2, 0)]], [tinted, [-2.4, 2.4].flatMap(x => [-.5, -.17, .17, .5].map((z): [G, number] => [put(rod(.15, .12, 14), x, 10.02, z, [0, 0, Q]), 0xffca29]))], [snow, [put(slab(5.3, .14, .5, .06), 0, 10.6, 0)]]]),
    chair: fuse([[iron, [cable([[0, 0, 0], [.06, -.7, 0], [.02, -1.3, .3], [0, -1.6, .34]], .045, 14, 7), ...sides(s => [put(rod(.03, .9, 7), s * .84, -1.9, .1, [.5]), put(rod(.025, .9, 6), s * .84, -1.82, -.16, [Q])]), put(rod(.025, 1.7, 6), 0, -1.72, -.55, [0, 0, Q])]], [tinted, [[put(slab(1.7, .12, .62, .05), 0, -2.1, 0), 0xff4f6d], [put(slab(1.7, .78, .1, .05), 0, -1.72, .32, [.12]), 0xff4f6d]]], [fabric, guest.cloth.map(([g, c]): [G, number] => [put(g, -.4, -2.5, -.1, [], .92), c])], [fabric, guest.gear.map(([g, c]): [G, number] => [put(g, -.4, -2.5, -.1, [], .92), c])]]),
    cable: fuse([[iron, [put(rod(.05, 1, 7), 0, 0, 0, [Q])]]]),
  }
}

// Mountains all the way round, standing in the fjord.
export function range(storm: Storm) {
  const AROUND = 190, ROWS = 15, roll = dice(77), bumps = Array.from({ length: 46 }, () => ({ a: roll() * 6.283, w: .05 + roll() * .13, h: 34 + roll() ** 2 * 96, r: 318 + roll() * 70 })), pos: number[] = [], faces: number[] = [], noise = (x: number, y: number) => Math.sin(x * 1.7 + Math.sin(y * 1.3) * 1.9) * Math.cos(y * 2.1 + Math.sin(x * .9)) * .5 + .5
  for (let r = 0; r <= ROWS; r++) for (let i = 0; i < AROUND; i++) {
    const a = i / AROUND * 6.2832 + (r % 2) * .016, far = 236 + r * 15, x = Math.cos(a) * far, z = Math.sin(a) * far
    let h = -30
    for (const b of bumps) { const d = Math.abs(Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a))) / b.w, e = Math.abs(far - b.r) / 74, k = 1 - Math.hypot(d * .62, e); if (k > 0) h = Math.max(h, -26 + b.h * k ** 1.25 * 1.25) }
    const ridge = 1 - Math.abs(noise(x * .034, z * .034) * 2 - 1), fine = 1 - Math.abs(noise(x * .11 + 4, z * .11) * 2 - 1)
    if (h > -28) h += (ridge * 13 + fine * 5 - 8) * Math.min(1, (h + 28) / 26)
    pos.push(x, h, z)
  }
  for (let r = 0; r < ROWS; r++) for (let i = 0; i < AROUND; i++) { const j = (i + 1) % AROUND, a = r * AROUND; faces.push(a + i, a + j, a + AROUND + i, a + j, a + AROUND + j, a + AROUND + i) }
  let g: G = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(faces)
  g = smooth(g, .55)
  // Snow holds on the gentle faces. Steep ones are bare rock.
  const n = g.attributes.normal, p = g.attributes.position, tints = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2), c = new T.Color(), d = new T.Color()
  for (let i = 0; i < p.count; i++) { const hold = T.MathUtils.smoothstep(n.getY(i) + p.getY(i) * .0024 + (noise(p.getX(i) * .2, p.getY(i) * .2) - .5) * .3, .5, .74); c.setHex(0x4a546c).lerp(d.setHex(0xf3f8ff), hold).toArray(tints, i * 3); uv[i * 2] = p.getX(i) + p.getZ(i); uv[i * 2 + 1] = p.getY(i) * 1.4 }
  g.setAttribute('color', new T.BufferAttribute(tints, 3))
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  const skin = storm.surfaces.wear({ low: 0xb0b6c2, high: 0xffffff, bumps: [5, .5], ridges: [4, .9], rough: [.84, .14], seed: 44 }, { tile: 62, vertexColors: true, relief: 1.3, soak: .2 })
  skin.fog = false
  const mesh = new T.Mesh(g, skin)
  mesh.frustumCulled = false
  return mesh
}

// The rider. Everything that bends or turns keeps the joints it always had.
export function dressRider(storm: Storm) {
  const { surfaces } = storm, jacket = surfaces.wear(cloth, { tile: .42, tint: 0xff4f6d }), trousers = surfaces.wear(cloth, { tile: .5, tint: 0x2b3560 }), deck = surfaces.wear(paint, { tile: .9, tint: 0xffca29, clear: .9 }), shell = surfaces.wear(paint, { tile: .5, tint: 0x31d0ff, clear: .9 })
  const dark = surfaces.wear({ low: 0x12162a, high: 0x2c3350, bumps: [20, .14], rough: [.66, .18], seed: 46 }, { tile: .4 }), pale = surfaces.wear(cloth, { tile: .4, tint: 0xf4f6ff }), iron = surfaces.wear(steel, { tile: .5 }), lens = surfaces.plain({ color: 0xff8a2a, roughness: .05, metalness: .85, emissive: 0xff6a10, emissiveIntensity: .12 })
  const rider = new T.Group(), body = new T.Group(), board = new T.Group(), torso = new T.Group(), add = (into: T.Object3D, piles: [T.Material, G[]][]) => { for (const [m, list] of piles) into.add(model(join(list), m)) }
  const plank = (w: number, thick: number, lift: number) => { const g = new T.BoxGeometry(1, thick, 1.84, 6, 1, 40), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), t = Math.abs(z) / .92, end = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - .78) / .22) ** 2)), side = w * (.86 + .14 * Math.min(1, t * 1.3) ** 2) * end; p.setXYZ(i, p.getX(i) * side, p.getY(i) + lift + Math.max(0, t - .66) ** 2 * 1.5, z) } g.computeVertexNormals(); return g }
  add(board, [[deck, [plank(.3, .03, .06)]], [iron, [plank(.312, .008, .044)]], [dark, [-.3, .3].flatMap(z => [put(slab(.3, .035, .16, .015), 0, .09, z), put(slab(.03, .2, .15, .014), -.13, .2, z, [0, 0, .16]), put(ring(.085, .016, 16, 6, Math.PI), .03, .17, z, [0, 0, 0], [1, .9, 1]), put(rod(.05, .02, 12), 0, .085, z)])]])
  const limbs = [-.3, .3].map(z => { const leg = new T.Group(); leg.position.set(0, .42, z); add(leg, [[trousers, [put(rod(.12, .36, 12, .135), .0, .2, 0, [0, 0, -.16]), put(rod(.105, .36, 12, .115), .01, -.14, 0, [0, 0, .14]), put(ball(.125, 12), .035, .03, 0)]], [dark, [put(slab(.06, .15, .14, .03), .13, .03, 0)]]]); body.add(leg); return leg as T.Object3D })
  add(body, [[dark, [-.3, .3].flatMap(z => [put(slab(.3, .1, .16, .04), .04, .145, z), put(slab(.17, .18, .16, .05), -.02, .24, z), put(slab(.34, .035, .18, .015), .035, .1, z)])], [pale, [-.3, .3].map(z => put(ring(.095, .018, 14, 6), -.01, .31, z, [Q]))]])
  torso.position.y = .72
  body.add(torso)
  const coat = turned([[.1, -.06], [.23, -.03], [.25, .06], [.235, .2], [.265, .4], [.24, .5], [.14, .58], [.1, .64]], 20).scale(1, 1, 1.08)
  add(torso, [[jacket, [coat, put(turned([[.13, 0], [.19, .05], [.2, .13], [.15, .19]], 16), -.06, .55, 0, [0, 0, .35]), ...sides(s => [put(slab(.05, .13, .14, .02), .225, .1, s * .12, [0, s * -.3])])]], [pale, [put(ring(.252, .03, 24, 7), 0, .29, 0, [Q], [1, 1.08, 1]), put(slab(.02, .5, .025, .006), .256, .28, 0)]], [dark, [put(slab(.17, .42, .34, .06, 3), -.3, .3, 0), put(slab(.09, .2, .26, .03), -.41, .24, 0), ...sides(s => [put(ring(.26, .022, 20, 6, 3.4), -.03, .3, s * .14, [0, 0, -1.6])])]], [iron, sides(s => [put(rod(.012, .2, 6), -.3, .53, s * .1)])]])
  const head = new T.Group()
  head.position.set(.02, .82, 0)
  add(head, [[shell, [put(ball(.24, 24), 0, .02, 0, [], [1, .96, .92]), put(slab(.4, .05, .06, .02), -.01, .235, 0), ...sides(s => [put(slab(.3, .04, .05, .016), -.02, .215, s * .09, [s * .4])])]], [dark, [put(ring(.225, .03, 26, 7), .0, .02, 0, [0, Q, 0], [1, .92, 1]), put(slab(.13, .16, .36, .06), .15, .02, 0), put(slab(.12, .12, .24, .05), .13, -.13, 0), ...sides(s => [put(rod(.07, .05, 14), 0, -.02, s * .215, [Q])])]], [lens, [put(slab(.06, .115, .32, .045, 3), .215, .025, 0)]], [pale, [put(ring(.12, .05, 18, 8), .02, -.22, 0, [Q])]]])
  torso.add(head)
  const arms = [-1, 1].map(s => { const g = new T.Group(); g.position.set(0, .5, s * .22); add(g, [[jacket, [put(ball(.105, 12), 0, -.02, 0), put(rod(.08, .28, 11, .1), 0, -.15, 0), put(ball(.085, 10), .0, -.29, 0), put(rod(.07, .22, 11, .082), .015, -.39, 0, [0, 0, .1])]], [dark, [put(rod(.085, .07, 12), .02, -.5, 0), put(ball(.082, 10), .03, -.58, 0, [], [1, 1.25, .85]), put(rod(.026, .1, 7), .09, -.57, 0, [0, 0, 1])]]]); torso.add(g); return g })
  const scarf = [0, 1, 2, 3].map(i => model(join([slab(.14, .045, .2, .018)]), i % 2 ? pale : deck))
  rider.add(board, body)
  // A flare burns on the backpack. It is the one warm light on the mountain.
  const flare = new T.Group(), stick = model(join([put(rod(.022, .3, 8), 0, 0, 0), put(rod(.03, .05, 8), 0, .15, 0)]), iron), tip = new T.Mesh(ball(.055, 12), new T.MeshBasicMaterial({ color: new T.Color(0xffa24a).multiplyScalar(look.bloom ? 2.2 : 1.6), toneMapped: false }))
  tip.position.y = .21
  flare.add(stick, tip)
  flare.position.set(-.34, .62, .12)
  flare.rotation.set(.25, 0, .25)
  torso.add(flare)
  const dress = (outfit: readonly number[]) => [jacket, trousers, deck, shell].forEach((m, i) => m.color.setHex(outfit[i]))
  return { rider, body, board, torso, head, arms, limbs, scarf, tip, dress }
}

// The same five hours, each with the weather closing in.
export const storms: Palette[] = [
  { low: 0xffbe8c, mid: 0x6f8fc8, high: 0x2b4478, sun: 0xffb878, dark: 0x1f2d4a, lit: 0xa9bfe6, under: 0xaac0e8, cover: .8, power: 1.4, gap: .95 }, { low: 0xcfe2f8, mid: 0x7496d0, high: 0x304f88, sun: 0xffe9d0, dark: 0x273857, lit: 0xb6caec, under: 0xb4c9ec, cover: .8, power: 1.5, gap: .85 },
  { low: 0xff9a58, mid: 0x5c4c94, high: 0x241f54, sun: 0xff9a44, dark: 0x22183c, lit: 0xb287b4, under: 0xa08cc4, cover: .8, power: 1.35, gap: 1.2 }, { low: 0xe87f9c, mid: 0x443f8a, high: 0x181a44, sun: 0xff8fa8, dark: 0x171838, lit: 0x7c78c4, under: 0x7c7cc2, cover: .8, power: 1.3, gap: 1.1 },
  { low: 0x3f86c8, mid: 0x162a60, high: 0x080d2a, sun: 0xa4d0ff, dark: 0x0b1330, lit: 0x4a6eae, under: 0x3a5a90, cover: .74, power: 1.3, gap: 1.05, stars: .8 },
]
export const clearDay = /* glsl */`float h1(vec2 v){ return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453); }
float n1(vec2 v){ vec2 i=floor(v),f=fract(v); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y); }
vec3 clearSky(vec3 d){ vec3 c = mix(uLow, uHigh, smoothstep(-.24,.5,d.y)); float a = distance(d,uSunAt), t = uTime; c += uSunTint * (.55*smoothstep(.6,.0,a)) + uSunTint * smoothstep(.058,.052,a);
  if (uCover > 0.) return mix(uLow, uHigh, smoothstep(-.1,.45,d.y)) + uSunTint * .3 * smoothstep(.7,.0,a);
  float band = n1(vec2(atan(d.x,-d.z)*3.+t*.05, 1.)), aur = smoothstep(.16,.0,abs(d.y-.27-band*.2)) * n1(vec2(atan(d.x,-d.z)*24., d.y*3.+t*.2)); c += aur * uStars * vec3(.12,.85,.5);
  float cl = smoothstep(.52,.8,n1(d.xz/(d.y+.32)*2.4+t*.01)*.65+n1(d.xz/(d.y+.32)*6.)*.35) * smoothstep(-.02,.18,d.y); return mix(c, mix(uLow,vec3(1.),.5), cl*.6*(1.-uStars)); }`
