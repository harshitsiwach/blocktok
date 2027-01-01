import * as T from 'three'
import { BEAT, LEAD } from '../../../shared/games/beat.ts'
import { look } from '../storm/air.ts'
import { ball, crowd, fuse, join, model, put, ring, rod, slab, turned } from '../storm/parts.ts'
import type { StormLook } from '../storm/storm.ts'
import { padColors } from './beat.ts'
import { skyline, type Build } from './field.ts'

const Q = Math.PI / 2, LONG = 10, tones = padColors.map(hex => new T.Color(hex))
export const weather: StormLook = {
  palette: look.sky ? { low: 0xff6fc0, mid: 0x5a2a98, high: 0x0c0826, sun: 0xff9a5a, dark: 0x140c30, lit: 0x8a5ad0, under: 0x1c1040, cover: .76, power: 1.25, gap: 1.15 } : { low: 0xf04ac4, mid: 0x5a1a96, high: 0x0c0630, sun: 0xffc06a, dark: 0, lit: 0, under: 0x2a1060, stars: 1 },
  // The striped sun of the old picture, low over the water.
  clear: 'vec3 clearSky(vec3 d){ vec3 c = mix(uLow, uMid, smoothstep(-.02, .28, d.y)); c = mix(c, uHigh, smoothstep(.22, .8, d.y)); float a = distance(d, uSunAt), disc = smoothstep(.235, .23, a), band = step(.3 * smoothstep(.3, .0, d.y), fract((d.y - .2) * 24.)); c += uSunTint * .3 * smoothstep(.7, .2, a); return mix(c, mix(uSunTint, uSunTint * vec3(1., .5, .7), clamp(1. - d.y * 3.4, 0., 1.)) * .95, disc * band); }',
  eye: [.3, .14, -1, .44], sunAt: [.3, .14, -1], radius: 1100, mist: [.0022, .03, -6], rain: { drops: 2300, splashes: 700, area: 22, box: [30, 18, 30] },
  sea: { level: -5.5, deep: 0x080618, shallow: 0x4a3a98, glow: 0xa06ad8, size: 2.2, frothy: 1, shine: .6, shelter: 'return .3 + .7 * smoothstep(20., 90., -p.y);' }, grade: { exposure: 1.1, contrast: 1.14, colour: 1.15, shadows: [.96, .95, 1.14], lights: [1.05, 1, .97], bloom: .7, from: .95 },
}

export const build: Build<'beat'> = ({ storm, scene, eye, game }) => {
  const { surfaces } = storm, track = new T.Group(), deck = new T.Group(), m = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3(), c = new T.Color(), from = new T.Vector3(), to = new T.Vector3()
  const sun = new T.DirectionalLight(0xffb0c8, look.sky ? .9 : 2.6)
  sun.position.set(-4, 9, 3)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 12, bottom: -12, near: 1, far: 50 })
  sun.shadow.normalBias = .02
  storm.air.uKeyAt.value.copy(storm.sky.uniforms.uSunAt.value)
  storm.air.uKeyTint.value.set(0xff9a70)
  scene.add(sun, sun.target, track, new T.HemisphereLight(0xffffff, 0x6a3ab0, look.sky ? .25 : 1.5))
  track.add(deck)

  // A bridge of dark glass in a steel frame, sloping down out of the storm. Lane by lane it is one unit wide.
  const steel = surfaces.wear({ low: 0x1c1f38, high: 0x565d8c, groove: 0x0a0b18, grid: 'panels', cells: [3, 5], gap: .02, deep: .25, bumps: [16, .1], rivets: .4, wear: .6, dirt: .4, rough: [.42, .2], metal: [.7, .3], seed: 91 }, { tile: 1.4 }), plate = surfaces.wear({ low: 0x0c0a22, high: 0x1e1a44, groove: 0x05040f, grid: 'panels', cells: [2, 2], gap: .012, deep: .12, bumps: [20, .1], scratches: .2, rough: [.66, .14], metal: [.2, .2], seed: 92 }, { tile: 2, relief: .4, soak: .42 }), glow = (hex: T.ColorRepresentation, k = 1.7) => new T.MeshBasicMaterial({ color: new T.Color(hex).multiplyScalar(k), toneMapped: false })
  deck.add(model(join([put(slab(4, .16, LONG * 1.24, .03), 0, -.08, LONG * (.62 - 1))]), plate), model(join([...[-1, 1].flatMap(x => [put(slab(.2, .3, LONG * 1.24, .05), x * 2.1, -.02, -LONG * .38), put(slab(.5, .1, LONG * 1.24, .03), x * 2.1, -.24, -LONG * .38), put(rod(.035, LONG * 1.24, 8), x * 2.34, .2, -LONG * .38, [Q]), ...Array.from({ length: 13 }, (_, i) => put(slab(.05, .36, .1, .015), x * 2.32, .04, 2.2 - i))]), ...Array.from({ length: 7 }, (_, i) => put(slab(4.5, .3, .22, .05), 0, -.34, 1.8 - i * 1.9)), ...Array.from({ length: 6 }, (_, i) => put(rod(.05, 4.5, 7), 0, -.5, .8 - i * 1.9, [0, 0, Q - .16 * (i % 2 ? 1 : -1)]))]), steel))
  tones.forEach((tone, i) => { deck.add(new T.Mesh(join([put(slab(.035, .02, LONG * 1.24, .006), i - 2 + .03, .012, -LONG * .38), put(slab(.035, .02, LONG * 1.24, .006), i - 1 - .03, .012, -LONG * .38)]), glow(tone, 1.1))) })
  const lit = tones.map((tone, i) => { const g = new T.PlaneGeometry(.94, LONG * .7, 1, 8).rotateX(-Q).translate(i - 1.5, .016, -LONG * .33), p = g.attributes.position, fade = new Float32Array(p.count * 3); for (let k = 0; k < p.count; k++) fade.fill(T.MathUtils.clamp(1 + p.getZ(k) / (LONG * .68), 0, 1) ** 2, k * 3, k * 3 + 3); g.setAttribute('color', new T.BufferAttribute(fade, 3)); const o = new T.Mesh(g, new T.MeshBasicMaterial({ color: tone, vertexColors: true, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false })); deck.add(o); return o })
  const bar = new T.Mesh(slab(4.16, .07, .08, .02), glow(0xffffff, 1)), ticks = crowd(new T.BoxGeometry(3.96, .012, .03), new T.MeshBasicMaterial({ color: 0xc2ccff, transparent: true, opacity: .4 }), 3, false)
  track.add(bar, ticks)
  storm.land(deck)

  // A note is a steel cradle around a bar of light.
  const noteSteel = surfaces.wear({ low: 0xb0b0b8, high: 0xffffff, bumps: [16, .08], scratches: .5, rough: [.28, .14], metal: [.9, 0], seed: 93 }, { tile: .6 }), [cradle, cradlePaint] = fuse([[noteSteel, [put(slab(.9, .1, .36, .045, 3), 0, .05, 0), ...[-1, 1].flatMap(x => [put(slab(.08, .18, .38, .035), x * .4, .1, 0), put(rod(.04, .4, 10), x * .4, .2, 0, [Q])])]]]), notes = crowd(cradle, cradlePaint as unknown as T.Material, 30), cores = crowd(slab(.7, .13, .2, .06, 3).translate(0, .13, 0), new T.MeshBasicMaterial({ toneMapped: false }), 30, false)
  const tailShape = new T.PlaneGeometry(.74, 1, 1, 6).rotateX(-Q).translate(0, .03, -.5), fade = new Float32Array(tailShape.attributes.position.count * 3)
  for (let i = 0; i < tailShape.attributes.position.count; i++) fade.fill((1 + tailShape.attributes.position.getZ(i)) ** 1.6, i * 3, i * 3 + 3)
  tailShape.setAttribute('color', new T.BufferAttribute(fade, 3))
  const tails = crowd(tailShape, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .7, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }), 30, false), sparks = crowd(new T.OctahedronGeometry(.05), new T.MeshBasicMaterial({ toneMapped: false }), 22, false)
  for (const k of [cores, tails, sparks]) k.setColorAt(0, c)
  track.add(notes, cores, tails)
  scene.add(sparks)

  // Two walls of speakers that breathe with the beat, and one warm stage lamp leaning over the track.
  const wood = surfaces.wear({ low: 0x2c2440, high: 0x6a5a88, bumps: [12, .16], grain: [22, 3, .3], wear: .4, rough: [.56, .18], seed: 94 }, { tile: 1.6 }), rubber = surfaces.wear({ low: 0x26263a, high: 0x6a6a8c, grid: 'ribs', cells: [6, 6], deep: .3, rough: [.6, .14], seed: 95 }, { tile: .8 }), cones: T.Mesh[] = [], stacks = [-1, 1].map(way => {
    const g = new T.Group(), shell: T.BufferGeometry[] = [], trim: T.BufferGeometry[] = []
    for (let i = 0; i < 3; i++) { const y = i * 2.15, big = i < 2; shell.push(put(slab(2.3, 2.1, 1.5, .08), 0, y + 1.05, 0)); trim.push(...[-1, 1].flatMap(x => [put(slab(.12, 2.12, .12, .03), x * 1.1, y + 1.05, .72), put(slab(.3, .3, .1, .04), x * .96, y + .2, .74)])); for (const [x, r] of big ? [[0, .8]] : [[-.5, .42], [.5, .42]]) { trim.push(put(ring(r, .06, 34, 9), x, y + 1.08, .76)); const cone = model(join([put(turned([[0, -.1], [.28, -.08], [.34, -.16], [.9, .04], [1, .02]], 30), 0, 0, 0, [Q])]), rubber); cone.scale.setScalar(r); cone.position.set(x, y + 1.08, .74); cones.push(cone); g.add(cone) } }
    shell.push(put(slab(5, .5, 4, .1), 0, -.25, 0), ...[-1, 1].map(x => put(rod(.35, 5, 12), x * 1.6, -2.7, 0)))
    g.add(model(join(shell), wood), model(join(trim), steel))
    g.rotation.y = way * -.42
    scene.add(storm.land(g))
    return g
  })
  const lamp = new T.Group(), bulb = new T.Mesh(ball(.19, 18).translate(0, -.08, 0), glow(0xffab55, look.bloom ? 3.4 : 1.4))
  lamp.add(bulb, model(join([put(turned([[.05, .3], [.1, .28], [.24, .06], [.27, -.08], [.24, -.06], [.08, .22]], 24), 0, 0, 0), put(rod(.03, 1.7, 8), .74, .46, 0, [0, 0, Q + .36]), put(rod(.045, 3.4, 9), 1.5, -.9, 0), put(slab(.3, .1, .3, .03), 1.5, .8, 0)]), steel))
  lamp.traverse(o => { o.castShadow = false })
  track.add(lamp)
  storm.light({ at: [0, 0, 0], tint: 0xff9a4a, power: 30, reach: 16, haze: .004 })
  const { root } = skyline(storm, 170, (_i, roll) => { const a = (roll() - .5) * 2.4, far = 130 + roll() * 260; return [Math.sin(a) * far, -7, -Math.cos(a) * far, 8 + roll() * 11, 9 + roll() ** 1.6 * 44] }, ['#7df4ff', '#ff7ad8', '#ffd27a'], 1.7)
  scene.add(root)

  let w = 1, h = 1, span = 1, start = 0, hit = 0, length = LONG
  const along = (t: number) => t * (.52 + .48 * t), far = (k: number) => eye.focal * 4 / (span * (.39 + .61 * k)), line = (k: number, out: T.Vector3) => eye.spot(w / 2, start + k * (hit - start), far(k), out)
  // How far up the track a note lies, so that it shows at exactly the height it always did.
  const reach = (t: number) => { const k = along(t), z = far(k), near = far(1), end = far(0); return (z - near) / (end - near) * length }
  return {
    resize(nw, nh) {
      w = nw; h = nh
      span = Math.min(w * .91, h * .95, 790); hit = h * .79; start = h * .192
      eye.aim(w, h, h / .86, h * .36)
      line(1, from); line(0, to)
      length = from.distanceTo(to)
      track.position.copy(from)
      track.quaternion.setFromUnitVectors(v.set(0, 0, -1), to.clone().sub(from).normalize())
      deck.scale.z = length / LONG
      const room = (w - span) / 2 > 150
      lamp.position.set(-2.35, 1.3, -1.5)
      lamp.scale.x = -1
      stacks.forEach((g, i) => { g.visible = room; eye.spot(w / 2 + (i ? 1 : -1) * (span * .36 + (w - span) * .3), h * .8, 13, g.position) })
      scene.userData.focus = track.position.clone().add(new T.Vector3(0, 0, -4))
      sun.position.set(-4, 9, 3).add(track.position)
      sun.target.position.copy(track.position).add(v.set(0, 0, -5))
    },
    frame() {
      const { tick } = game, pulse = (1 - tick % BEAT / BEAT) ** 3
      lit.forEach((o, i) => { o.material.opacity = Math.max(0, 1 - (tick - game.pressed[i]) / 9) * .8 })
      bar.material.color.setRGB(1, .86, 1).multiplyScalar(1.2 + pulse * 1.6)
      bar.scale.set(1, 1 + pulse * .8, 1 + pulse * .6)
      for (const cone of cones) cone.scale.z = cone.scale.x * (1 + pulse * .9)
      for (const k of [notes, cores, tails, ticks, sparks]) k.count = 0
      for (let i = 0; i < 3; i++) ticks.setMatrixAt(ticks.count++, m.makeTranslation(0, .01, -reach((tick % BEAT + i * BEAT) / LEAD)))
      for (let i = game.cursor; i < game.notes.length && notes.count < 30; i++) {
        const { at, lane } = game.notes[i]
        if (at - tick > LEAD) break
        const z = reach(Math.min(1.037, 1 - (at - tick) / LEAD)), x = lane - 1.5
        notes.setMatrixAt(notes.count++, m.makeTranslation(x, 0, -z))
        cores.setColorAt(cores.count, c.copy(tones[lane]).multiplyScalar(look.bloom ? 1.9 : 1.1))
        cores.setMatrixAt(cores.count++, m)
        tails.setColorAt(tails.count, c.copy(tones[lane]))
        tails.setMatrixAt(tails.count++, m.compose(v.set(x, 0, -z - .1), q.identity(), s.set(1, 1, Math.min(1.5, length * .16))))
      }
      const p = (tick - game.lastHit) / 24
      if (p < 1) for (let i = 0; i < 22; i++) { const unit = span / 4; eye.spot(w / 2 + (game.lastLane + .5 - 2) * unit + Math.cos(i * 4) * p * unit * 1.4, hit - (.2 + .8 * Math.abs(Math.sin(i * 55))) * p * h * .21, far(1) - .2, v); sparks.setColorAt(sparks.count, c.copy(tones[game.lastLane]).multiplyScalar(2)); sparks.setMatrixAt(sparks.count++, m.compose(v, q.identity(), s.setScalar((1 - p) * 1.4))) }
      for (const k of [notes, cores, tails, ticks, sparks]) { k.instanceMatrix.needsUpdate = true; if (k.instanceColor) k.instanceColor.needsUpdate = true }
      lamp.updateWorldMatrix(true, true)
      bulb.getWorldPosition(storm.lamp.position)
    },
  }
}
