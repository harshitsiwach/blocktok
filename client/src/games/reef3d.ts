import * as T from 'three'
import { COLS, ROWS } from '../../../shared/games/reef.ts'
import { airCode, dice, look } from '../storm/air.ts'
import { ball, cable, crowd, cut, fuse, join, model, put, ring, rock, rod, slab, turned } from '../storm/parts.ts'
import type { StormLook } from '../storm/storm.ts'
import type { Build } from './field.ts'

type G = T.BufferGeometry
type Piece = [G, number]
const Q = Math.PI / 2, TAU = Math.PI * 2, N = COLS * ROWS
export const weather: StormLook = {
  palette: look.sky ? { low: 0x7fe0d6, mid: 0x2b7f98, high: 0x082838, sun: 0xffcf8a, dark: 0x08202c, lit: 0x7fc2cc, under: 0x0e3a48, cover: .78, power: 1.2, gap: .95 } : { low: 0x8ff0ea, mid: 0x2aa6c0, high: 0x0c4a7a, sun: 0xffffff, dark: 0, lit: 0, under: 0x1a6a8a },
  sunAt: [-.4, .12, -1], radius: 1100, mist: [.0034, .04, -4], rain: { drops: 2000, splashes: 620, area: 24, box: [30, 18, 30] },
  sea: { level: -3.4, deep: 0x04202c, shallow: 0x1f9a9c, glow: 0x5fd8c4, size: 2.7, frothy: 1.25, shelter: 'return .2 + .8 * smoothstep(14., 70., -p.y);' }, grade: { exposure: 1.12, contrast: 1.12, colour: 1.16, shadows: [.92, 1, 1.08], lights: [1.05, 1, .95], bloom: .5, from: 1.1 },
}

const mirrored = (run: (x: number) => Piece[]) => [-1, 1].flatMap(run), fin = (points: [number, number][], thick = .05) => cut(points, thick, .015)
const face = (y: number, z: number, wide = .1) => mirrored(x => [[put(ball(.052, 14), x * wide, y, z, [], [.86, 1.15, .7]), 0x0c0d1c]])
const glints = (y: number, z: number, wide = .1): G[] => [-1, 1].flatMap(x => [put(ball(.018, 8), x * wide + .016, y + .024, z + .034), put(ball(.009, 6), x * wide - .014, y - .02, z + .036)])
const smile = (y: number, z: number): Piece[] => [[put(ring(.042, .011, 14, 6, Math.PI), 0, y, z, [0, 0, Math.PI]), 0x3a0c1c], [put(ball(.026, 10), 0, y - .026, z - .008, [], [1, .7, .5]), 0xff6f86], ...mirrored(x => [[put(ball(.034, 10), x * .17, y + .005, z - .045, [], [1.1, .7, .5]), 0xff8f9c]])]
// Five creatures, each with a face, fins and a body of its own. Skin first, then the dark shine of the eyes.
const creatures: [skin: Piece[], dark: Piece[], light: G[]][] = [
  [[[put(ball(1, 26), 0, 0, 0, [], [.29, .25, .24]), 0xff7a1f], ...[-.1, .13].map((x): Piece => [put(ring(.222 - Math.abs(x) * .2, .028, 30, 9), x, 0, 0, [0, Q], [1, 1.05, 1]), 0xfff6ea]), [put(fin([[0, 0], [.17, .17], [.13, .02], [.17, -.17]]), .25, 0, -.02), 0xff6a14], [put(fin([[-.12, 0], [.02, .15], [.14, .1], [.12, 0]]), 0, .2, 0), 0xff5a10], ...mirrored((x): Piece[] => [[put(fin([[0, 0], [.1, .06], [.12, -.06]]), x * .02, -.12, .2, [.5, 0, x > 0 ? 0 : Math.PI]), 0xff8f3a]])], face(.05, .215, .085), glints(.05, .215, .085)],
  [[[put(ball(1, 26), -.02, 0, 0, [], [.29, .24, .25]), 0x1f9bff], [put(ball(1, 22), -.02, -.045, .02, [], [.27, .2, .245]), 0xe6fbff], [cable([[.2, -.02, 0], [.29, .06, 0], [.31, .17, 0]], .06, 12, 9), 0x1f9bff], [put(fin([[0, -.03], [-.13, .1], [0, .06], [.13, .1]]), .31, .17, 0), 0x1583e6], ...mirrored((x): Piece[] => [[put(fin([[0, 0], [.13, -.1], [.02, -.1]]), x * .2, -.07, .1, [0, x > 0 ? -.5 : Math.PI + .5]), 0x1583e6]]), ...[-1, 0, 1].map((x): Piece => [cable([[-.02, .22, 0], [-.02 + x * .03, .3, 0], [-.02 + x * .09, .31 + (x ? 0 : .04), 0]], .012, 8, 6), 0xd6f6ff])], face(.035, .222), glints(.035, .222)],
  [[[put(ball(1, 26), 0, -.02, 0, [], [.28, .24, .25]), 0x3fd34a], [put(ball(1, 20), 0, -.08, .05, [], [.2, .16, .21]), 0xc8f78e], ...mirrored((x): Piece[] => [[put(ball(.075, 16), x * .14, .2, .04), 0x3fd34a], [put(ball(1, 14), x * .25, -.16, .06, [], [.1, .07, .12]), 0x2fb83c], ...[-1, 0, 1].map((k): Piece => [put(ball(.03, 8), x * .28 + k * .045, -.215, .15), 0x2fb83c])]), ...[[-.05, .1], [.05, .1], [0, .15]].map(([x, y]): Piece => [put(ball(.018, 8), x, y, .225), 0x1f8f34])], face(.03, .222, .12), glints(.03, .222, .12)],
  [[[put(ball(1, 26), 0, .06, 0, [], [.25, .24, .24]), 0xff5fb8], ...Array.from({ length: 8 }, (_, i): Piece => { const a = i / 8 * TAU, x = Math.cos(a), z = Math.sin(a); return [cable([[x * .12, -.08, z * .12], [x * .2, -.17, z * .2], [x * .27, -.22, z * .25], [x * .32, -.17, z * .29]], .05, 12, 8), i % 2 ? 0xf04aa6 : 0xff74c2] }), ...Array.from({ length: 5 }, (_, i): Piece => [put(ball(.022, 8), Math.cos(i * 1.3) * .12, .24 - i % 2 * .03, .1 + Math.sin(i * 1.3) * .06), 0xffb0dc])], face(.07, .215), glints(.07, .215)],
  [[[put(cut(Array.from({ length: 10 }, (_, i): [number, number] => { const r = i % 2 ? .17 : .33; return [Math.sin(i * TAU / 10) * r, Math.cos(i * TAU / 10) * r] }), .3, .1), 0, 0, 0), 0xffc81c], [put(ball(1, 20), 0, 0, .09, [], [.17, .17, .11]), 0xffd84a], ...Array.from({ length: 5 }, (_, i): Piece => [put(ball(.024, 8), Math.sin(i * TAU / 5) * .22, Math.cos(i * TAU / 5) * .22, .145), 0xff8a2a])], face(.03, .175, .08), glints(.03, .175, .08)],
]
const tints = [0xff9a3c, 0x3fb4ff, 0x6fe86a, 0xff7ad0, 0xffe04a]

// Coral grows in forks, a little thinner every time.
function coral(seed: number, high: number): G {
  const roll = dice(seed), out: G[] = [], grow = (at: T.Vector3, way: T.Vector3, long: number, r: number, left: number) => {
    const end = at.clone().addScaledVector(way, long), mid = at.clone().lerp(end, .5).add(new T.Vector3((roll() - .5) * long * .25, 0, (roll() - .5) * long * .25))
    out.push(cable([at.toArray(), mid.toArray(), end.toArray()], r, 5, 6), ball(r * 1.05, 7).translate(...end.toArray()))
    if (left) for (let i = 0; i < 2 + Math.floor(roll() * 1.6); i++) grow(end, new T.Vector3(way.x + (roll() - .5) * 1.5, way.y * .8 + .35 + roll() * .3, way.z + (roll() - .5) * 1.5).normalize(), long * (.62 + roll() * .2), r * .74, left - 1)
  }
  grow(new T.Vector3(), new T.Vector3(0, 1, 0), high * .34, high * .055, 3)
  return join(out)
}

export const build: Build<'reef'> = ({ storm, scene, eye, game, session }) => {
  const { surfaces } = storm, board = new T.Group(), m = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3(), c = new T.Color(), e = new T.Euler()
  const sun = new T.DirectionalLight(0xfff0d8, look.sky ? 2.3 : 2.6)
  sun.position.set(-5, 8, 9)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 })
  sun.shadow.normalBias = .02
  board.add(sun, sun.target)
  storm.air.uKeyAt.value.set(-.4, .3, -1).normalize()
  storm.air.uKeyTint.value.set(0xffd0a0).multiplyScalar(.8)
  scene.add(board, new T.HemisphereLight(0xffffff, 0x3aa0b0, look.sky ? .3 : 1.5))

  // A driftwood frame with brass corners, and a tide pool set into it.
  const wood = surfaces.wear({ low: 0x3c2a20, high: 0x9a7450, groove: 0x160e08, bumps: [9, .2], grain: [26, 3, .8], wear: .35, dirt: .5, rough: [.7, .18], seed: 81 }, { tile: 1.5 }), brass = surfaces.wear({ low: 0x8a5a1c, high: 0xf2c86a, bumps: [14, .16], scratches: .6, rough: [.3, .2], metal: [1, 0], seed: 82 }, { tile: 1 }), bed = surfaces.wear({ low: 0x0a3a48, high: 0x1f7482, groove: 0x041c24, bumps: [5, .5], ridges: [7, .3], pits: [14, -.14], rough: [.34, .2], dirt: .4, seed: 83 }, { tile: 4, soak: 1 }), rope = surfaces.wear({ low: 0x8a7448, high: 0xe0cc9a, groove: 0x4a3c1e, grid: 'ribs', cells: [12, 12], deep: .6, rough: [.9, .08], seed: 84 }, { tile: .5 })
  const W = COLS + .27, H = ROWS + .27, rail = (long: number) => { const g = slab(long, .34, .5, .1, 3); return g }
  board.add(model(join([put(slab(W + .1, H + .1, .2, .05), 0, 0, -.62)]), bed), model(join([put(rail(W + .5), 0, H / 2 + .14, -.3), put(rail(W + .5), 0, -H / 2 - .14, -.3), put(rail(H + .5), W / 2 + .14, 0, -.3, [0, 0, Q]), put(rail(H + .5), -W / 2 - .14, 0, -.3, [0, 0, Q])]), wood))
  board.add(model(join([-1, 1].flatMap(x => [-1, 1].flatMap(y => [put(slab(.95, .4, .56, .06), x * (W / 2 - .18), y * (H / 2 + .14), -.3), put(slab(.4, .95, .56, .06), x * (W / 2 + .14), y * (H / 2 - .18), -.3), ...[[-.5, .14], [.14, -.5], [.14, .14]].map(([a, b]) => put(ball(.055, 10), x * (W / 2 + a), y * (H / 2 + b), 0))]))), brass), model(join([-1, 1].flatMap(x => [1.6, 0, -1.6].flatMap(y => [0, 1, 2].map(i => put(ring(.3, .045, 18, 7), x * (W / 2 + .14), y + i * .09, -.3, [Q], [1, 1.25, 1]))))), rope))

  // Creatures, each in a bubble of glass.
  const skin = surfaces.wear({ low: 0xd6d6da, high: 0xffffff, bumps: [14, .1], pits: [30, .06], rough: [.34, .12], seed: 85 }, { tile: .7, vertexColors: true, clear: .8, soak: .2 }), dark = surfaces.plain({ vertexColors: true, roughness: .08 }, { soak: .2 }), light = new T.MeshBasicMaterial({ color: 0xffffff })
  const kinds = creatures.map(([a, b, g]) => { const mesh = crowd(...(fuse([[skin, [...a, ...smile(-.045, .23)]], [dark, b], [light, g]]) as unknown as [G, T.Material]), N); board.add(mesh); return mesh })
  const glass = new T.ShaderMaterial({
    uniforms: { ...storm.air }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, toneMapped: false,
    vertexShader: 'varying vec3 n, at, tint; void main(){ mat4 w = modelMatrix * instanceMatrix; vec4 p = w * vec4(position, 1.); at = p.xyz; n = mat3(w) * normal; tint = instanceColor; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `varying vec3 n, at, tint; ${airCode} void main(){ vec3 N = normalize(n), V = normalize(cameraPosition - at); float rim = pow(1. - abs(dot(N, V)), 2.4); vec3 R = reflect(-V, N), c = textureLod(uSky, toUV(normalize(vec3(R.x, abs(R.y) + .05, R.z))), 1.5).rgb * uSkyPower * (.05 + rim * .55) + tint * rim * .5;
      vec3 L = normalize(vec3(-.55, .75, .62)), h = normalize(L + V); c += vec3(1.) * (smoothstep(.985, .995, dot(N, h)) * .8 + smoothstep(.97, .975, dot(N, normalize(vec3(.5, -.62, .7)))) * .12); vec3 l = uLampAt - at; c += uLampTint * pow(max(dot(N, normalize(normalize(l) + V)), 0.), 60.) * 2.4 / (1. + dot(l, l) * .1); float a = .02 + .4 * rim; gl_FragColor = vec4(c, a); }`,
  }), bubbles = crowd(new T.SphereGeometry(.46, 32, 22), glass, N, false), chosen = crowd(ring(.485, .034, 40, 9), new T.MeshBasicMaterial({ toneMapped: false }), N, false), bursts = crowd(ring(1, .03, 40, 7), new T.MeshBasicMaterial({ color: 0xbfffff, transparent: true, opacity: .8, depthWrite: false, toneMapped: false }), N, false), beads = crowd(ball(1, 9), surfaces.plain({ color: 0xdffcff, roughness: .05, metalness: .2 }, { soak: 0 }), N * 9, false)
  bubbles.setColorAt(0, c)
  chosen.setColorAt(0, c)
  board.add(chosen, beads, bubbles, bursts)
  storm.land(board)

  // Rocks and coral stand out of the swell on both sides, and a ship's lantern hangs by the board.
  let sea = -7
  const shore = new T.Group(), stone = surfaces.wear({ low: 0x15303a, high: 0x4c7478, bumps: [6, .5], ridges: [5, .7], pits: [12, -.16], rough: [.66, .2], dirt: .4, seed: 86 }, { tile: 3 }), reds = [0xff6a3c, 0xb04ae0, 0xff4f8a, 0xe8863a].map(tint => surfaces.wear({ low: 0xa8a8ac, high: 0xffffff, pits: [20, .3], bumps: [12, .3], rough: [.66, .16], seed: 87 }, { tile: .6, tint })), roll = dice(5)
  const rocks: G[] = [], growth = reds.map((): G[] => [])
  for (let i = 0; i < 22; i++) { const way = i % 2 ? 1 : -1, x = way * (5.2 + roll() * 15), z = -3 - roll() * 26, size = .9 + roll() * 1.9; rocks.push(put(rock(30 + i, 3, [size * 1.3, size, size * 1.1], 13, .1), x, -3.2, z)); for (let k = 0; k < 3; k++) growth[(i + k) % 4].push(put(coral(i * 7 + k, 1.3 + roll() * 2), x + (roll() - .5) * size * 1.5, -3.1 + size * .55, z + (roll() - .2) * size)) }
  shore.add(model(join(rocks), stone), ...growth.map((list, i) => model(join(list), reds[i])))
  storm.land(shore)
  scene.add(shore)
  const lantern = new T.Group(), bulb = new T.Mesh(ball(.17, 16), new T.MeshBasicMaterial({ color: new T.Color(0xffac52).multiplyScalar(look.bloom ? 5 : 1.4), toneMapped: false }))
  lantern.add(bulb, model(join([put(turned([[0, .34], [.2, .32], [.26, .26], [.24, .22], [0, .22]], 20), 0, 0, 0), put(turned([[0, -.3], [.24, -.3], [.26, -.24], [.22, -.2], [0, -.2]], 20), 0, 0, 0), ...[0, 1, 2, 3].map(i => put(rod(.018, .46, 6), Math.cos(i * Q) * .2, 0, Math.sin(i * Q) * .2)), put(ring(.1, .018, 16, 6), 0, .44, 0), put(rod(.05, 1.3, 8), .5, .62, -.1, [0, 0, Q - .2])]), brass))
  lantern.traverse(o => { o.castShadow = false })
  board.add(lantern)
  storm.light({ at: [0, 0, 0], tint: 0xff9b46, power: 30, reach: 18, haze: .003 })

  return {
    resize(w, h) {
      const d = Math.min(w * .913 / COLS, h * .645 / ROWS, 112), focal = h / .74, room = w / d / 2 - W / 2
      eye.aim(w, h, focal, h * .3)
      eye.spot(w / 2, h * .522, focal / d, board.position)
      // Beside the board when there is room, above its corner when there is not.
      lantern.position.set(-W / 2 - (room > 1.6 ? .9 : -.5), H / 2 + (room > 1.6 ? -.2 : 1), .5)
      // The swell stays below the frame, whatever the shape of the screen.
      sea = board.position.y - H / 2 - 1.5
      storm.tide = sea
      shore.position.set(0, sea + 3.4, board.position.z + 2)
      shore.scale.set(Math.min(1, w / h * .8), 1, 1)
      scene.userData.focus = board.position
    },
    frame() {
      const age = game.tick - game.lastPop, group = session.cursor >= 0 ? game.group(session.cursor) : [], spot = (i: number): [number, number] => [i % COLS + .5 - COLS / 2, ROWS / 2 - Math.floor(i / COLS) - .5]
      for (const k of [...kinds, bubbles, chosen, bursts, beads]) k.count = 0
      game.board.forEach((kind, i) => {
        const [x, y] = spot(i), picked = group.includes(i), wrong = i === game.wrong && game.tick - game.lastMiss < 16, fall = game.drops[i] * Math.max(0, 1 - age / 14) ** 2, px = x + (wrong ? Math.sin(game.tick * 1.3) * .06 : 0), size = (picked ? .965 : .921) / .921, mesh = kinds[kind]
        if (y + fall > ROWS / 2 + .3) return
        mesh.setMatrixAt(mesh.count++, m.compose(v.set(px, y + fall, -.02), q.setFromEuler(e.set(Math.sin(i * 1.7 + game.tick * .03) * .12, Math.sin(i * 3.1 + game.tick * .024) * .34, Math.sin(i * 2.4 + game.tick * .04) * .07)), s.setScalar(size * 1.22)))
        bubbles.setColorAt(bubbles.count, c.setHex(tints[kind]))
        bubbles.setMatrixAt(bubbles.count++, m.compose(v.set(px, y + fall, 0), q.identity(), s.setScalar(size)))
        if (picked || wrong) { chosen.setColorAt(chosen.count, c.setHex(wrong ? 0xff3655 : group.length > 1 ? 0xfff06a : 0xa1ccff).multiplyScalar(look.bloom ? 1.5 : 1)); chosen.setMatrixAt(chosen.count++, m.compose(v.set(px, y + fall, -.1), q.identity(), s.setScalar(1))) }
      })
      if (age < 24) { const p = age / 24; for (const i of game.removed) { const [x, y] = spot(i); bursts.setMatrixAt(bursts.count++, m.compose(v.set(x, y, .3), q.identity(), s.setScalar(.26 + p * .65))); for (let j = 0; j < 9; j++) beads.setMatrixAt(beads.count++, m.compose(v.set(x + (p + .14) * Math.cos(j * 11), y + (p + .14) * Math.sin(j * 11) - p * p * .5, .35 + p * .5), q.identity(), s.setScalar(.07 * (1 - p)))) } (bursts.material as T.MeshBasicMaterial).opacity = (1 - p) ** 2 }
      for (const k of [...kinds, bubbles, chosen, bursts, beads]) { k.instanceMatrix.needsUpdate = true; if (k.instanceColor) k.instanceColor.needsUpdate = true }
      lantern.rotation.z = Math.sin(storm.time * 1.3) * .05
      lantern.updateWorldMatrix(true, false)
      bulb.getWorldPosition(storm.lamp.position)
      storm.lamp.position.z += .5
    },
  }
}
