import * as T from 'three'
import { randomSource, type Flight, type EventKind } from '../../../shared/flight.ts'
import { look } from '../storm/air.ts'
import { ball, crowd, fuse, join, put, ring, rock, rod, slab, turned } from '../storm/parts.ts'
import type { Palette } from '../storm/sky.ts'
import { Storm } from '../storm/storm.ts'
import type { Recipe } from '../storm/surface.ts'

const LANE = 4.8, PART = 16, Q = Math.PI / 2
const D = new T.Object3D(), light = new T.Color()
const deck: Recipe = { low: 0x1b2033, high: 0x3b4460, groove: 0x080a12, grid: 'panels', cells: [4, 4], gap: .016, deep: .3, bumps: [18, .16], scratches: .12, wear: .3, dirt: .5, rough: [.5, .2], metal: [.3, .4], seed: 63 }
const girder: Recipe = { low: 0x232a44, high: 0x56607f, groove: 0x0d1120, grid: 'panels', cells: [3, 6], gap: .02, deep: .25, bumps: [16, .12], rivets: .4, wear: .6, dirt: .6, rough: [.5, .2], metal: [.6, .3], seed: 64 }
const cliff: Recipe = { low: 0x211d36, high: 0x5c5878, bumps: [6, .5], ridges: [5, .8], rough: [.82, .16], dirt: .5, seed: 65 }
const slag: Recipe = { low: 0x1c1216, high: 0x5a4038, bumps: [8, .6], pits: [9, -.3], rough: [.8, .16], seed: 66 }

// One sky for each of the three sectors.
const skies: Palette[] = look.sky ? [
  { low: 0xff8f84, mid: 0x554a98, high: 0x12122f, sun: 0xff9c66, dark: 0x131228, lit: 0x7f79c4, under: 0x171a38, cover: .78, power: 1.25, gap: 1.15 }, { low: 0x52cfe0, mid: 0x25578f, high: 0x07122a, sun: 0xa4ecff, dark: 0x0a1526, lit: 0x5b93bd, under: 0x0d2136, cover: .8, power: 1.2, gap: 1.1 },
  { low: 0xffb04e, mid: 0x7a3a66, high: 0x1e0d2a, sun: 0xffbe4a, dark: 0x1c0f22, lit: 0xb07a98, under: 0x261630, cover: .78, power: 1.25, gap: 1.25 },
] : ([[0xff9fb0, 0x7a4a9c, 0x14143a], [0x8fd8e0, 0x3a6aa0, 0x0a1834], [0xffc890, 0x8a4a78, 0x220f34]] as const).map(([low, mid, high]) => ({ low, mid, high, sun: 0xffe0c0, dark: 0, lit: 0, under: mid, stars: 1 }))

// The ringed planet that has always hung over this road.
const planet = `float n2(vec2 v){ vec2 i = floor(v), f = fract(v); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
vec3 clearSky(vec3 d){ float y = d.y; vec3 c = mix(uLow, uMid, smoothstep(-.02, .26, y)); c = mix(c, uHigh, smoothstep(.22, .8, y)); float a = max(0., dot(d, uSunAt)); c += uSunTint * (pow(a, 7.) * .3 + pow(a, 80.) * .8);
  vec3 P = normalize(vec3(.24, .25, -1.)), R = normalize(cross(vec3(0, 1, 0), -P)), U = cross(-P, R); vec2 q = vec2(dot(d, R), dot(d, U)) / .25; if (dot(d, P) < 0.) return c;
  float l = length(q); vec2 e = mat2(.96, .28, -.28, .96) * q; e.y *= 4.6; float r = length(e), grit = n2(vec2(r * 46., 1.)) * .6 + n2(vec2(r * 131., 4.)) * .4, band = smoothstep(1.3, 1.36, r) * smoothstep(2.2, 2.02, r) * (.32 + .68 * grit) * (1. - .75 * smoothstep(.03, .0, abs(r - 1.72)));
  vec3 N = vec3(q, sqrt(max(0., 1. - l * l))); float lit = smoothstep(-.25, .95, dot(N, normalize(vec3(-.5, -.72, .42)))), bands = n2(vec2(q.y * 9. + n2(q * 3.) * 1.4, 2.)) * .6 + n2(vec2(q.y * 25. + q.x, 7.)) * .25;
  vec3 globe2 = mix(uHigh * .6, mix(uMid, uLow, .45 + bands * .5), lit) + uSunTint * pow(1. - N.z, 3.) * lit * .9; vec3 dust = mix(uMid, uLow * 1.15, .55) + uSunTint * .2;
  c = mix(c, dust, band * .8 * step(0., e.y)); c = mix(c, globe2, smoothstep(1., .985, l)); c += uSunTint * .25 * smoothstep(1.16, 1., l) * step(1., l) * smoothstep(.4, -.8, q.y); return mix(c, dust, band * .8 * step(e.y, 0.)); }`

type Crowd = T.InstancedMesh
function stamp(mesh: Crowd, color?: number) {
  D.updateMatrix()
  mesh.setMatrixAt(mesh.count, D.matrix)
  if (color !== undefined) mesh.setColorAt(mesh.count, light.setHex(color))
  mesh.count++
}

// Sixteen metres of road on a bridge over the sea: deck, lane lights, rails and the steel underneath. It repeats for ever.
function road(storm: Storm, strips: T.Material[]): [T.BufferGeometry, T.Material[]] {
  const at = -PART / 2, steel: T.BufferGeometry[] = [], cold: T.BufferGeometry[] = [], hot: T.BufferGeometry[] = [], pale: T.BufferGeometry[] = []
  for (const x of [-7.2, -2.4, 2.4, 7.2]) for (const z of [2, 6, 10, 14]) pale.push(put(slab(.1, .03, 2.5, .012), x, .005, -z))
  for (const s of [-1, 1]) {
    const neon = s < 0 ? cold : hot
    steel.push(put(slab(.7, .34, PART, .06), s * 12.5, .14, at), put(slab(.16, .12, PART, .03), s * 13.05, 1.5, at), put(rod(.05, PART, 8), s * 13.05, .95, at, [Q]), put(rod(.05, PART, 8), s * 13.05, .55, at, [Q]), put(slab(1.5, 2.3, PART, .08), s * 9.4, -1.8, at), put(slab(2, .22, PART, .05), s * 9.4, -3, at), put(slab(1.5, .14, PART, .04), s * 14, -.26, at))
    neon.push(put(slab(.14, .05, PART, .02), s * 12.05, .02, at), put(slab(.07, .05, PART, .02), s * 12.96, 1.58, at), put(slab(.05, .07, PART, .02), s * 14.72, -.24, at))
    for (let z = 1; z < PART; z += 2) { steel.push(put(slab(.14, 1.35, .2, .03), s * 13.05, .85, -z), put(slab(.1, .9, .16, .03), s * 13.5, .1, -z, [0, 0, s * .8])); if (z % 4 === 1) steel.push(put(slab(.24, .5, .5, .06), s * 13.05, .5, -z)) }
    for (let z = 2; z < PART; z += 4) steel.push(put(slab(.16, 2.1, .2, .03), s * 10.24, -1.8, -z), put(rod(.09, 9.6, 8), s * 4.6, -1.9, -z, [0, 0, Q + s * .18]))
  }
  for (const z of [0, 8]) steel.push(put(slab(24, .07, .22, .02), 0, .004, -z - .1), put(slab(18, .9, .5, .06), 0, -1.1, -z - .1))
  for (const x of [-4.8, 0, 4.8]) steel.push(put(slab(.9, .05, .9, .02), x, .006, -4.4), put(slab(.5, .07, .5, .02), x, .008, -4.4))
  const { surfaces } = storm
  return fuse([[surfaces.wear(deck, { tile: 10, pools: 1, relief: .45 }), [put(slab(25, .8, PART, .02), 0, -.4, at)]], [surfaces.wear(girder, { tile: 4 }), steel], [strips[0], cold], [strips[1], hot], [strips[2], pale]])
}

export class Course {
  readonly scene = new T.Scene()
  readonly camera = new T.PerspectiveCamera(60, 1, .1, 1300)
  readonly storm: Storm
  private readonly rand = randomSource(242)
  private readonly rocks = Array.from({ length: 52 }, () => ({ x: 20 + this.rand() * 61, y: this.rand() * 19 - 10, z: this.rand() * 256, w: 2 + this.rand() * 9 }))
  private readonly dust = Array.from({ length: 84 }, () => ({ x: (this.rand() - .5) * 60, y: this.rand() * 32, z: this.rand() * 90 }))
  private readonly strips = [0x3fe6ff, 0xff4fa6, 0x86c4ff].map((c, i) => { const m = new T.MeshBasicMaterial({ toneMapped: false }); m.userData.at = new T.Color(c).multiplyScalar(i < 2 ? 1.7 : .9); return m })
  private readonly engine = new T.PointLight(0x39c8ff, 0, 16, 1.5)
  private readonly sun = new T.DirectionalLight(0xffc09a, look.sky ? 1.7 : 3)
  private readonly meshes: Record<'road' | 'piers' | 'rocks' | 'shards' | 'cross' | 'halo' | 'rings' | 'stacks' | 'stacks2' | 'tallL' | 'tallR' | 'lowL' | 'lowR' | 'sparks' | 'lines', Crowd>
  private readonly nose = new T.Group()
  private readonly focus = new T.Vector3()
  private readonly lean = new T.Vector3()
  private particles: { pos: T.Vector3; v: T.Vector3; life: number; tint: number }[] = []
  private roll = 0
  private shake = 0
  private power = 0
  private follow = 0
  private elapsed = 0
  private pilotX = 0
  private sector = 0
  private speed = 0
  private travel = 0

  constructor(renderer: T.WebGLRenderer, glow: T.Texture) {
    const { scene, strips } = this, storm = this.storm = new Storm(renderer, scene, {
      palette: skies[0], clear: planet, eye: [.24, .25, -1, .62], radius: 900, sunAt: [-.3, .09, -1], mist: [.0019, .03, -11], rain: { drops: 2400, splashes: 900, area: 44, box: [40, 24, 46], fall: [1, -20, 0], size: 1.5 },
      sea: { level: -11, deep: 0x070c1e, shallow: 0x27608a, glow: 0x5f96c8, size: 7.5, length: 1.5, chop: .95, frothy: 1, shine: .5 }, grade: { exposure: 1.14, contrast: 1.13, colour: 1.12, shadows: [.94, .97, 1.13], lights: [1.05, 1, .96], edge: .34, bloom: .6, from: 1 },
    }), { surfaces } = storm
    storm.light({ at: [0, 1.5, -6], tint: 0xff9a44, power: 92, reach: 40, haze: .0008 })
    // Headlights: the one warm light on the road, carried on the nose.
    const bulb = new T.MeshBasicMaterial({ color: new T.Color(0xffb45e).multiplyScalar(look.bloom ? 5 : 1.4), toneMapped: false })
    for (const s of [-1, 1]) { const lens = new T.Mesh(new T.SphereGeometry(.11, 14, 10), bulb); lens.position.set(s * .2, .02, -2.2); this.nose.add(lens) }
    scene.add(this.nose)
    this.sun.position.set(-9, 15, -22)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    Object.assign(this.sun.shadow.camera, { left: -20, right: 20, top: 34, bottom: -16, near: 1, far: 80 })
    this.sun.shadow.normalBias = .04
    storm.air.uKeyAt.value.copy(this.sun.position).normalize()
    scene.add(this.sun, this.engine, new T.HemisphereLight(0xd5e3ff, 0x3a3060, look.sky ? .25 : 1.4))
    for (const m of strips) m.color.copy(m.userData.at)
    const steel = surfaces.wear(girder, { tile: 3 }), stone = surfaces.wear(cliff, { tile: 9 }), lava = surfaces.wear(slag, { tile: 1.5, emissive: 0xff5a1a, glow: 2.6 }), gem = surfaces.plain({ color: 0xffb21a, roughness: .06, metalness: .35, emissive: 0xff9a10, emissiveIntensity: .55, flatShading: true }), gold = surfaces.plain({ color: 0xffdf9a, roughness: .2, metalness: 1 }), mend = surfaces.plain({ color: 0x28ffca, roughness: .2, emissive: 0x12e0a8, emissiveIntensity: .8 })
    lava.emissiveMap = surfaces.veins(4, .11, 3)
    const add = (n: number, [g, m]: [T.BufferGeometry, T.Material | T.Material[]], shadows = true) => { const mesh = crowd(g, m as T.Material, n, shadows); mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); scene.add(mesh); return mesh }
    const mast = (h: number, paint: T.Material) => fuse([[steel, [put(rod(.34, .3, 10, .28), 0, .1, 0), put(rod(.17, h, 10, .11), 0, h / 2, 0), put(slab(.5, h * .8, .16, .05), 0, h * .46, -.12), put(slab(.66, .16, .9, .05), 0, h + .04, .1), ...[.25, .5, .75].map(k => put(ring(.2, .035, 14, 6), 0, h * k, 0, [Q]))]], [paint, [put(slab(.14, h * .74, .07, .02), 0, h * .48, .15), put(slab(.46, .05, .7, .02), 0, h - .07, .14), put(ball(.08, 8), 0, h + .2, .1)]]])
    const plain = (color: number, more: T.MeshBasicMaterialParameters = {}) => new T.MeshBasicMaterial({ color, ...more })
    this.meshes = {
      road: add(16, road(storm, strips)), piers: add(5, [join([put(rod(1.9, 16, 20, 1.5), -9.4, -11, 0), put(rod(1.9, 16, 20, 1.5), 9.4, -11, 0), put(slab(24, 1.6, 3, .2), 0, -3.8, 0), put(slab(20, 1, 1.4, .12), 0, -7.5, 0)]), steel]),
      rocks: add(32, [rock(17, 4, [1, 1, 1], 16, .13), lava]), shards: add(24, fuse([[gem, [turned([[0, -1], [.5, -.3], [.62, .12], [.4, .62], [0, .86]], 6)]], [gold, [ring(.72, .04, 30), put(ring(.72, .03, 30), 0, 0, 0, [0, Q])]]])),
      cross: add(6, [join([slab(1, .3, .3, .08), slab(.3, 1, .3, .08), put(ring(.78, .06, 30), 0, 0, 0)]), mend]),
      halo: add(48, [new T.PlaneGeometry(), plain(0xffffff, { transparent: true, blending: T.AdditiveBlending, depthWrite: false, map: glow, opacity: .5 })], false), rings: add(48, [new T.RingGeometry(.82, 1, 48), plain(0xffffff, { transparent: true, opacity: .85, side: T.DoubleSide, depthWrite: false })], false),
      stacks: add(30, [join([rock(21, 4, [1, 1, 1], 18, .1)], { scale: 5 }), stone], false), stacks2: add(30, [join([rock(22, 4, [1, 1, 1], 18, .1)], { scale: 5 }), stone], false),
      tallL: add(6, mast(3.1, strips[0])), tallR: add(6, mast(3.1, strips[1])), lowL: add(10, mast(1, strips[0])), lowR: add(10, mast(1, strips[1])),
      sparks: add(150, [new T.OctahedronGeometry(1, 0), new T.MeshBasicMaterial({ toneMapped: false })], false), lines: add(84, [new T.BoxGeometry(), plain(0xffffff, { transparent: true, opacity: .4, depthWrite: false, blending: T.AdditiveBlending })], false),
    }
    // Colours have to be there from the start, or the first one used would stop the race to build a shader.
    for (const k of ['halo', 'rings', 'sparks', 'lines'] as const) this.meshes[k].setColorAt(0, light)
    for (const k of ['road', 'rocks', 'tallL', 'tallR', 'lowL', 'lowR'] as const) storm.land(this.meshes[k])
  }

  reset() {
    this.shake = this.power = this.roll = this.follow = this.pilotX = this.elapsed = this.sector = 0
    this.particles.length = 0
    this.storm.sky.set(skies[0])
  }

  effect(kind: EventKind) {
    if (kind === 'hit') this.shake = .32
    if (!['shard', 'repair', 'smash', 'hit', 'boost'].includes(kind)) return
    const tint = kind === 'shard' ? 0xffde20 : kind === 'hit' || kind === 'smash' ? 0xff4e15 : 0x20eaff
    for (let i = 0; i < (kind === 'shard' ? 13 : 38); i++) {
      const angle = this.rand() * Math.PI * 2, velocity = 3 + this.rand() * 8
      this.particles.push({ pos: new T.Vector3(this.pilotX, 1.8, -1.15), v: new T.Vector3(Math.cos(angle) * velocity, Math.sin(angle) * velocity, this.rand() * 17 + 1), life: .26 + this.rand() * .42, tint: i % 4 ? tint : 0xffffff })
    }
    if (this.particles.length > 150) this.particles.splice(0, this.particles.length - 150)
  }

  private obstacles(f: Flight) {
    const { rocks, shards, cross, rings, halo } = this.meshes
    for (let i = f.cursor; i < f.items.length; i++) {
      const item = f.items[i], z = (f.distance - item.at) / 100
      if (z < -186) break
      const x = item.lane * LANE, t = this.elapsed + i * 37, y = 1.88 + Math.sin(3 * t) * .085, rocky = item.kind === 'rock', repair = item.kind === 'repair', color = rocky ? 0xff301a : repair ? 0x05ffc7 : 0xffba00
      D.position.set(x, y, z)
      D.rotation.set(0, 0, 0)
      D.scale.setScalar(rocky ? 8.7 : 4.9)
      stamp(halo, color)
      if (rocky) {
        D.scale.set(2.04, 2.19, 1.72)
        D.rotation.set(.31 * t, .48 * t, .35 * t)
        stamp(rocks)
      } else if (repair) {
        D.scale.setScalar(1.6)
        stamp(cross)
      } else {
        D.rotation.set(.02, this.elapsed * 3 + i * .51, .17)
        D.scale.set(1.1, 1.36, 1.1)
        stamp(shards)
      }
      D.position.y = .065
      D.rotation.set(-Math.PI / 2, 0, 0)
      D.scale.setScalar(rocky ? 2.13 : .65)
      stamp(rings, color)
    }
  }

  private environment(dt: number) {
    const { road, piers, stacks, stacks2, tallL, tallR, lowL, lowR, lines, sparks } = this.meshes, { travel } = this
    D.rotation.set(0, 0, 0)
    D.scale.setScalar(1)
    for (let i = 0; i < 16; i++) { D.position.set(0, 0, travel % PART + 30 - i * PART); stamp(road) }
    for (let i = 0; i < 5; i++) { D.position.set(0, 0, travel % 48 + 20 - i * 48); stamp(piers) }
    this.rocks.forEach(({ x, y, z, w }, i) => {
      const near = (z + travel * .78) % 256 - 221, rise = T.MathUtils.smoothstep(near, -221, -155)
      D.position.set((x + 6) * (i % 2 ? 1 : -1), y * (i % 4 ? 1 : .38) - 14, near)
      D.rotation.set(.08, i * 9.48, x * .006 * (i % 2 ? 1 : -1))
      D.scale.set(w * .87, w * 3 * rise, w)
      stamp(i % 2 ? stacks : stacks2)
    })
    for (const s of [-1, 1]) for (let i = 0; i < 10; i++) {
      const tall = i % 3 === 0
      D.rotation.set(0, 0, -.1 * s)
      D.scale.setScalar(1)
      D.position.set(13.6 * s, tall ? .1 : .5, (travel + 20 + i * 19) % 190 - 162)
      stamp(s < 0 ? tall ? tallL : lowL : tall ? tallR : lowR)
    }
    D.rotation.set(0, 0, 0)
    this.dust.forEach(({ x, y, z }, i) => {
      if (Math.abs(x) < 7 && y < 6) return
      D.position.set(x, y, (z + travel * 1.12) % 90 - 70)
      D.scale.set(.02, .02, .46 + this.power * 5)
      stamp(lines, i % 2 ? 0xf2ffff : 0x77baff)
    })
    this.particles = this.particles.filter(p => (p.life -= dt) > 0)
    for (const p of this.particles) {
      p.pos.addScaledVector(p.v, dt)
      D.position.copy(p.pos)
      D.scale.set(p.life * .176, p.life * .176, p.life * .61)
      stamp(sparks, p.tint)
    }
  }

  render(f: Flight, ship: T.Group, dt: number, motion: boolean) {
    const { camera, storm } = this, aspect = innerWidth / innerHeight, narrow = T.MathUtils.clamp(1.45 - aspect, 0, 1), ease = 1 - Math.exp(-dt * 9), before = this.travel
    if (ship.parent !== this.scene) this.scene.add(storm.land(ship))
    this.elapsed += dt
    this.power += ((f.boost ? 1 : 0) - this.power) * ease
    this.shake = Math.max(0, this.shake - dt)
    this.pilotX = f.x / 100 * LANE
    this.follow += (this.pilotX - this.follow) * (1 - Math.exp(-dt * (10 + 7 * narrow)))
    const steering = T.MathUtils.clamp((this.pilotX - this.follow) * .24, -.51, .51)
    this.roll += (steering - this.roll) * ease
    ship.position.set(this.pilotX, 1.71 + .079 * Math.sin(this.elapsed * 5), 0)
    ship.rotation.set(.015, -.27 * this.roll, -this.roll)
    ship.scale.setScalar(.352)
    ship.visible = f.hull > 0 && (!f.shield || f.shield % 10 < 7 || !!f.boost)
    const kick = motion ? this.shake : 0
    camera.aspect = aspect
    camera.fov = 61 + narrow * 9 + this.power * (motion ? 9 : 2)
    camera.position.set(this.follow * (.54 + narrow * .41) + kick * Math.sin(this.elapsed * 138), 8.45 + narrow * 6 + kick * Math.cos(this.elapsed * 83), 12.1 + narrow * 7.5)
    camera.rotation.set(-.184, 0, motion ? -.061 * this.roll : 0)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.travel = f.distance / 100
    this.speed += ((dt > 0 ? Math.max(0, this.travel - before) / dt : 0) - this.speed) * Math.min(1, dt * 6)
    storm.air.uTravel.value.set(0, 0, -this.travel)
    const pools = Object.values(this.meshes)
    for (const mesh of pools) mesh.count = 0
    this.obstacles(f)
    this.environment(dt)
    for (const mesh of pools) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    // The sky turns with the sector, the lane lights answer the boost, and the ship carries the one warm lamp.
    storm.sky.set(skies[Math.min(2, f.sector - 1)], f.sector === this.sector ? 1 - Math.exp(-dt * 1.2) : 0)
    this.sector = f.sector
    this.sun.color.copy(storm.sky.uniforms.uSunTint.value)
    storm.air.uKeyTint.value.copy(this.sun.color).multiplyScalar(1.3)
    for (const m of this.strips) m.color.copy(m.userData.at).multiplyScalar(1 + this.power * .9)
    this.engine.position.set(this.pilotX, 1.6, 2.6)
    this.engine.intensity = (16 + this.power * 46) * (ship.visible ? 1 : .2)
    this.nose.position.copy(ship.position)
    this.nose.rotation.copy(ship.rotation)
    this.nose.visible = ship.visible
    storm.lamp.position.set(this.pilotX, 1.5, -6)
    storm.frame(dt, this.focus.set(this.follow * .5, 0, -12), camera, this.lean.set(0, 0, -this.speed * .7))
    return this.power
  }
  ready(draw: () => void) { return this.storm.ready(this.camera, draw) }
  draw(dt: number) { this.storm.render(this.camera); this.storm.pace.sample(dt) }
  dispose() {
    this.storm.dispose()
    this.sun.dispose()
    for (const mesh of Object.values(this.meshes)) { mesh.geometry.dispose(); mesh.dispose(); for (const m of [mesh.material].flat()) m.dispose() }
  }
}
