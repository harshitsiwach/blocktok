import * as T from 'three'
import type { Mission } from './career.ts'

export type Kind = 'tree' | 'rock' | 'coin' | 'ramp' | 'rail' | 'snowman' | 'gate' | 'star' | 'magnet' | 'shield' | 'skier' | 'ball' | 'pole' | 'arch' | 'cabin' | 'window' | 'pylon' | 'chair' | 'cable'

const c1 = new T.Color()
export const merge = (parts: [T.BufferGeometry, number][]) => {
  const pos: number[] = [], nor: number[] = [], col: number[] = []
  for (const [g, colour] of parts) { const flat = g.index ? g.toNonIndexed() : g; flat.computeVertexNormals(); pos.push(...flat.attributes.position.array); nor.push(...flat.attributes.normal.array); c1.setHex(colour); for (let i = 0; i < flat.attributes.position.count; i++) col.push(c1.r, c1.g, c1.b) }
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  out.setAttribute('color', new T.Float32BufferAttribute(col, 3))
  return out
}
const roof = (w: number, h: number, d: number) => { const x = w / 2, z = d / 2, p = [[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z], [-x * .2, h, 0], [x * .2, h, 0]], g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([[0, 1, 5], [0, 5, 4], [2, 3, 4], [2, 4, 5], [3, 0, 4], [1, 2, 5], [0, 3, 2], [0, 2, 1]].flatMap(t => t.flatMap(i => p[i])), 3)); return g }
const wedge = () => { const g = new T.BufferGeometry(), w = 2.7, l = 3.6, h = 1.9, p = [[-w, 0, l], [w, 0, l], [w, h, -l], [-w, h, -l], [-w, -1.6, -l], [w, -1.6, -l], [-w, -1.6, l], [w, -1.6, l]], f = [[0, 1, 2], [0, 2, 3], [3, 2, 5], [3, 5, 4], [0, 3, 4], [0, 4, 6], [1, 5, 2], [1, 7, 5]]; g.setAttribute('position', new T.Float32BufferAttribute(f.flatMap(t => t.flatMap(i => p[i])), 3)); return g }
const chevrons = [[-1.4, 1.5], [0, .2], [1.4, -1.1]].map(([, z], i): [T.BufferGeometry, number] => [new T.BoxGeometry(3.4, .05, .42).rotateX(.262).translate(0, .98 - z * .264 + .05, z), i % 2 ? 0xffffff : 0xffca29])
export const buildForms = (): Record<Kind, T.BufferGeometry> => ({
  tree: merge([[new T.CylinderGeometry(.17, .27, 1.3, 6).translate(0, .4, 0), 0x6b4633], [new T.ConeGeometry(1.75, 2.5, 7).translate(0, 2, 0), 0x2c6b58], [new T.ConeGeometry(1.35, 2.2, 7).translate(0, 3.3, 0), 0x338066], [new T.ConeGeometry(.92, 1.9, 7).translate(0, 4.6, 0), 0x3f9474], [new T.ConeGeometry(.62, 1, 7).translate(0, 5.24, 0), 0xf3f9ff], [new T.ConeGeometry(1.42, .5, 7).translate(0, 2.9, 0), 0xe8f3ff]]),
  rock: merge([[new T.DodecahedronGeometry(1, 0).scale(1.15, .85, 1), 0x6c7796], [new T.DodecahedronGeometry(.8, 0).scale(1.1, .42, 1).translate(0, .56, 0), 0xf4f9ff]]),
  coin: merge([[new T.CylinderGeometry(.46, .46, .12, 18).rotateX(Math.PI / 2), 0xffc21f], [new T.CylinderGeometry(.31, .31, .15, 18).rotateX(Math.PI / 2), 0xffe582]]),
  ramp: merge([[wedge(), 0xff4f6d], ...chevrons]),
  rail: merge([[new T.BoxGeometry(.5, .22, 15).translate(0, .72, 0), 0xffb52e], [new T.BoxGeometry(.3, .06, 15).translate(0, .86, 0), 0xfff1c4], ...[-6, 0, 6].map((z): [T.BufferGeometry, number] => [new T.BoxGeometry(.18, 1.7, .18).translate(0, -.1, z), 0x3b4470])]),
  snowman: merge([[new T.IcosahedronGeometry(.62, 1).translate(0, .5, 0), 0xffffff], [new T.IcosahedronGeometry(.44, 1).translate(0, 1.3, 0), 0xffffff], [new T.IcosahedronGeometry(.32, 1).translate(0, 1.93, 0), 0xffffff], [new T.ConeGeometry(.07, .42, 5).rotateX(Math.PI / 2).translate(0, 1.93, .42), 0xff8a2b], [new T.CylinderGeometry(.24, .24, .32, 10).translate(0, 2.32, 0), 0x2b2f4d], [new T.TorusGeometry(.33, .09, 5, 12).rotateX(Math.PI / 2).translate(0, 1.62, 0), 0xff4f6d]]),
  gate: merge([-1, 1].flatMap((x): [T.BufferGeometry, number][] => [[new T.CylinderGeometry(.06, .06, 2.8, 6).translate(x * 3.1, 1.3, 0), 0xffffff], [new T.BoxGeometry(1.1, .8, .05).translate(x * 2.52, 2.2, 0), 0x22b8ff]])),
  star: merge([[new T.OctahedronGeometry(.62, 0), 0x6ff0ff], [new T.TorusGeometry(.92, .07, 6, 22), 0xffffff]]),
  magnet: merge([[new T.TorusGeometry(.5, .2, 8, 14, Math.PI).rotateZ(Math.PI), 0xff3d5e], [new T.BoxGeometry(.4, .34, .4).translate(-.5, .16, 0), 0xffffff], [new T.BoxGeometry(.4, .34, .4).translate(.5, .16, 0), 0xffffff]]),
  shield: merge([[new T.IcosahedronGeometry(.44, 1), 0x7dffb0], [new T.TorusGeometry(.76, .08, 6, 22), 0xffffff], [new T.TorusGeometry(.76, .08, 6, 22).rotateY(Math.PI / 2), 0xffffff]]),
  // Another rider on the mountain, seen from behind.
  skier: merge([...[-.2, .2].flatMap((x): [T.BufferGeometry, number][] => [[new T.BoxGeometry(.12, .05, 1.9).translate(x, .04, 0), 0x35e0ff], [new T.CapsuleGeometry(.12, .5, 3, 7).translate(x, .45, .02), 0x29305a]]), [new T.CapsuleGeometry(.27, .42, 4, 9).translate(0, 1.12, -.06), 0x8d5bff], [new T.BoxGeometry(.5, .1, .5).translate(0, 1.12, -.06), 0xffe066], [new T.IcosahedronGeometry(.25, 1).translate(0, 1.72, -.1), 0xffe066],
    ...[-.46, .46].flatMap((x): [T.BufferGeometry, number][] => [[new T.CapsuleGeometry(.08, .4, 3, 6).rotateZ(x * 1.6).translate(x * .85, 1.18, -.12), 0x7a48ee], [new T.CylinderGeometry(.025, .025, 1.15, 5).rotateX(.5).translate(x * 1.15, .72, .1), 0xdfe6ff]])]),
  ball: merge([[new T.IcosahedronGeometry(1.25, 1), 0xf6faff], ...[[.8, .5, .7], [-.7, .8, -.3], [.1, -.9, .8], [-.5, -.4, .95], [.4, .7, -.9]].map(([x, y, z]): [T.BufferGeometry, number] => [new T.DodecahedronGeometry(.42, 0).translate(x, y, z), 0xd4e3fb])]),
  pole: merge([[new T.CylinderGeometry(.07, .07, 2.5, 6).translate(0, 1.1, 0), 0xff5a2e], [new T.CylinderGeometry(.075, .075, .4, 6).translate(0, 1.5, 0), 0xffffff], [new T.CylinderGeometry(.075, .075, .4, 6).translate(0, .7, 0), 0xffffff], [new T.ConeGeometry(.3, .85, 3).rotateZ(-Math.PI / 2).translate(.46, 2.1, 0), 0xffca29]]),
  arch: merge([...[-1, 1].flatMap((x): [T.BufferGeometry, number][] => [[new T.CapsuleGeometry(.72, 5, 5, 12).translate(x * 8.6, 2.6, 0), x < 0 ? 0xff4f6d : 0x22b8ff], [new T.CapsuleGeometry(.74, .3, 4, 12).translate(x * 8.6, 3.6, 0), 0xffffff]]), [new T.CapsuleGeometry(.72, 15.6, 5, 12).rotateZ(Math.PI / 2).translate(0, 6, 0), 0xffca29], ...[-6, -2, 2, 6].map((x): [T.BufferGeometry, number] => [new T.CapsuleGeometry(.75, .5, 4, 12).rotateZ(Math.PI / 2).translate(x, 6, 0), 0xffffff])]),
  cabin: merge([[new T.BoxGeometry(5.4, 3.2, 4.4).translate(0, 1.4, 0), 0x7a4a33], ...[.3, 1.1, 1.9, 2.7].map((y): [T.BufferGeometry, number] => [new T.BoxGeometry(5.6, .12, 4.6).translate(0, y, 0), 0x5d3626]), [roof(6.8, 2.5, 5.8).translate(0, 2.9, 0), 0xf4f9ff], [new T.BoxGeometry(.8, 1.9, .8).translate(1.5, 5, .4), 0x8c5b48], [new T.BoxGeometry(.95, .3, .95).translate(1.5, 5.95, .4), 0xf4f9ff], [new T.BoxGeometry(1.1, 1.9, .1).translate(0, .8, 2.24), 0x3d2219]]),
  window: merge([...[-1.75, 1.75].map((x): [T.BufferGeometry, number] => [new T.BoxGeometry(1, .95, .08).translate(x, 1.55, 2.24), 0xffc45c]), ...[-1.1, 1.1].map((z): [T.BufferGeometry, number] => [new T.BoxGeometry(.08, .95, .9).translate(-2.74, 1.55, z), 0xffc45c]), [new T.SphereGeometry(.13, 8, 6).translate(0, 2.05, 2.3), 0xffe7a8]]),
  pylon: merge([[new T.CylinderGeometry(.18, .3, 11, 7).translate(0, 5, 0), 0x55618f], [new T.BoxGeometry(5.2, .3, .3).translate(0, 10.3, 0), 0x55618f], ...[-2.4, 2.4].map((x): [T.BufferGeometry, number] => [new T.CylinderGeometry(.24, .24, .5, 8).rotateX(Math.PI / 2).translate(x, 10, 0), 0xffca29])]),
  chair: merge([[new T.CylinderGeometry(.04, .04, 2, 5).translate(0, -1, 0), 0xdfe6ff], [new T.BoxGeometry(1.7, .12, .6).translate(0, -2.1, 0), 0xff4f6d], [new T.BoxGeometry(1.7, .75, .1).translate(0, -1.75, .3), 0xff4f6d], [new T.CapsuleGeometry(.2, .34, 3, 7).translate(-.4, -1.66, 0), 0x29c4a9], [new T.IcosahedronGeometry(.19, 1).translate(-.4, -1.16, 0), 0xfff1c4], [new T.BoxGeometry(.1, .05, 1.5).translate(-.4, -2.5, -.3), 0xffca29]]),
  cable: merge([[new T.CylinderGeometry(.05, .05, 1, 5).rotateX(Math.PI / 2), 0x3b4470]]),
})

// Snow, confetti and fireworks. Each mote has its own size, colour and fade, and none of them ever smears across the lens.
export class Motes {
  readonly mesh: T.Points
  private readonly bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; full: number; size: number; weight: number }[]
  private readonly spot: Float32Array
  private readonly tint: Float32Array
  private readonly look: Float32Array
  private at = 0
  constructor(count: number) {
    this.bits = Array.from({ length: count }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, full: 1, size: 0, weight: 1 }))
    this.spot = new Float32Array(count * 3)
    this.tint = new Float32Array(count * 3)
    this.look = new Float32Array(count * 2)
    const shape = new T.BufferGeometry()
    shape.setAttribute('position', new T.BufferAttribute(this.spot, 3))
    shape.setAttribute('tint', new T.BufferAttribute(this.tint, 3))
    shape.setAttribute('look', new T.BufferAttribute(this.look, 2))
    this.mesh = new T.Points(shape, new T.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { scale: { value: 600 } },
      vertexShader: 'attribute vec3 tint; attribute vec2 look; uniform float scale; varying vec4 c; void main(){ vec4 v = modelViewMatrix * vec4(position,1.); c = vec4(tint, look.y * smoothstep(1.,4.5,-v.z)); gl_PointSize = min(look.x * scale / max(.1,-v.z), 120.); gl_Position = projectionMatrix * v; }',
      fragmentShader: 'varying vec4 c; void main(){ float a = smoothstep(1.,.2,length(gl_PointCoord - .5) * 2.) * c.a; if (a < .01) discard; gl_FragColor = vec4(c.rgb, a);\n#include <colorspace_fragment>\n}',
    }))
    this.mesh.frustumCulled = false
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, colour: number, weight = 1) {
    const i = this.at = (this.at + 1) % this.bits.length
    Object.assign(this.bits[i], { x, y, z, vx, vy, vz, life, full: life, size, weight })
    c1.setHex(colour).toArray(this.tint, i * 3)
  }
  frame(dt: number, scale: number) {
    ;(this.mesh.material as T.ShaderMaterial).uniforms.scale.value = scale
    this.bits.forEach((b, i) => {
      if (b.life > 0) {
        b.life -= dt
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
        b.vy -= 11 * b.weight * dt
        const drag = 1 - dt * 1.5
        b.vx *= drag; b.vz *= drag
      }
      const t = Math.max(0, b.life / b.full)
      this.spot[i * 3] = b.x; this.spot[i * 3 + 1] = b.y; this.spot[i * 3 + 2] = b.z
      this.look[i * 2] = b.size * (1.5 - t * .5)
      this.look[i * 2 + 1] = Math.min(1, t * 1.8)
    })
    for (const name of ['position', 'tint', 'look']) this.mesh.geometry.attributes[name].needsUpdate = true
  }
}

// Jacket, trousers, board and helmet. A new one with every level.
export const outfits = [[0xff4f6d, 0x2b3560, 0xffca29, 0x31d0ff], [0x18b98f, 0x2a2440, 0xff7a3d, 0xffe066], [0x7d5bff, 0x1d2c4d, 0x4df0c0, 0xff6fa8], [0xffb52e, 0x3a2147, 0xff4fa0, 0xffffff], [0x1f8bff, 0xf1f5ff, 0xff5a3d, 0xffca29], [0x20243f, 0x4b2d8a, 0x6dff8f, 0xff4d4d], [0xffffff, 0xd6335c, 0x33c9ff, 0x222849]] as const
export const missions: Mission[] = [
  { id: 'coins', text: n => `Collect ${n} coins`, start: 30, step: 25, keep: true }, { id: 'metres', text: n => `Ride ${n.toLocaleString('en-US')} m`, start: 600, step: 400 }, { id: 'snowmen', text: n => `Smash ${n} snowmen`, start: 2, step: 2, keep: true },
  { id: 'spin', text: n => `Spin ${n}° in one jump`, start: 360, step: 180, most: 1080 }, { id: 'gates', text: n => `Take ${n} gates in a row`, start: 3, step: 1, most: 12 }, { id: 'close', text: n => `Squeeze past ${n} trees`, start: 4, step: 3, keep: true },
  { id: 'flips', text: n => `Land ${n} flips`, start: 2, step: 2, keep: true }, { id: 'grind', text: n => `Grind ${n} m of rail`, start: 20, step: 20, keep: true }, { id: 'combo', text: n => `Reach a ${n}x combo`, start: 3, step: 1, most: 10 },
  { id: 'clean', text: n => `Land ${n} tricks clean`, start: 3, step: 2, keep: true }, { id: 'leap', text: n => `Jump over ${n} ${n === 1 ? 'rider' : 'riders'}`, start: 1, step: 1, keep: true }, { id: 'speed', text: n => `Reach ${n} km/h`, start: 100, step: 5, most: 125 },
]
