import * as T from 'three'
import type { Floor } from '../../../shared/games/stack.ts'
import { look } from '../storm/air.ts'
import { ball, cable, crowd, fuse, join, model, put, ring, rod, slab, turned } from '../storm/parts.ts'
import type { StormLook } from '../storm/storm.ts'
import { skyline, type Build } from './field.ts'

const palettes = [[0xceb7ff, 0x9453ff, 0x5e25df], [0xa4fbff, 0x32d1ff, 0x117bf2], [0xafffed, 0x55f9b6, 0x03c8a1], [0xfff9b5, 0xffdb33, 0xfc9015], [0xffc694, 0xff6640, 0xe32a38], [0xffd6f8, 0xff77ca, 0xee45a4]]
// The tower has always been drawn without perspective. This eye sees it at exactly the same slant, a hundred of its units to one of ours.
const SLANT = Math.asin(.269 / .65), SCALE = 65 * Math.SQRT2, TALL = 194 / SCALE / Math.cos(SLANT), Q = Math.PI / 2, FRONT = 1

export const weather: StormLook = {
  palette: look.sky ? { low: 0xffb184, mid: 0x5b83c0, high: 0x16294f, sun: 0xff9a62, dark: 0x16233c, lit: 0x9db8e0, under: 0x223a5c, cover: .78, power: 1.35, gap: 1 } : { low: 0xcfeaff, mid: 0x6fb6f2, high: 0x1f5fb0, sun: 0xfff3dc, dark: 0, lit: 0, under: 0x6fb6f2 },
  sunAt: [-.5, .14, -1], radius: 1100, mist: [.0016, .02, -20], rain: { drops: 2600, splashes: 620, box: [62, 36, 62], area: 22, size: 1.9, fall: [2, -22, 1] },
  sea: { level: -16, deep: 0x0a1f38, shallow: 0x2f7ba6, glow: 0x62b4cc, size: 3, frothy: .9, shine: .7, near: 3, far: 900 }, grade: { exposure: 1.1, contrast: 1.13, colour: 1.14, shadows: [.93, .98, 1.12], lights: [1.05, 1, .95], bloom: .5, from: 1.15 },
}

export const build: Build<'stack'> = ({ storm, scene, eye, game }) => {
  const { surfaces } = storm, front = new T.OrthographicCamera(-1, 1, 1, -1, -90, 220), m = new T.Matrix4(), base = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3(), c = new T.Color(), e = new T.Euler()
  front.layers.set(FRONT)
  const sun = new T.DirectionalLight(0xffc9a0, look.sky ? 1.9 : 2.8), fill = new T.HemisphereLight(0xffffff, 0x8fa6d8, look.sky ? .35 : 1.5)
  sun.position.set(-4, 15, 12)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -22, near: 1, far: 60 })
  sun.shadow.normalBias = .03
  storm.air.uKeyAt.value.set(-.5, .3, -1).normalize()
  storm.air.uKeyTint.value.set(0xffa878).multiplyScalar(.8)
  for (const light of [sun, fill, storm.lamp, storm.strike]) light.layers.enableAll()
  scene.add(sun, fill)
  storm.rain?.group.traverse(o => o.layers.set(FRONT))

  // One floor is a shell, a ledge, corner piers, and bays with real frames, sills and glass.
  const wall = surfaces.wear({ low: 0xb8b8be, high: 0xf6f6f8, groove: 0x5a5a62, grid: 'bricks', cells: [5, 12], gap: .035, deep: .3, bumps: [12, .2], dirt: .4, rough: [.7, .16], seed: 73 }, { tile: 2.2, box: true }), ledge = surfaces.wear({ low: 0xc8c8cc, high: 0xffffff, bumps: [14, .16], scratches: .3, wear: .4, dirt: .4, rough: [.46, .2], seed: 74 }, { tile: 2, box: true }), roof = surfaces.wear({ low: 0xbcbcc2, high: 0xf4f4f6, groove: 0x66666e, grid: 'tiles', cells: [6, 6], gap: .03, deep: .3, bumps: [16, .16], dirt: .4, rough: [.5, .2], seed: 75 }, { tile: 3, box: true, pools: .9 }), steel = surfaces.wear({ low: 0x2c3448, high: 0x66708a, bumps: [20, .14], scratches: .5, wear: .5, rough: [.4, .2], metal: [.7, .2], seed: 76 }, { tile: 1 })
  const glass = surfaces.plain({ color: 0x1b3560, roughness: .06, metalness: .55 }), warm = new T.MeshBasicMaterial({ color: new T.Color(0xffd98a).multiplyScalar(look.bloom ? 1.5 : 1), toneMapped: false }), cube = new T.BoxGeometry(1, 1, 1), add = (g: T.BufferGeometry, p: T.Material | T.Material[], n: number) => { const mesh = crowd(g, p as T.Material, n); mesh.layers.set(FRONT); mesh.setColorAt(0, c.setHex(0xffffff)); scene.add(storm.land(mesh)); return mesh }
  const [bay, bayPaint] = fuse([[ledge, [put(slab(.74, .07, .16, .02), 0, -.62, .05), put(slab(.66, .05, .1, .02), 0, .58, .03)]], [steel, [...[-1, 1].map(x => put(slab(.05, 1.16, .09, .015), x * .3, 0, .02)), put(slab(.6, .05, .09, .015), 0, .55, .02), put(slab(.6, .05, .09, .015), 0, -.57, .02), put(slab(.03, 1.1, .06, .01), 0, 0, .02), put(slab(.58, .03, .06, .01), 0, .16, .02)]]])
  const shells = add(cube, wall, 24), ledges = add(new T.BoxGeometry(1, 1, 1), ledge, 60), roofs = add(cube, roof, 24), piers = add(cube, wall, 100), bays = add(bay, bayPaint, 420), panes = add(new T.PlaneGeometry(.58, 1.1), glass, 420), lit = add(new T.PlaneGeometry(.58, 1.1), warm, 120), all = [shells, ledges, roofs, piers, bays, panes, lit]
  const stamp = (mesh: T.InstancedMesh, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, turn = 0, tint?: number) => { if (mesh.count >= mesh.instanceMatrix.count) return; mesh.setMatrixAt(mesh.count, m.compose(v.set(x, y, z), q.setFromEuler(e.set(0, turn, 0)), s.set(sx, sy, sz)).premultiply(base)); mesh.setColorAt(mesh.count++, c.setHex(tint ?? 0xffffff)) }
  // `top` is where the roof of this floor lies.
  function storey({ x, z, width, depth }: Floor, top: number, level: number, hot = false, spin = 0, way = 'x') {
    const w = width / 100, d = depth / 100, [pale, mid, deep] = palettes[(level + 60) % palettes.length]
    base.makeTranslation(x / 100 - game.top.x / 100, top - TALL / 2, z / 100 - game.top.z / 100)
    if (spin) base.multiply(m.makeRotationFromEuler(way === 'x' ? e.set(0, 0, -spin) : e.set(spin, 0, 0)))
    stamp(shells, 0, -.06, 0, w - .14, TALL - .12, d - .14, 0, mid)
    stamp(ledges, 0, TALL / 2 - .13, 0, w, .16, d, 0, pale)
    stamp(ledges, 0, -TALL / 2 + .06, 0, w - .04, .12, d - .04, 0, deep)
    stamp(roofs, 0, TALL / 2 - .03, 0, w - .04, .06, d - .04, 0, hot ? 0xffd23a : pale)
    for (const [px, pz] of [[1, 1], [1, -1], [-1, 1]]) stamp(piers, px * (w / 2 - .08), -.05, pz * (d / 2 - .08), .16, TALL - .2, .16, 0, pale)
    if (level < 0) return
    for (const side of [-1, 1]) {
      const long = side < 0 ? w : d, n = Math.floor(long / 1.33), step = long / n
      for (let j = 0; j < n; j++) {
        const along = long / 2 - (j + .5) * step, px = side < 0 ? along : w / 2 - .065, pz = side < 0 ? d / 2 - .065 : along, k = Math.min(1.25, step / 1.33 * 1.02), turn = side < 0 ? 0 : Q
        stamp(bays, px, -.02, pz, k, 1.12, 1, turn, pale)
        stamp((level + side + j * 2) % 5 === 0 ? lit : panes, px + (side < 0 ? 0 : .012), -.02, pz + (side < 0 ? .012 : 0), k, 1.12, 1, turn)
      }
    }
  }

  // A crane carries the next floor, with the one warm lamp on its hook.
  const crane = new T.Group(), bulb = new T.Mesh(ball(.2, 18), new T.MeshBasicMaterial({ color: new T.Color(0xffb257).multiplyScalar(look.bloom ? 4.5 : 1.4), toneMapped: false })), hook = model(join([put(turned([[.05, .5], [.12, .46], [.42, .1], [.46, 0], [.4, .02], [.1, .3]], 24), 0, .05, 0), put(slab(.5, .4, .34, .06), 0, .78, 0), put(ring(.2, .05, 20, 8), 0, .78, .2), put(rod(.05, 30, 7), 0, 16, 0), ...[-1, 1].map(k => put(rod(.025, 30, 6), k * .16, 16, 0))]), steel), slings = [0, 1, 2, 3].map(() => model(rod(.03, 1, 6).translate(0, .5, 0), steel))
  hook.position.y = 3.4
  bulb.position.y = 3.4
  crane.add(hook, bulb, ...slings)
  crane.traverse(o => o.layers.set(FRONT))
  scene.add(crane)
  storm.light({ at: [0, 3, 0], tint: 0xff9a48, power: 110, reach: 24, haze: 0 })

  const flash = new T.Mesh(new T.RingGeometry(.94, 1, 4, 1, Math.PI / 4), new T.MeshBasicMaterial({ color: 0xffe57a, transparent: true, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }))
  flash.rotation.x = -Q
  flash.layers.set(FRONT)
  scene.add(flash)

  // The city the tower grows out of, sinking away as it climbs, and two balloons that were always there.
  const town = new T.Group(), { root } = skyline(storm, 150, (_i, roll) => { const a = (roll() - .5) * 2.3, far = 120 + roll() * 330; return [Math.sin(a) * far, -2, -Math.cos(a) * far, 9 + roll() * 13, 10 + roll() ** 2 * 46] })
  town.add(root)
  scene.add(town)
  const cloth = surfaces.wear({ low: 0xc2c2c6, high: 0xffffff, groove: 0x77777c, grid: 'weave', cells: [30, 30], deep: .4, bumps: [4, .4], rough: [.8, .1], seed: 77 }, { tile: 2, vertexColors: true }), wicker = surfaces.wear({ low: 0x5a3a20, high: 0xb0804c, groove: 0x2a180c, grid: 'weave', cells: [10, 10], deep: .6, rough: [.85, .1], seed: 78 }, { tile: 1 })
  const balloons = [[-.24, .17, 60, 1.3], [.38, .2, 84, 2.2]].map(([x, y, far, size]) => {
    const g = new T.Group(), skin = turned([[.5, -3.4], [1.3, -2.4], [2.3, -.8], [2.7, .7], [2.4, 2], [1.3, 3], [.02, 3.3]], 24), tint = [0xff5a3c, 0xfff0d2], gores = Array.from({ length: 12 }, (_, i): [T.BufferGeometry, number] => [put(cable([[0, 3.32, 0], [1.3, 3.02, 0], [2.42, 2, 0], [2.72, .7, 0], [2.32, -.8, 0], [1.32, -2.4, 0], [.5, -3.4, 0]], .05, 18, 5), 0, 0, 0, [0, i * Math.PI / 6]), tint[i % 2]])
    g.add(model(join([[skin, 0xff7a4a], ...gores, [put(turned([[2.42, -.6], [2.73, .5], [2.75, .9], [2.5, 1.9]], 24), 0, 0, 0, [], 1.01), 0xfff0d2]]), cloth, false), model(join([put(slab(1, .8, 1, .12), 0, -5.3, 0), put(ring(.55, .07, 16, 6), 0, -4.9, 0, [Q]), ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => put(rod(.025, 1.7, 5), a * .42, -4.2, b * .42))]), wicker, false))
    g.scale.setScalar(size)
    g.userData.at = [x, y, far]
    scene.add(g)
    return g
  })

  let k = 1, w = 1, h = 1, rise = 0
  return {
    front,
    resize(nw, nh) {
      w = nw; h = nh
      k = Math.min(w / 2820, h / 2370)
      const half = h / 2 / (SCALE * k), side = half * w / h
      Object.assign(front, { left: -side, right: side, top: half * 1.04, bottom: -half * .96 })
      front.updateProjectionMatrix()
      eye.aim(w, h, h / .84, h * .5)
      for (const g of balloons) { const [x, y, far] = g.userData.at; eye.spot(w * (.5 + x), h * y, far, g.position) }
    },
    frame(dt) {
      const age = game.tick - game.lastDrop, settle = Math.max(0, 1 - age / 12) ** 2, { moving, top } = game, n = Math.ceil(h / (194 * k)) + 1, t = storm.time
      rise += (game.height - rise) * (1 - Math.exp(-dt * 3))
      town.position.y = -15 - rise * 1.1
      storm.tide = -16 - rise * 1.1
      for (const mesh of all) mesh.count = 0
      for (let i = game.height - n; i <= game.height; i++) storey(game.floors[Math.max(i, 0)], (i - game.height) * TALL, i)
      const lift = TALL + 46 * settle / SCALE / Math.cos(SLANT), gone = game.over || settle > .55, away = (moving.x - top.x) / 100, over = (moving.z - top.z) / 100
      if (!gone) storey(moving, lift, game.height + 1, Math.abs(moving[game.axis] - top[game.axis]) <= 58)
      crane.visible = !game.over
      crane.position.set(away, lift, over)
      hook.rotation.y = Math.PI / 4
      slings.forEach((o, i) => { const px = (i % 2 ? .42 : -.42) * moving.width / 100, pz = (i > 1 ? .42 : -.42) * moving.depth / 100; o.scale.y = Math.hypot(px, 3.9, pz); o.quaternion.setFromUnitVectors(v.set(0, 1, 0), s.set(-px, 3.9, -pz).normalize()); o.position.set(px, 0, pz); o.visible = !gone })
      storm.lamp.position.set(away, lift + 2.9, over)
      if (game.cut && game.tick - game.cut.tick < 45) { const { part, tick, spin, axis } = game.cut, f = (game.tick - tick) / 45; storey(part, -f * f * 39 + .02, game.height, false, f * spin * 2.4, axis) }
      for (const mesh of all) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true }
      flash.visible = game.perfect && age < 28
      if (flash.visible) { const grow = (1 + age * .024) * Math.SQRT1_2 / 100; flash.scale.set(top.width * grow, top.depth * grow, 1); flash.position.y = .05; flash.material.opacity = (1 - age / 28) ** 2 }
      // After a drop the whole tower slides down by one floor.
      const slide = TALL * settle
      front.position.set(Math.cos(SLANT) / Math.SQRT2, Math.sin(SLANT), Math.cos(SLANT) / Math.SQRT2).multiplyScalar(13)
      front.position.y -= slide
      front.lookAt(0, -slide, 0)
      front.updateMatrixWorld()
      for (const g of balloons) g.position.y += Math.sin(t * .6 + g.userData.at[2]) * .012
    },
  }
}
