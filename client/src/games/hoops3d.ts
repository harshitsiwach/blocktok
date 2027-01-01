import * as T from 'three'
import { FLIGHT_TIME, RIM_HEIGHT, shotAt } from '../../../shared/games/hoops.ts'
import { dice, look } from '../storm/air.ts'
import { ball, cable, crowd, join, model, put, ring, rod, slab } from '../storm/parts.ts'
import type { StormLook } from '../storm/storm.ts'
import { railing, skyline, type Build } from './field.ts'
import { courtScale } from './hoops.ts'

const Q = Math.PI / 2, TAU = Math.PI * 2
export const weather: StormLook = {
  palette: look.sky ? { low: 0xffa04a, mid: 0x8a3c50, high: 0x1c0f26, sun: 0xff8a34, dark: 0x1e1222, lit: 0xc07f78, under: 0x3a2028, cover: .78, power: 1.25, gap: 1.15 } : { low: 0xffb04a, mid: 0xc04a4a, high: 0x2c1434, sun: 0xffe08a, dark: 0, lit: 0, under: 0x5a2a3a },
  sunAt: [.34, .1, -1], radius: 1100, mist: [.0024, .03, -6], rain: { drops: 2300, splashes: 800, area: 38, box: [38, 24, 46], size: 1.5 },
  sea: { level: -8, deep: 0x10121e, shallow: 0x4a5a7a, glow: 0xb08a7a, size: 3, frothy: 1.1 }, grade: { exposure: 1.1, contrast: 1.13, colour: 1.12, shadows: [.95, .97, 1.1], lights: [1.06, 1, .94], bloom: .55, from: 1.05 },
}

const picture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => { const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; draw(canvas.getContext('2d')!); const t = new T.CanvasTexture(canvas); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t }
// A palm leaf: one rib, and leaflets hanging from both sides of it.
function frond(long: number, droop: number): T.BufferGeometry {
  const pos: number[] = [], at = (t: number): [number, number] => [t * long * (1 - droop * t * .2), Math.sin(t * 1.5) * long * .22 - t * t * long * droop]
  for (let i = 1; i < 20; i++) { const t = i / 20, [x, y] = at(t), [x2, y2] = at(t + .055), size = long * .3 * Math.sin(Math.PI * Math.min(1, t * .86 + .12)); for (const s of [-1, 1]) pos.push(x, y, 0, x2, y2, 0, x + size * .62, y - size * .42, s * size) }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

export const build: Build<'hoops'> = ({ storm, scene, eye, game, session }) => {
  const { surfaces } = storm, m = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3(), e = new T.Euler()
  const sun = new T.DirectionalLight(0xffb07a, look.sky ? 1.5 : 2.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 20, bottom: -14, near: 1, far: 90 })
  sun.shadow.normalBias = .03
  storm.air.uKeyAt.value.copy(storm.sky.uniforms.uSunAt.value)
  storm.air.uKeyTint.value.set(0xff9a5a)
  scene.add(sun, sun.target, new T.HemisphereLight(0xffffff, 0x9a5a5a, look.sky ? .28 : 1.5))

  const steel = surfaces.wear({ low: 0x23202c, high: 0x5c5868, bumps: [18, .14], scratches: .5, wear: .6, dirt: .4, rough: [.44, .2], metal: [.7, .2], seed: 101 }, { tile: 1.6 }), tar = surfaces.wear({ low: 0x3c2630, high: 0x7a4f54, groove: 0x1c1016, grid: 'tiles', cells: [2, 2], gap: .006, deep: .16, bumps: [30, .5], pits: [40, -.1], dirt: .5, rough: [.78, .14], seed: 102 }, { tile: 12, pools: 1, relief: .3, soak: .7 }), paint = surfaces.wear({ low: 0xd8c8a8, high: 0xfff4dc, bumps: [18, .2], wear: .4, dirt: .6, rough: [.56, .2], seed: 103 }, { tile: 4, pools: .6 })
  // The court, its lines, and the sea wall behind it.
  const court = new T.Group(), flat = (g: T.BufferGeometry) => g.rotateX(-Q).translate(0, .02, 0), strip = (w: number, d: number, x: number, z: number) => flat(new T.PlaneGeometry(w, d)).translate(x, 0, z)
  court.add(model(join([put(slab(150, 1, 70, .05), 0, -.5, -23)]), tar), model(join([flat(new T.RingGeometry(6.2, 6.5, 64)).translate(0, 0, -17), flat(new T.RingGeometry(17, 17.35, 90, 1, Math.PI, Math.PI)).translate(0, 0, -37), strip(.3, 19, -6.3, -27.5), strip(.3, 19, 6.3, -27.5), strip(12.9, .3, 0, -18), strip(60, .32, 0, -37), strip(.32, 60, -28, -10), strip(.32, 60, 28, -10)]), paint))
  storm.land(court)
  scene.add(court)
  const mesh = picture(128, 128, c => { c.strokeStyle = '#8c8a98'; c.lineWidth = 7; for (const [a, b, x, y] of [[0, 64, 64, 0], [64, 0, 128, 64], [128, 64, 64, 128], [64, 128, 0, 64]]) { c.beginPath(); c.moveTo(a, b); c.lineTo(x, y); c.stroke() } })
  mesh.wrapS = mesh.wrapT = T.RepeatWrapping
  mesh.repeat.set(84, 8)
  const net = new T.Mesh(new T.PlaneGeometry(110, 10).translate(0, 5, 0), surfaces.plain({ map: mesh, alphaTest: .4, metalness: .7, roughness: .4, side: T.DoubleSide })), fence = new T.Group()
  fence.add(net, model(join([put(railing(110, 10, 9), 0, 0, 0), ...Array.from({ length: 13 }, (_, i) => put(rod(.16, 10.6, 10), i * 9 - 54, 5.2, 0)), put(slab(112, .8, 1, .1), 0, .1, 0)]), steel))
  court.add(fence)
  fence.position.z = -48

  // Palms, swaying as one piece each.
  const bark = surfaces.wear({ low: 0x2c1c18, high: 0x7a5a48, groove: 0x140b08, grid: 'scales', cells: [5, 9], deep: .7, bumps: [10, .2], rough: [.86, .1], seed: 104 }, { tile: 1.5 }), leaf = surfaces.wear({ low: 0x12241c, high: 0x3c6a44, grid: 'ribs', cells: [8, 8], deep: .2, rough: [.5, .2], seed: 105 }, { tile: 1, side: T.DoubleSide }), roll = dice(9)
  const palms = [[-21, -28, 17], [-27, -40, 13], [-15.5, -43, 10.5], [23, -42, 12.5], [30, -30, 17], [18, -46, 9.5]].map(([x, z, high]) => { const g = new T.Group(), lean = (roll() - .5) * 3, top: [number, number, number] = [lean, high, 0]; g.add(model(join([cable([[0, 0, 0], [lean * .25, high * .4, 0], [lean * .6, high * .75, 0], top], .32, 26, 10), put(ball(.55, 12), ...top)]), bark), model(join([...Array.from({ length: 13 }, (_, i) => put(frond(5.2 + roll() * 1.6, .34 + roll() * .4), ...top, [0, i / 13 * TAU + roll() * .3, roll() * .4])), ...[0, 1, 2, 3].map(i => put(ball(.34, 10), lean + Math.cos(i * 1.6) * .5, high - .5, Math.sin(i * 1.6) * .5))]), leaf)); g.position.set(x, 0, z); court.add(storm.land(g)); return g })

  // One floodlight, warm, leaning in over the court.
  const mast = new T.Group(), bulbs = new T.Mesh(join([0, 1, 2, 3, 4].flatMap(i => [0, 1].map(k => put(ball(.36, 14), i * .95 - 1.9, k * .95, .22, [], [1, 1, .5])))), new T.MeshBasicMaterial({ color: new T.Color(0xffc070).multiplyScalar(look.bloom ? 2.2 : 1.3), toneMapped: false })), head = new T.Group()
  head.add(bulbs, model(join([put(slab(5, 2.1, .3, .08), 0, .48, 0), ...[0, 1, 2, 3, 4].flatMap(i => [0, 1].map(k => put(ring(.4, .07, 20, 7), i * .95 - 1.9, k * .95, .16))), put(slab(3.4, .2, .5, .05), 0, -.7, -.2), put(slab(.3, 1.4, .3, .05), 0, -.4, -.4)]), steel))
  head.position.set(0, 15, 0)
  head.rotation.set(.5, .62, 0)
  mast.add(head, model(join([put(rod(.3, 15.4, 12, .18), 0, 7.4, -.4), put(slab(1.6, .5, 1.6, .1), 0, .2, -.4), ...Array.from({ length: 12 }, (_, i) => put(slab(.7, .06, .06, .02), 0, 2 + i, -.1))]), steel))
  mast.traverse(o => { o.castShadow = false })
  mast.position.set(-17.5, 0, -33)
  court.add(mast)
  storm.light({ at: [0, 0, 0], tint: 0xffa04e, power: 380, reach: 70, haze: .0035 })

  // The hoop. Its size is given in the pixels it always had, so it is measured out again whenever the screen changes.
  const hoop = new T.Group(), frame = new T.Group(), strings = new T.Group(), red = surfaces.wear({ low: 0xc23412, high: 0xff6a2c, bumps: [16, .12], scratches: .5, wear: .7, rough: [.38, .18], metal: [.1, .7], seed: 106 }, { tile: 1 }), glass = surfaces.plain({ color: 0xffe2c4, roughness: .05, metalness: .1, transparent: true, opacity: .34, side: T.DoubleSide }), white = surfaces.wear({ low: 0xd8d4cc, high: 0xffffff, grid: 'weave', cells: [20, 20], deep: .5, rough: [.9, .06], seed: 107 }, { tile: .5 })
  const B = (y: number) => y / 52, pad = surfaces.wear({ low: 0x2a1c34, high: 0x5a4468, bumps: [14, .2], rough: [.7, .14], seed: 108 }, { tile: 1.4 })
  frame.add(model(join([put(slab(B(470), B(276), .1, .04), 0, B(89), 0)]), glass), model(join([...[-1, 1].flatMap(x => [put(slab(.34, B(300), .34, .09), x * B(237), B(89), 0)]), put(slab(B(490), .34, .34, .09), 0, B(231), 0), put(slab(B(490), .34, .34, .09), 0, B(-53), 0)]), pad), model(join([put(slab(B(186), .15, .08, .03), 0, B(145), .1), put(slab(B(186), .15, .08, .03), 0, B(13), .1), ...[-1, 1].map(x => put(slab(.15, B(140), .08, .03), x * B(91), B(79), .1))]), red), model(join([put(rod(.34, 26, 16), 0, -13 + B(60), -1.1), put(rod(.2, 3, 10), 0, B(30), -.5, [Q]), put(rod(.16, 2.2, 10), 0, B(110), -1.05, [Q - .9]), put(slab(2.4, 3.6, .5, .1), 0, 0, -1)]), steel))
  const rim = model(join([put(ring(B(134), .15, 64, 12), 0, 0, 0, [Q]), put(slab(1.3, .6, .5, .08), 0, -.1, -B(134) - .3), ...[-1, 1].map(x => put(rod(.07, 1.7, 8), x * .7, -.35, -B(134) + .2, [Q - .5])), ...Array.from({ length: 12 }, (_, i) => put(ring(.14, .035, 12, 5), Math.cos(i / 12 * TAU) * B(134), -.2, Math.sin(i / 12 * TAU) * B(134)))]), red)
  const rope: T.BufferGeometry[] = []
  for (let i = 0; i < 20; i++) for (const way of [-1, 1]) rope.push(cable(Array.from({ length: 7 }, (_, j): [number, number, number] => { const a = (i + way * (j % 2 ? .5 : 0)) / 20 * TAU, r = B(134) * (1 - .075 * j + (j === 6 ? .03 : 0)); return [Math.cos(a) * r, -.18 - j * .46, Math.sin(a) * r] }), .035, 18, 5))
  strings.add(model(join(rope), white))
  hoop.add(frame, rim, strings)
  storm.land(hoop)
  scene.add(hoop)

  // A pebbled leather ball with eight panels.
  const leather = picture(1024, 512, c => { c.fillStyle = '#d9662a'; c.fillRect(0, 0, 1024, 512); const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#f08a3c'); g.addColorStop(1, '#b84a1c'); c.fillStyle = g; c.fillRect(0, 0, 1024, 512); c.strokeStyle = '#1a0e0c'; c.lineWidth = 9; c.beginPath(); c.moveTo(0, 256); c.lineTo(1024, 256); for (const x of [256, 768]) { c.moveTo(x, 0); c.lineTo(x, 512) } c.stroke(); for (const x of [0, 512, 1024]) { c.beginPath(); c.ellipse(x, 256, 150, 176, 0, 0, TAU); c.stroke() } })
  const orb = model(new T.SphereGeometry(1, 48, 32), surfaces.dress(leather, { relief: 1.1, grain: [40, .1], pits: [90, .5], rough: [.5, .14], size: [1024, 512], soak: .6 })), dots = crowd(ball(1, 12), new T.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: .9 }), 24, false), aim = new T.Mesh(ring(1, .12, 40, 8), new T.MeshBasicMaterial({ color: new T.Color(0xfff29a).multiplyScalar(1.3), toneMapped: false })), bits = crowd(slab(.24, .24, .05, .03), new T.MeshBasicMaterial({ color: new T.Color(0xffe27a).multiplyScalar(1.3), toneMapped: false }), 22, false), halo = new T.Mesh(new T.PlaneGeometry(4.4, 4.4), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 u; void main(){ float r = length(u); gl_FragColor = vec4(vec3(1., .82, .34) * pow(max(0., 1. - r), 2.) * 1.5, 1.); }' }))
  scene.add(orb, dots, aim, bits, halo)
  const { root } = skyline(storm, 150, (_i, r) => { const a = (r() - .5) * 2.2, far = 130 + r() * 240; return [Math.sin(a) * far, -9, -Math.cos(a) * far, 8 + r() * 12, 12 + r() ** 1.6 * 46] }, ['#ffd58a', '#ff9a5a', '#ffe9c0'], 1.5)
  scene.add(root)

  let w = 1, h = 1, u = 1, rise = 1
  // Where the ball is at a moment of its flight: the same pixel and the same size as ever, now with a real distance behind them.
  const fly = (aimed: number, age: number, out: T.Vector3) => { const p = shotAt(aimed, age); return eye.spot(w * .5 + p.x * u, h * .8 - p.y * rise, eye.focal / (p.radius * u), out) }
  return {
    resize(nw, nh) {
      w = nw; h = nh
      u = courtScale(w, h); rise = h * .45 / RIM_HEIGHT
      eye.aim(w, h, h / .72, h * .43)
      const near = eye.focal / (105 * u), ground = eye.spot(w / 2, h * .8 + 122 * u, near).y
      court.position.set(0, ground, 0)
      court.scale.setScalar(Math.min(1, w / h * .85 + .2))
      sun.position.set(13, 16, -52)
      sun.target.position.set(0, ground, -22)
      scene.userData.focus = new T.Vector3(0, ground, -24)
      frame.position.z = -B(134) - .62
      storm.tide = ground - 4
    },
    frame() {
      const age = game.ready ? 0 : game.age, made = game.made && game.age < FLIGHT_TIME + 19, t = storm.time
      eye.spot(w * .5 + game.rim * u, h * .35, eye.focal / (52 * u), hoop.position)
      fly(game.aim, age, orb.position)
      if (made) { const x = eye.spot(w * .5 + game.rim * u, 0, eye.focal / (52 * u), v).x; orb.position.x = x + (orb.position.x - x) * Math.max(0, 1 - (age - FLIGHT_TIME) / 7) }
      orb.quaternion.setFromEuler(e.set(.5 - age * .16, -.5, age * .144 - .32))
      halo.visible = game.streak >= 3 || session.aiming
      halo.position.copy(orb.position)
      halo.position.z -= .6
      halo.lookAt(0, 0, 0)
      dots.count = 0
      aim.visible = game.ready
      if (game.ready) {
        for (let k = 4; k <= FLIGHT_TIME; k += 2) { fly(session.aim, k, v); dots.setMatrixAt(dots.count++, m.compose(v, q.identity(), s.setScalar(Math.max(2.5, u * (session.aiming ? 9 : 6)) * -v.z / eye.focal))) }
        ;(dots.material as T.MeshBasicMaterial).color.setHex(session.aiming ? 0xfff694 : 0xffffff)
        eye.spot(w * .5 + session.aim * u, h * .35, eye.focal / (52 * u), aim.position)
        aim.scale.set(B(24), B(18), 1)
      }
      const f = made ? (age - FLIGHT_TIME) / 19 : -1, tug = f >= 0 ? Math.sin(f * Math.PI) : 0
      strings.scale.set(1 - tug * .12, 1 + tug * .22, 1 - tug * .12)
      strings.rotation.set(Math.sin(t * 1.7) * .05 * (1 - tug), 0, Math.sin(t * 1.3) * .04)
      bits.count = 0
      if (f >= 0) for (let i = 0; i < 22; i++) { eye.spot(w * .5 + game.rim * u + Math.cos(i * 2.6) * (174 + f * 152) * u, h * .35 + Math.sin(i * 2.6) * f * 173 * u, eye.focal / (54 * u), v); bits.setMatrixAt(bits.count++, m.compose(v, q.setFromEuler(e.set(i + f * 9, i * 2 + f * 6, 0)), s.setScalar(1 - f))) }
      dots.instanceMatrix.needsUpdate = bits.instanceMatrix.needsUpdate = true
      palms.forEach((g, i) => { g.rotation.z = Math.sin(t * .9 + i) * .025 - .02; g.rotation.x = Math.sin(t * .7 + i * 2) * .015 })
      head.updateWorldMatrix(true, false)
      storm.lamp.position.set(0, .4, 2.4).applyMatrix4(head.matrixWorld)
    },
  }
}
