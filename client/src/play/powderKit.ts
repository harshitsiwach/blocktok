import * as T from 'three'
import type { Mission } from './career.ts'

export type Kind = 'tree' | 'rock' | 'coin' | 'ramp' | 'rail' | 'snowman' | 'gate' | 'star' | 'magnet' | 'shield' | 'skier' | 'ball' | 'pole' | 'arch' | 'cabin' | 'window' | 'pylon' | 'chair' | 'cable'

const c1 = new T.Color()
// Snow, confetti and fireworks. Each mote has its own size, colour and fade, and none of them ever smears across the lens.
export class Motes {
  readonly mesh: T.Points
  private readonly bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; full: number; size: number; weight: number }[]
  private readonly spot: Float32Array
  private readonly tint: Float32Array
  private readonly look: Float32Array
  private at = 0
  // White powder takes the light of the sky and of the lamp. Sparks and confetti have their own.
  readonly light = { value: new T.Color(1, 1, 1) }
  readonly lampAt = { value: new T.Vector3() }
  readonly lampTint = { value: new T.Color(0, 0, 0) }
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
      transparent: true, depthWrite: false, uniforms: { scale: { value: 600 }, light: this.light, lampAt: this.lampAt, lampTint: this.lampTint },
      vertexShader: 'attribute vec3 tint; attribute vec2 look; uniform float scale; uniform vec3 light, lampAt, lampTint; varying vec4 c; void main(){ vec4 v = modelViewMatrix * vec4(position,1.); vec3 l = lampAt - position; c = vec4(tint * mix(vec3(1.), light + lampTint / (1. + dot(l,l) * .35), step(.88, min(tint.r, min(tint.g, tint.b)))), look.y * smoothstep(1.,4.5,-v.z)); gl_PointSize = min(look.x * scale / max(.1,-v.z), 120.); gl_Position = projectionMatrix * v; }',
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
