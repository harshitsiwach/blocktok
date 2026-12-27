import * as T from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { clamp, ease, lerp, newHud, Pad, pick, turn, type Build, type Engine } from './engine.ts'
import { Career } from './career.ts'
import { armory, boonCard, boons, missions, numbers, sectors, type Boon } from './strikeKit.ts'

type Kind = 'skimmer' | 'crawler' | 'lancer' | 'bruiser' | 'warden' | 'burster' | 'guard'
interface Block { x: number; z: number; w: number; d: number; h: number }
interface Foe {
  kind: Kind; root: T.Group; body: T.MeshStandardMaterial; parts: T.Object3D[]; x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; hp: number; full: number
  flash: number; gun: number; seed: number; side: number; age: number; charge: number; aim: T.Vector3; bite: number; beam?: T.Mesh; shield?: T.Mesh; burn: number
}
interface Orb { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; dmg: number; size: number }
interface Drop { kind: 'health' | 'shield' | 'over'; mesh: T.Mesh; age: number }

const HALF = 27, EYE = 1.62, RADIUS = .45
const stats: Record<Kind, { hp: number; r: number; points: number; speed: number; colour: number; body: number }> = {
  skimmer: { hp: 34, r: .72, points: 100, speed: 6.5, colour: 0xff3d9a, body: 0x5b2a63 }, crawler: { hp: 26, r: .56, points: 80, speed: 9, colour: 0x7dff5a, body: 0x2f5a3a }, lancer: { hp: 70, r: .8, points: 220, speed: 3.6, colour: 0xffc93d, body: 0x6b4a22 },
  bruiser: { hp: 210, r: 1.45, points: 450, speed: 2.6, colour: 0xff5a2e, body: 0x5c2a26 },
  burster: { hp: 30, r: .62, points: 90, speed: 4.6, colour: 0xffb52e, body: 0x5a4320 }, guard: { hp: 95, r: .85, points: 260, speed: 3, colour: 0x4dc8ff, body: 0x27405f }, warden: { hp: 1100, r: 2.5, points: 3000, speed: 2.4, colour: 0x9a5bff, body: 0x35245f },
}
const weapons = [
  { name: 'Pulse', wait: .088, dmg: 14, rays: 1, spread: .009, kick: .35, colour: 0x5df0ff, pierce: false },
  { name: 'Scatter', wait: .62, dmg: 13, rays: 10, spread: .075, kick: 1.5, colour: 0xffa14a, pierce: false },
  { name: 'Rail', wait: .95, dmg: 130, rays: 1, spread: 0, kick: 1.9, colour: 0xc98bff, pierce: true },
] as const
const layout: Block[] = [
  { x: 0, z: 0, w: 8, d: 8, h: 1.1 }, { x: 0, z: 0, w: 3.4, d: 3.4, h: 2.3 }, { x: -13, z: -13, w: 5, d: 5, h: 1.6 }, { x: 13, z: 13, w: 5, d: 5, h: 1.6 }, { x: 13, z: -13, w: 3, d: 7, h: 3 }, { x: -13, z: 13, w: 3, d: 7, h: 3 },
  { x: 0, z: -16, w: 9, d: 1.6, h: 2.1 }, { x: 0, z: 16, w: 9, d: 1.6, h: 2.1 }, { x: -19, z: 0, w: 1.6, d: 9, h: 2.1 }, { x: 19, z: 0, w: 1.6, d: 9, h: 2.1 }, { x: -7.5, z: 9, w: 2, d: 2, h: 1 }, { x: 7.5, z: -9, w: 2, d: 2, h: 1 },
  { x: 9, z: 6.5, w: 1.7, d: 1.7, h: 5 }, { x: -9, z: -6.5, w: 1.7, d: 1.7, h: 5 }, { x: -22, z: -22, w: 4, d: 4, h: 6 }, { x: 22, z: 22, w: 4, d: 4, h: 6 }, { x: 22, z: -22, w: 4, d: 4, h: 6 }, { x: -22, z: 22, w: 4, d: 4, h: 6 },
]

const pads = [[10.5, 0], [-10.5, 0], [0, 10.5], [0, -10.5]] as const
// The glowing part of each enemy, in its own space. Hits there count double.
const weak: Record<Kind, [y: number, z: number, r: number]> = { skimmer: [0, .46, .3], crawler: [.1, .43, .27], lancer: [.34, .34, .32], bruiser: [.23, .98, .52], warden: [.4, 1.7, .85], burster: [0, 0, 0], guard: [.12, -.5, .42] }

function panelTexture(seed: number, base: string, line: string) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!
  canvas.width = canvas.height = 256
  c.fillStyle = base
  c.fillRect(0, 0, 256, 256)
  let n = seed
  const r = () => (n = (n * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 26; i++) { c.fillStyle = r() < .5 ? '#ffffff0a' : '#00000024'; const s = 32 * (1 + Math.floor(r() * 3)); c.fillRect(Math.floor(r() * 8) * 32, Math.floor(r() * 8) * 32, s, 32 * (1 + Math.floor(r() * 2))) }
  c.strokeStyle = '#00000066'
  c.lineWidth = 3
  for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(i * 64, 0); c.lineTo(i * 64, 256); c.moveTo(0, i * 64); c.lineTo(256, i * 64); c.stroke() }
  c.strokeStyle = line
  c.lineWidth = 2
  c.strokeRect(1, 1, 254, 254)
  for (let i = 0; i < 9; i++) { c.fillStyle = line; c.fillRect(Math.floor(r() * 8) * 32 + 12, Math.floor(r() * 8) * 32 + 12, 8, 3) }
  const t = new T.CanvasTexture(canvas)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export const strike: Build = ({ root, canvas, sound, touch, calm }): Engine => {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(80, 1, .05, 400), hud = newHud(), pad = new Pad(root, { lock: !touch })
  scene.fog = new T.FogExp2(0x1a1140, .0165)
  scene.background = new T.Color(0x140c33)
  scene.add(camera)
  const v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), q = new T.Quaternion(), m4 = new T.Matrix4(), tint = new T.Color(), up = new T.Vector3(0, 1, 0), forward = new T.Vector3()

  // Sky, light and arena
  const mood = { low: new T.Color(sectors[0].low), mid: new T.Color(sectors[0].mid), high: new T.Color(sectors[0].high), sunTop: new T.Color(sectors[0].sunTop), sunLow: new T.Color(sectors[0].sunLow), fog: new T.Color(sectors[0].fog), light: new T.Color(sectors[0].light), floor: new T.Color(sectors[0].floor) }
  const dome = new T.Mesh(new T.SphereGeometry(300, 32, 18), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: { low: { value: mood.low }, mid: { value: mood.mid }, high: { value: mood.high }, sunTop: { value: mood.sunTop }, sunLow: { value: mood.sunLow } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 low, mid, high, sunTop, sunLow; varying vec3 p; float h(vec2 v){ return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec3 d = normalize(p); float y = d.y; vec3 c = mix(low, mid, smoothstep(-.02,.26,y)); c = mix(c, high, smoothstep(.2,.75,y));
      vec3 s = normalize(vec3(.35,.2,-1.)); float a = distance(d,s); float disc = smoothstep(.285,.28,a); float band = step(.18, fract((d.y - .2) * 26.)) ; c = mix(c, mix(sunTop, sunLow, clamp((d.y+.03)*2.3,0.,1.)), disc * mix(1., band, smoothstep(.3,.02,d.y))); c += sunTop * .2 * smoothstep(.8,.25,a);
      vec2 g = floor(vec2(atan(d.z,d.x)*120., y*150.)); c += step(.9965,h(g)) * smoothstep(.15,.5,y) * (.6+.4*h(g+3.)); gl_FragColor = vec4(c,1.); }`,
  }))
  const dawn = new T.HemisphereLight(0xb7a4ff, 0x2a1a52, 1.5)
  scene.add(dome, dawn)
  const sun = new T.DirectionalLight(0xffa98a, 2)
  sun.position.set(12, 16, -34)
  const flare = new T.PointLight(0x6fe9ff, 0, 15, 1.6)
  scene.add(sun, flare)
  const floorMap = panelTexture(7, '#1d1f45', '#5b6cff')
  floorMap.repeat.set(9, 9)
  const floor = new T.Mesh(new T.PlaneGeometry(HALF * 2 + 8, HALF * 2 + 8), new T.MeshStandardMaterial({ map: floorMap, roughness: .74, metalness: .1, emissive: 0x2a36b8, emissiveMap: floorMap, emissiveIntensity: .5 }))
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)
  const edgePaint = new T.LineBasicMaterial({ color: 0x59e8ff, transparent: true, opacity: .95 }), warmEdge = new T.LineBasicMaterial({ color: 0xff4f9e, transparent: true, opacity: .95 })
  layout.forEach((b, i) => {
    const map = panelTexture(31 + i * 7, i % 3 ? '#2b2a5e' : '#3b2458', '#8f7bff')
    map.repeat.set(Math.max(1, Math.round(b.w / 3)), Math.max(1, Math.round(b.h / 2)))
    const box = new T.BoxGeometry(b.w, b.h, b.d), mesh = new T.Mesh(box, new T.MeshStandardMaterial({ map, roughness: .55, metalness: .2, emissive: 0x6a68d8, emissiveMap: map, emissiveIntensity: .75 })), rim = new T.LineSegments(new T.EdgesGeometry(box), b.h > 2.2 ? warmEdge : edgePaint)
    mesh.position.set(b.x, b.h / 2, b.z)
    rim.position.copy(mesh.position)
    rim.scale.setScalar(1.003)
    scene.add(mesh, rim)
  })
  const wallPaint = new T.ShaderMaterial({ transparent: true, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 }, near: { value: new T.Vector3() } },
    vertexShader: 'varying vec3 w; varying vec2 u; void main(){ u = uv; vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'uniform float t; uniform vec3 near; varying vec3 w; varying vec2 u; void main(){ vec2 g = abs(fract(vec2((w.x+w.z)*.5, w.y*.5 - t*.12)) - .5); float l = smoothstep(.46,.5,max(g.x,g.y)); float close = smoothstep(9.,1.,distance(w,near)); float a = (1.-u.y) * .28 + l * (.12 + close * .8); gl_FragColor = vec4(mix(vec3(.35,.4,1.), vec3(1.,.35,.65), u.y) , a * (1.-u.y)); }' })
  for (let i = 0; i < 4; i++) { const wall = new T.Mesh(new T.PlaneGeometry(HALF * 2, 11), wallPaint); wall.position.set([0, HALF, 0, -HALF][i], 5.5, [-HALF, 0, HALF, 0][i]); wall.rotation.y = i * Math.PI / 2; scene.add(wall) }
  const spires = new T.InstancedMesh(new T.CylinderGeometry(.4, 1.6, 1, 6), new T.MeshStandardMaterial({ color: 0x2a1d58, roughness: .7, flatShading: true }), 60)
  for (let i = 0; i < 60; i++) { const a = i / 60 * 6.283 + Math.sin(i * 7) * .05, r = 46 + (i * 37 % 40), h = 10 + (i * 53 % 34); spires.setMatrixAt(i, m4.compose(v1.set(Math.cos(a) * r, h / 2 - 4, Math.sin(a) * r), q.identity(), v2.set(2.6, h, 2.6))) }
  scene.add(spires)
  // Launch pads: step on one and fly.
  const padPaint = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform float t; varying vec2 u; void main(){ float r = length(u) * 2., w = fract(r * 2.2 - t * 1.3); float a = smoothstep(1.,.92,r) * (smoothstep(.55,1.,w) * .9 + smoothstep(.86,.98,r) * 1.4 + .12); gl_FragColor = vec4(vec3(.35,1.,.72) * a * 1.5, a); }' })
  for (const [x, z] of pads) { const m = new T.Mesh(new T.PlaneGeometry(3, 3), padPaint); m.rotation.x = -Math.PI / 2; m.position.set(x, .04, z); const glow = new T.Mesh(new T.CylinderGeometry(1.2, 1.35, 1.5, 20, 1, true), new T.MeshBasicMaterial({ color: 0x3dffa8, transparent: true, opacity: .08, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })); glow.position.set(x, .75, z); scene.add(m, glow) }

  // Pools
  const glow = (() => { const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = c.height = 64; const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(.3, '#ffffffaa'); g.addColorStop(1, '#ffffff00'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c) })()
  const BITS = 420, bits = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ toneMapped: false }), BITS), bit = Array.from({ length: BITS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0, r: 1, g: 1, b: 1, heavy: true }))
  const LINES = 48, lines = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ toneMapped: false, transparent: true, blending: T.AdditiveBlending, depthWrite: false }), LINES), line = Array.from({ length: LINES }, () => ({ a: new T.Vector3(), b: new T.Vector3(), life: 0, max: 1, size: 0, colour: new T.Color() }))
  const ORBS = 170, orbMesh = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), new T.MeshBasicMaterial({ color: 0xff5a8a, toneMapped: false }), ORBS)
  for (const mesh of [bits, lines, orbMesh]) { mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh) }
  let bitAt = 0, lineAt = 0
  const spray = (x: number, y: number, z: number, n: number, speed: number, colour: number, size = .1, life = .6, heavy = true) => {
    tint.setHex(colour)
    for (let i = 0; i < n; i++) {
      const p = bit[bitAt = (bitAt + 1) % BITS], a = Math.random() * 6.283, e = Math.random() * 2 - 1, v = speed * (.3 + Math.random() * .9), f = Math.sqrt(1 - e * e), bright = .8 + Math.random() * 1.6
      Object.assign(p, { x, y, z, vx: Math.cos(a) * f * v, vy: e * v + (heavy ? speed * .25 : 0), vz: Math.sin(a) * f * v, life, max: life * (.6 + Math.random() * .6), size: size * (.5 + Math.random()), r: tint.r * bright, g: tint.g * bright, b: tint.b * bright, heavy })
    }
  }
  const streak = (a: T.Vector3, b: T.Vector3, size: number, life: number, colour: number, power = 2.4) => { const l = line[lineAt = (lineAt + 1) % LINES]; l.a.copy(a); l.b.copy(b); l.life = l.max = life; l.size = size; l.colour.setHex(colour).multiplyScalar(power) }
  const rings: { mesh: T.Mesh; life: number; grow: number }[] = [], ringShape = new T.RingGeometry(.82, 1, 40)
  const ring = (x: number, y: number, z: number, colour: number, grow: number) => {
    const mesh = new T.Mesh(ringShape, new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(2), transparent: true, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }))
    mesh.position.set(x, y, z)
    mesh.rotation.x = -Math.PI / 2
    scene.add(mesh)
    rings.push({ mesh, life: .5, grow })
  }

  // Enemy models
  const shapes = { core: new T.IcosahedronGeometry(1, 0), eye: new T.SphereGeometry(1, 12, 10), wing: new T.ConeGeometry(.5, 1.6, 4), slab: new T.BoxGeometry(1, 1, 1), hoop: new T.TorusGeometry(1, .09, 6, 26), spike: new T.ConeGeometry(.3, 1, 5) }
  const lights = Object.fromEntries((Object.keys(stats) as Kind[]).map(k => [k, new T.MeshBasicMaterial({ color: new T.Color(stats[k].colour).multiplyScalar(1.35), toneMapped: false })])) as Record<Kind, T.MeshBasicMaterial>
  function model(kind: Kind) {
    const s = stats[kind], g = new T.Group(), body = new T.MeshStandardMaterial({ color: s.body, roughness: .38, metalness: .55, flatShading: true }), parts: T.Object3D[] = []
    const add = (shape: T.BufferGeometry, paint: T.Material, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) => { const mesh = new T.Mesh(shape, paint); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.rotation.set(rx, ry, rz); g.add(mesh); return mesh }
    const light = lights[kind]
    if (kind === 'skimmer') {
      add(shapes.core, body, 0, 0, 0, .5, .38, .62); add(shapes.eye, light, 0, 0, .46, .2)
      for (const x of [-1, 1]) { parts.push(add(shapes.wing, body, x * .72, .06, -.12, .5, .8, .16, 0, 0, x * -1.9)); add(shapes.slab, light, x * .95, .1, -.1, .1, .05, .5) }
    } else if (kind === 'crawler') {
      add(shapes.core, body, 0, 0, 0, .42, .28, .56); for (const x of [-.14, .14]) add(shapes.eye, light, x, .1, .43, .08)
      add(shapes.spike, light, 0, .32, -.16, .38, .46, .38)
      for (const [x, z] of [[-1, .3], [1, .3], [-1, -.3], [1, -.3]]) parts.push(add(shapes.slab, body, x * .47, -.15, z, .09, .57, .1, 0, 0, x * .6))
    } else if (kind === 'lancer') {
      add(shapes.core, body, 0, 0, 0, .42, .98, .42); add(shapes.eye, light, 0, .34, .34, .21); parts.push(add(shapes.hoop, light, 0, 0, 0, .86, .86, .86, 1.57)); add(shapes.spike, body, 0, -1.15, 0, .8, .9, .8, Math.PI)
    } else if (kind === 'burster') {
      add(shapes.core, body, 0, 0, 0, .4); parts.push(add(shapes.eye, light, 0, 0, 0, .3), add(shapes.hoop, body, 0, 0, 0, .52, .52, .9), add(shapes.hoop, body, 0, 0, 0, .52, .52, .9, 1.57))
      for (let k = 0; k < 6; k++) add(shapes.spike, light, Math.sin(k * 1.05) * .5, Math.cos(k * 1.05) * .5, 0, .22, .34, .22, 0, 0, -k * 1.05)
    } else if (kind === 'guard') {
      add(shapes.slab, body, 0, -.05, 0, .84, 1.05, .6); add(shapes.core, body, 0, .72, 0, .34); add(shapes.eye, light, 0, .74, .25, .12); add(shapes.eye, light, 0, .12, -.4, .26); add(shapes.spike, body, 0, -.95, 0, .9, .8, .9, Math.PI)
      for (const x of [-1, 1]) parts.push(add(shapes.slab, body, x * .62, .1, .1, .26, .7, .36))
    } else {
      const k = s.r
      add(shapes.core, body, 0, 0, 0, k * .84); add(shapes.eye, light, 0, k * .16, k * .68, k * .3)
      for (const x of [-1, 1]) { parts.push(add(shapes.slab, body, x * k * .98, -.05, .1, k * .34, k * .8, k * .9)); add(shapes.slab, light, x * k * 1.17, .05, .1, .05, k * .5, k * .5); add(shapes.spike, body, x * k * .5, k * .82, -.1, k * .7, k * .9, k * .7, 0, 0, x * -.4) }
      if (kind === 'warden') parts.push(add(shapes.hoop, light, 0, 0, 0, k * 1.5, k * 1.5, k * 1.5, 1.3), add(shapes.hoop, light, 0, 0, 0, k * 1.32, k * 1.32, k * 1.32, 1.9))
    }
    return { g, body, parts }
  }

  const { hands, guns, muzzle, suit } = armory(weapons.map(w => w.colour)), digits = numbers(scene)
  const flash = new T.Sprite(new T.SpriteMaterial({ map: glow, blending: T.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, opacity: 0 }))
  hands.scale.setScalar(.82)
  hands.add(flash)
  camera.add(hands)

  const me = { x: 0, y: 0, z: 14, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, shield: 0, ground: true, jumps: 0, dash: 0, dashWait: 0, wait: 0, gun: 0, swap: 0, kick: 0, over: 0, fov: 80, tilt: 0, bob: 0, shake: 0, dx: 0, dz: 0, fire: false, grace: 0 }
  let foes: Foe[] = [], orbs: Orb[] = [], drops: Drop[] = [], wave = 0, queue: Kind[] = [], next = 0, rest = 2, chain = 0, chainTime = 0, kills = 0, time = 0, banner = 0, stop = 0
  const none = (): Record<Boon, number> => ({ rapid: 0, power: 0, crit: 0, leech: 0, chain: 0, jump: 0, dash: 0, comet: 0, plate: 0, blast: 0, pierce: 0, glass: 0 })
  let boon = none(), cards: { id: Boon; card: T.Sprite; x: number; z: number; age: number }[] = [], shells: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; mesh: T.Mesh }[] = []
  let sector = sectors[0], dealt = 0, lastKill = -9, streaks = 0, slowmo = 0, padWait = 0, blastWait = 0
  const whole = () => 100 - boon.glass * 30, force = () => (me.over > 0 ? 2 : 1) * (1 + boon.power * .2) * (1 + boon.glass * .6), blastEvery = () => 7 / (1 + boon.blast * .35), dashEvery = () => 1.15 / (1 + boon.dash * .35)
  const engine: Engine = { hud, over: null, thumb: null, frame, begin, press, release, resize, dispose }
  const say = (text: string, note?: string) => { hud.banner = { id: ++banner, text, note } }

  function solid(x: number, y: number, z: number, r: number, high: number): Block | null {
    for (const b of layout) if (y < b.h - .02 && y + high > 0 && Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) return b
    return null
  }
  const ground = (x: number, z: number, r: number, from: number) => { let y = 0; for (const b of layout) if (b.h <= from + .55 && b.h > y && Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r) y = b.h; return y }
  // Slab test of a ray against the arena. Returns the distance to the first surface.
  function blocked(o: T.Vector3, d: T.Vector3, reach: number) {
    let best = d.y < 0 ? Math.min(reach, -o.y / d.y) : reach
    for (const b of layout) {
      let near = 0, far = best
      for (const [p, v, low, high] of [[o.x, d.x, b.x - b.w / 2, b.x + b.w / 2], [o.y, d.y, 0, b.h], [o.z, d.z, b.z - b.d / 2, b.z + b.d / 2]]) {
        if (Math.abs(v) < 1e-6) { if (p < low || p > high) { far = -1; break } continue }
        const a = (low - p) / v, c = (high - p) / v
        near = Math.max(near, Math.min(a, c))
        far = Math.min(far, Math.max(a, c))
      }
      if (near < far && near < best) best = near
    }
    return best
  }

  const shieldShape = new T.CylinderGeometry(1.25, 1.25, 2.1, 6, 1, true, -.95, 1.9)
  function spawn(kind: Kind, x: number, z: number) {
    const { g, body, parts } = model(kind), s = stats[kind], tough = 1 + wave * .045, y = kind === 'skimmer' ? 3.2 : kind === 'lancer' ? 2.4 : kind === 'burster' ? 1.7 : kind === 'guard' ? 1.35 : s.r * .8
    g.position.set(x, y, z)
    scene.add(g)
    foes.push({ kind, root: g, body, parts, x, y, z, vx: 0, vy: 0, vz: 0, r: s.r, hp: s.hp * tough, full: s.hp * tough, flash: 0, gun: 1.2 + Math.random() * 1.6, seed: Math.random() * 99, side: Math.random() < .5 ? 1 : -1, age: 0, charge: 0, aim: new T.Vector3(), bite: 0, burn: 0 })
    if (kind === 'guard') { const f = foes.at(-1)!; f.shield = new T.Mesh(shieldShape, new T.MeshBasicMaterial({ color: new T.Color(0x4dc8ff).multiplyScalar(1.2), transparent: true, opacity: .34, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })); f.shield.position.set(0, .1, .72); g.add(f.shield) }
    ring(x, y, z, s.colour, 7)
    spray(x, y, z, 14, 6, s.colour, .12, .6, false)
    if (engine.over === null && wave) sound.tone(90, .3, .1, 'sawtooth', 300)
  }
  function nextWave() {
    wave++
    let budget = 2.6 + wave * 2.3
    const kinds: [Kind, number, number][] = [['crawler', 1, 1], ['skimmer', 1.5, 1], ['burster', 1.4, 2], ['lancer', 3, 3], ['bruiser', 6, 4], ['guard', 3.4, 6]]
    queue = []
    if (wave % 5 === 0) { queue.push('warden'); budget *= .55 }
    while (budget > 0) { const options = kinds.filter(([, cost, from]) => from <= wave && cost <= Math.max(1, budget)), [kind, cost] = pick(options); queue.push(kind); budget -= cost }
    next = .4
    const place = sectors[Math.floor((wave - 1) / 5) % sectors.length], arrived = wave > 1 && wave % 5 === 1
    if (arrived) sector = place
    say(arrived ? place.name : `Wave ${wave}`, arrived ? `Wave ${wave}` : wave % 5 === 0 ? 'The Warden is here' : wave === 1 ? 'Glowing spots take double damage' : wave === 2 ? 'Bursters blow up. Near their friends is best' : wave === 3 ? 'Lancers charge before they fire. Dash!' : wave === 4 ? 'Bruisers hit hard. Use the Rail' : wave === 6 ? 'Guards only block the front' : undefined)
    mission('wave', wave, true)
    if (boon.plate) me.shield = Math.min(75, me.shield + 20 * boon.plate)
    sound.effect('gate')
  }
  const career = new Career('strike', missions)
  const mission = (id: string, n: number, best = false) => {
    const done = career.count(id, n, best)
    if (!done) return
    hud.score += 500
    feed('Mission done +500', '#7dffb0')
    sound.effect('win')
    if (!done.up) return
    suit(career.level)
    me.hp = whole()
    say(`Level ${career.level + 1}`, `New colours. Every point now counts ${Math.round(career.worth * 100)}%`)
  }
  const feed = (text: string, tone: string) => { hud.feed = [...hud.feed.slice(-3), { id: ++banner, text, tone }] }
  function kill(f: Foe, how = '') {
    if (f.hp < -1e6) return
    f.hp = -1e7
    const s = stats[f.kind], big = f.kind === 'bruiser' || f.kind === 'warden'
    chain++
    chainTime = 3.4
    kills++
    hud.combo = Math.min(8, 1 + Math.floor(chain / 3))
    const quick = time - lastKill < 1.1 ? ++streaks : (streaks = 1), points = Math.round(s.points * hud.combo * (how ? 1.5 : 1) * career.worth)
    lastKill = time
    hud.score += points
    feed(`+${points}${how ? ` ${how}` : ''}`, how ? '#ffd23f' : '#ffffff')
    if (quick >= 3) { hud.score += quick * 60; feed(['Triple', 'Quad', 'Penta'][quick - 3] ?? `${quick} in a row`, '#ff7ab0'); sound.tone(700 + quick * 120, .22, .12, 'triangle', 1500) }
    me.hp = Math.min(whole(), me.hp + (big ? 14 : 4) * (1 + boon.leech))
    mission('kills', 1)
    mission('streak', chain, true)
    mission('quick', quick, true)
    if (how === 'boom') mission('boom', 1)
    else if (me.gun === 2) mission('rail', 1)
    if (f.kind === 'warden') mission('boss', 1)
    if (f.kind === 'burster') { explode(f.x, f.y, f.z, 4.3, 95, true); f.r = 0 }
    if (boon.chain) for (const o of foes) if (o.hp > 0) { const far = Math.hypot(o.x - f.x, o.y - f.y, o.z - f.z); if (far < 5 + boon.chain * 1.5) { streak(new T.Vector3(f.x, f.y, f.z), new T.Vector3(o.x, o.y, o.z), .06, .24, 0xa58bff, 3); damage(o, 16 + boon.chain * 14, false) } }
    if (!queue.length && !foes.some(o => o.hp > 0)) { slowmo = calm ? 0 : .85; say('Clear!', wave % 5 === 0 ? 'The Warden is down' : undefined) }
    spray(f.x, f.y, f.z, big ? 46 : 22, big ? 12 : 8, s.colour, big ? .24 : .16, .9)
    spray(f.x, f.y, f.z, big ? 26 : 12, 6, 0xffffff, .1, .5)
    ring(f.x, f.y, f.z, s.colour, big ? 16 : 8)
    me.shake = Math.max(me.shake, big ? .8 : .22)
    stop = big ? .07 : .02
    sound.effect(big ? 'boom' : 'zap')
    if (chain === 6) say('Rampage!')
    if (chain === 15) say('Unstoppable!')
    const roll = Math.random()
    if (big || roll < .17) {
      const kind = f.kind === 'warden' || (!big && roll < .035) ? 'over' : me.hp < 55 || roll > .1 ? 'health' : 'shield', mesh = new T.Mesh(shapes.core, new T.MeshBasicMaterial({ color: new T.Color({ health: 0x5dff9a, shield: 0x5dc8ff, over: 0xffc93d }[kind]).multiplyScalar(1.6), toneMapped: false, wireframe: kind === 'over' }))
      mesh.scale.setScalar(.34)
      mesh.position.set(f.x, Math.max(.8, f.y), f.z)
      scene.add(mesh)
      drops.push({ kind, mesh, age: 0 })
    }
    remove(f)
    f.hp = -1e7
  }
  function remove(f: Foe) { f.shield?.geometry !== shieldShape || (f.shield.material as T.Material).dispose(); scene.remove(f.root); f.body.dispose(); if (f.beam) { scene.remove(f.beam); (f.beam.material as T.Material).dispose() } f.hp = -1 }
  // Every way of losing health goes through here, so shields, burning and kills behave the same whatever caused them.
  function damage(f: Foe, n: number, crit: boolean, how = '') {
    if (f.hp <= 0) return
    f.hp -= n
    f.flash = 1
    digits.show(f.x, f.y + f.r, f.z, n, crit)
    if (f.hp <= 0) kill(f, how)
  }
  function explode(x: number, y: number, z: number, r: number, dmg: number, hostile: boolean, how = '') {
    ring(x, y, z, hostile ? 0xffb52e : 0x5dffb0, r * 2.4)
    ring(x, y + .3, z, 0xffffff, r * 1.5)
    spray(x, y, z, 44, 13, hostile ? 0xffb52e : 0x5dffb0, .2, .7)
    spray(x, y, z, 18, 7, 0xffffff, .12, .4)
    flare.color.setHex(hostile ? 0xffb52e : 0x5dffb0)
    flare.intensity = 60
    const far = Math.hypot(me.x - x, me.y + 1 - y, me.z - z)
    me.shake = Math.max(me.shake, clamp(1.3 - far / 12, 0, 1))
    sound.effect('boom')
    if (hostile && far < r) hurt(28 * (1 - far / r * .5), x, z)
    for (const f of [...foes]) if (f.hp > 0) { const gap = Math.hypot(f.x - x, f.y - y, f.z - z) - f.r; if (gap < r) { f.vx += (f.x - x) * 3; f.vz += (f.z - z) * 3; damage(f, dmg * (1 - Math.max(0, gap) / r * .6), false, how) } }
  }
  function blast() {
    if (blastWait > 0 || engine.over) return
    blastWait = blastEvery()
    camera.getWorldDirection(v1)
    const mesh = new T.Mesh(shapes.core, new T.MeshBasicMaterial({ color: new T.Color(0x5dffb0).multiplyScalar(1.6), toneMapped: false }))
    mesh.scale.setScalar(.17)
    scene.add(mesh)
    shells.push({ x: me.x + v1.x * .7, y: me.y + EYE - .1 + v1.y * .7, z: me.z + v1.z * .7, vx: v1.x * 23 + me.vx * .4, vy: v1.y * 23 + 4.5, vz: v1.z * 23 + me.vz * .4, life: 1.5, mesh })
    me.kick = Math.max(me.kick, 1)
    sound.tone(240, .2, .16, 'triangle', 90)
  }
  // Three offers in front of the player after each wave. Walk into one, or shoot it.
  function deal() {
    const open = (Object.keys(boons) as Boon[]).filter(id => boon[id] < boons[id].most), chosen: Boon[] = []
    while (chosen.length < 3 && open.length) chosen.push(open.splice(Math.floor(Math.random() * open.length), 1)[0])
    chosen.forEach((id, i) => {
      const a = me.yaw + (1 - i) * .52
      let far = 7.5
      while (far > 3 && (solid(me.x - Math.sin(a) * far, .4, me.z - Math.cos(a) * far, 1, 1) || Math.abs(me.x - Math.sin(a) * far) > HALF - 2 || Math.abs(me.z - Math.cos(a) * far) > HALF - 2)) far -= .5
      const x = me.x - Math.sin(a) * far, z = me.z - Math.cos(a) * far, card = boonCard(id, boon[id])
      card.position.set(x, 1.8, z)
      scene.add(card)
      cards.push({ id, card, x, z, age: -i * .12 })
    })
    if (chosen.length) say('Choose a power', touch ? 'Walk into one' : 'Walk into one or shoot it')
  }
  function clearCards() { for (const c of cards) { scene.remove(c.card); c.card.material.map?.dispose(); c.card.material.dispose() } cards = [] }
  function take(c: (typeof cards)[number]) {
    const { name, note, tone } = boons[c.id]
    boon[c.id]++
    if (c.id === 'plate') me.shield = Math.min(75, me.shield + 40)
    me.hp = Math.min(whole(), me.hp + (c.id === 'glass' ? 0 : 10))
    ring(c.x, 1.4, c.z, Number(`0x${tone.slice(1)}`), 9)
    spray(c.x, 1.8, c.z, 30, 7, Number(`0x${tone.slice(1)}`), .12, .8, false)
    say(name, note)
    sound.effect('win')
    clearCards()
    rest = .9
  }
  function hurt(n: number, x = me.x, z = me.z) {
    // A short grace period, so a pack cannot take you from full health in a single second.
    if (engine.over || me.dash > 0 || me.grace > 0) return
    me.grace = .34
    if (me.shield > 0) { const soak = Math.min(me.shield, n); me.shield -= soak; n -= soak * .8 }
    me.hp -= n
    hud.hurt++
    if (Math.hypot(x - me.x, z - me.z) > .3) hud.from = { id: hud.hurt, angle: Math.round(Math.atan2((x - me.x) * Math.cos(me.yaw) - (z - me.z) * Math.sin(me.yaw), -(x - me.x) * Math.sin(me.yaw) - (z - me.z) * Math.cos(me.yaw)) * 57.3) }
    me.shake = Math.max(me.shake, .45)
    sound.effect('hurt')
    if (!touch) return void check()
    navigator.vibrate?.(30)
    check()
  }
  function check() { if (me.hp <= 0) { me.hp = 0; career.save(); engine.over = { won: false, reason: `Wave ${wave}, ${kills} down` }; sound.effect('lose') } }

  function begin() {
    foes.forEach(remove)
    drops.forEach(d => scene.remove(d.mesh))
    shells.forEach(s => scene.remove(s.mesh))
    clearCards()
    foes = []; orbs = []; drops = []; queue = []; shells = []; boon = none(); sector = sectors[0]; dealt = 0; lastKill = -9; streaks = 0; slowmo = blastWait = padWait = 0
    Object.assign(me, { x: 0, y: 0, z: 14, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, hp: 100, shield: 0, ground: true, jumps: 0, dash: 0, dashWait: 0, wait: 0, gun: 0, swap: 0, kick: 0, over: 0, shake: 0, fire: false })
    Object.assign(hud, newHud(), { cross: true, weapon: weapons[0].name })
    wave = 0; rest = 1.1; chain = kills = 0; engine.over = null
    career.start()
    suit(career.level)
    pad.release()
    pad.live = true
  }
  function release() { pad.release(); pad.live = !engine.over; me.fire = false }
  function swapTo(i: number) { const n = (i + 3) % 3; if (n === me.gun) return; me.gun = n; me.swap = 1; me.wait = Math.max(me.wait, .16); hud.weapon = weapons[n].name; sound.tone(520, .07, .1, 'square', 760) }
  function jump() {
    if (me.jumps >= 2 + boon.jump) return
    me.vy = me.jumps ? 10.2 : 10.8
    if (me.jumps) { ring(me.x, me.y + .1, me.z, 0x5df0ff, 4); sound.tone(420, .16, .12, 'triangle', 800) } else sound.effect('jump')
    me.jumps++
    me.ground = false
  }
  function dash() {
    if (me.dashWait > 0) return
    const [x, z] = wish(), size = Math.hypot(x, z)
    me.dx = size > .1 ? x / size : -Math.sin(me.yaw)
    me.dz = size > .1 ? z / size : -Math.cos(me.yaw)
    me.dash = .17
    me.dashWait = dashEvery()
    me.vy = Math.max(me.vy, 0)
    sound.effect('dash')
  }
  function press(id: string, down: boolean) {
    if (id === 'fire') me.fire = down
    if (!down) return
    if (id === 'jump') jump()
    if (id === 'dash') dash()
    if (id === 'blast') blast()
    if (id === 'swap') swapTo(me.gun + 1)
  }
  pad.onKey = code => { if (code === 'Space') jump(); if (code.startsWith('Shift')) dash(); if (code === 'KeyF' || code === 'KeyG') blast(); if (/^Digit[123]$/.test(code)) swapTo(Number(code[5]) - 1); if (code === 'KeyQ' || code === 'KeyE') swapTo(me.gun + (code === 'KeyE' ? 1 : -1)) }
  pad.onWheel = way => swapTo(me.gun + way)
  function wish(): [number, number] {
    let x = Number(pad.held('KeyD', 'ArrowRight')) - Number(pad.held('KeyA', 'ArrowLeft')), y = Number(pad.held('KeyS', 'ArrowDown')) - Number(pad.held('KeyW', 'ArrowUp'))
    if (pad.thumb) { x = pad.thumb.dx; y = pad.thumb.dy }
    const size = Math.max(1, Math.hypot(x, y)), c = Math.cos(me.yaw), s = Math.sin(me.yaw)
    return [(x * c + y * s) / size, (y * c - x * s) / size]
  }

  function shoot() {
    const w = weapons[me.gun], power = force(), through = w.pierce || (me.gun === 0 && boon.pierce > 0)
    me.wait = w.wait * (me.over > 0 ? .72 : 1) / (1 + boon.rapid * .18)
    me.kick = w.kick
    me.shake = Math.max(me.shake, w.kick * .06)
    camera.getWorldPosition(v1)
    hands.localToWorld(v3.set(0, .014, muzzle[me.gun]))
    let landed = false, precise = false
    for (let i = 0; i < w.rays; i++) {
      const d = v2.set((Math.random() - .5) * 2 * w.spread, (Math.random() - .5) * 2 * w.spread, -1).normalize().applyQuaternion(camera.quaternion), wall = blocked(v1, d, 90)
      const hits: [Foe, number][] = []
      for (const f of foes) {
        const ox = f.x - v1.x, oy = f.y - v1.y, oz = f.z - v1.z, along = ox * d.x + oy * d.y + oz * d.z
        if (along <= 0 || along > wall + f.r) continue
        const off = ox * ox + oy * oy + oz * oz - along * along, r = f.r * (touch ? 1.35 : 1.12)
        if (off < r * r) hits.push([f, along])
      }
      hits.sort((a, b) => a[1] - b[1])
      const struck = w.pierce ? hits : hits.slice(0, through ? 2 : 1), reach = !w.pierce && struck.length && (!through || struck.length > 1) ? struck.at(-1)![1] : wall
      forward.copy(d).multiplyScalar(reach).add(v1)
      streak(v3, forward, w.pierce ? .09 : .028, w.pierce ? .32 : .07, w.colour)
      if (!struck.length) {
        if (reach < 89) spray(forward.x, forward.y, forward.z, w.rays > 1 ? 2 : 4, 3.4, w.colour, .06, .3)
        // A card can be picked by shooting it.
        for (const c of cards) if (c.age > .25) { const ox = c.x - v1.x, oy = 1.8 - v1.y, oz = c.z - v1.z, along = ox * d.x + oy * d.y + oz * d.z; if (along > 0 && along < wall + 1 && ox * ox + oy * oy + oz * oz - along * along < .95) { take(c); break } }
      }
      for (const [f, along] of struck) {
        const face = f.root.rotation.y, sin = Math.sin(face), cos = Math.cos(face), x = v1.x + d.x * along, y = v1.y + d.y * along, z = v1.z + d.z * along
        landed = true
        f.vx += d.x * w.kick * 1.4
        f.vz += d.z * w.kick * 1.4
        if (f.kind === 'guard' && !w.pierce && d.x * sin + d.z * cos < -.2) { spray(x, y, z, 5, 5, 0x4dc8ff, .07, .3); if (f.shield) (f.shield.material as T.MeshBasicMaterial).opacity = .9; if (Math.random() < .5) sound.tone(2100, .05, .05, 'triangle', 1500); continue }
        const [wy, wz, wr] = weak[f.kind], ox = f.x + sin * wz - v1.x, oy = f.y + wy - v1.y, oz = f.z + cos * wz - v1.z, near = ox * d.x + oy * d.y + oz * d.z, r = wr * (touch ? 1.25 : 1), crit = wr > 0 && ox * ox + oy * oy + oz * oz - near * near < r * r && (f.kind === 'guard' || d.x * sin + d.z * cos < .15)
        if (crit) precise = true
        spray(x, y, z, w.pierce ? 12 : 3, 5, crit ? 0xffd23f : 0xffffff, crit ? .1 : .07, .35)
        damage(f, w.dmg * power * (w.rays > 1 ? clamp(1.25 - along / 26, .3, 1) : 1) * (crit ? 2 + boon.crit * .75 : 1), crit, crit ? 'weak spot' : '')
      }
    }
    if (precise) { mission('weak', 1); hud.crit = hud.hit + 1; sound.tone(2300, .06, .07, 'triangle', 1500) }
    if (landed) { hud.hit++; sound.tone(1500, .035, .06, 'square', 900) }
    foes = foes.filter(f => f.hp > 0)
    flash.material.color.setHex(w.colour).multiplyScalar(1.6)
    flash.material.opacity = 1
    flash.position.set(0, .014, muzzle[me.gun] - .03)
    flash.scale.setScalar(.28 + w.kick * .24)
    flare.color.setHex(w.colour)
    flare.intensity = 9 + w.kick * 14
    if (me.gun === 0) sound.effect('shoot')
    else if (me.gun === 1) { sound.hiss(.2, .42, 500, 0, undefined, 'lowpass'); sound.tone(160, .16, .3, 'square', 50) } else { sound.tone(1300, .34, .17, 'sawtooth', 130); sound.hiss(.25, .2, 2600) }
  }

  function player(dt: number) {
    const sense = touch ? .0021 : .0022
    me.yaw -= pad.look.x * sense
    me.pitch = clamp(me.pitch - pad.look.y * sense, -1.45, 1.45)
    me.tilt = lerp(me.tilt, clamp(-pad.look.x * .0009, -.05, .05), ease(dt, 12))
    pad.look = { x: 0, y: 0 }
    const [wx, wz] = wish(), top = 10.6
    if (me.dash > 0) { me.dash -= dt; me.vx = me.dx * 34; me.vz = me.dz * 34; if (me.dash <= 0) { me.vx = me.dx * top * 1.25; me.vz = me.dz * top * 1.25 } }
    else {
      const grip = ease(dt, me.ground ? 13 : 3.6)
      me.vx = lerp(me.vx, wx * top, grip)
      me.vz = lerp(me.vz, wz * top, grip)
      me.vy -= 27 * dt
    }
    me.dashWait = Math.max(0, me.dashWait - dt)
    blastWait = Math.max(0, blastWait - dt)
    padWait -= dt
    if (me.ground && me.y < .1 && padWait <= 0 && pads.some(([x, z]) => Math.hypot(me.x - x, me.z - z) < 1.35)) {
      me.vy = 17.5; me.ground = false; me.jumps = 1; padWait = .5
      ring(me.x, .2, me.z, 0x3dffa8, 10); spray(me.x, .3, me.z, 18, 8, 0x3dffa8, .1, .6, false)
      sound.tone(260, .4, .2, 'triangle', 1100)
      mission('pads', 1)
    }
    if (boon.comet && me.dash > 0) for (const f of foes) if (f.hp > 0 && f.burn <= 0 && Math.hypot(f.x - me.x, f.y - me.y - 1, f.z - me.z) < f.r + 1.7) { f.burn = .35; damage(f, 60 * boon.comet * force(), false, 'comet') }
    for (const axis of ['x', 'z'] as const) {
      const from = me[axis]
      me[axis] = clamp(from + me[axis === 'x' ? 'vx' : 'vz'] * dt, -HALF + .7, HALF - .7)
      const b = solid(me.x, me.y, me.z, RADIUS, 1.7)
      if (b) { if (b.h - me.y <= .5 && me.ground) me.y = b.h; else { me[axis] = from; me[axis === 'x' ? 'vx' : 'vz'] = 0 } }
    }
    me.y += me.vy * dt
    const low = ground(me.x, me.z, RADIUS * .8, me.y - me.vy * dt)
    if (me.y <= low && me.vy <= 0) { if (!me.ground && me.vy < -9) { me.shake = Math.max(me.shake, .16); sound.effect('land') } me.y = low; me.vy = 0; me.ground = true; me.jumps = 0 }
    else if (me.y > low + .06) { if (me.ground) me.jumps = Math.max(1, me.jumps); me.ground = false }
    const pace = Math.hypot(me.vx, me.vz)
    me.bob += me.ground ? pace * dt * .95 : 0

    let firing = pad.mouse || me.fire
    if (touch) {
      // Pull the view gently onto whatever is closest to the crosshair, and fire when it lines up.
      camera.getWorldDirection(forward)
      let best: Foe | null = null, close = .24
      for (const f of foes) { v1.set(f.x - me.x, f.y - me.y - EYE, f.z - me.z); const far = v1.length(), off = v1.normalize().angleTo(forward); if (off < close + f.r / far * .5 && far < 45 && blocked(v2.set(me.x, me.y + EYE, me.z), v1, far) > far - f.r - .2) { best = f; close = off } }
      if (best) {
        const dx = best.x - me.x, dz = best.z - me.z, far = Math.hypot(dx, dz)
        me.yaw += turn(Math.atan2(-dx, -dz) - me.yaw) * ease(dt, me.fire ? 6.5 : 3.6)
        me.pitch = lerp(me.pitch, Math.atan2(best.y - me.y - EYE, far), ease(dt, 5))
        if (close < best.r / Math.hypot(far, 1) * 1.1 + .012) firing = true
      }
    }
    me.wait -= dt
    me.grace -= dt
    me.over = Math.max(0, me.over - dt)
    if (firing && me.wait <= 0) shoot()
    if (chainTime > 0 && (chainTime -= dt) <= 0) { chain = 0; hud.combo = 0 }
  }

  function brain(f: Foe, dt: number, dummy: boolean) {
    const s = stats[f.kind], dx = me.x - f.x, dy = me.y + 1.2 - f.y, dz = me.z - f.z, far = Math.hypot(dx, dz) || 1, nx = dx / far, nz = dz / far, haste = 1 + Math.min(.5, wave * .025)
    f.age += dt
    f.flash = Math.max(0, f.flash - dt * 9)
    f.bite -= dt
    f.burn -= dt
    let wx = 0, wz = 0
    if (f.kind === 'burster') {
      // Drifts in, swells, and takes everyone around it along.
      wx = nx
      wz = nz
      f.vy = lerp(f.vy, (me.y + 1.25 + Math.sin(f.age * 2.4 + f.seed) * .35 - f.y) * 2.2, ease(dt, 3))
      if (f.charge > 0 || (!dummy && !engine.over && far < 3.4 && f.age > .8)) {
        if (!f.charge) sound.tone(420, .5, .09, 'square', 1700)
        f.charge += dt
        wx = wz = 0
        if (f.charge > .52) return damage(f, 1e5, false)
      }
    } else if (f.kind === 'guard') {
      const want = clamp((far - 8) * .3, -.6, 1)
      wx = nx * want - nz * f.side * .3
      wz = nz * want + nx * f.side * .3
      f.vy = lerp(f.vy, (ground(f.x, f.z, .5, f.y) + 1.35 - f.y) * 3, ease(dt, 4))
      if (f.shield) { const p = f.shield.material as T.MeshBasicMaterial; p.opacity = lerp(p.opacity, .3 + Math.sin(f.age * 5) * .05, ease(dt, 6)) }
    } else if (f.kind === 'skimmer') {
      const want = clamp((far - 11) * .3, -1, 1), wave2 = Math.sin(f.age * .7 + f.seed)
      wx = nx * want - nz * f.side * (.75 + wave2 * .3)
      wz = nz * want + nx * f.side * (.75 + wave2 * .3)
      f.vy = lerp(f.vy, (me.y + 2.7 + Math.sin(f.age * 1.7 + f.seed) * 1.2 - f.y) * 2, ease(dt, 3))
      if (Math.random() < dt * .25) f.side *= -1
    } else if (f.kind === 'lancer') {
      const want = clamp((far - 19) * .25, -1, 1)
      wx = nx * want - nz * f.side * .5
      wz = nz * want + nx * f.side * .5
      f.vy = lerp(f.vy, (me.y + 2.4 + Math.sin(f.age + f.seed) * .5 - f.y) * 1.6, ease(dt, 3))
      if (f.charge > 0) wx = wz = 0
    } else {
      wx = nx
      wz = nz
      const low = ground(f.x, f.z, f.r * .5, f.y - f.r * .6)
      f.vy -= 24 * dt
      if (f.y - f.r * .8 <= low && f.vy < 0) {
        f.y = low + f.r * .8
        f.vy = 0
        if (f.kind === 'crawler' && far < 6.5 && far > 2 && f.bite < -.6 && !dummy) { f.vy = 6.4; f.vx = nx * 15; f.vz = nz * 15; f.bite = .7; sound.tone(300, .12, .05, 'sawtooth', 700) }
      }
    }
    const air = f.kind === 'crawler' && f.y - f.r > .4 && f.bite > 0, grip = ease(dt, air ? .6 : f.kind === 'crawler' ? 7 : 3.4), speed = s.speed * haste
    f.vx = lerp(f.vx, wx * speed, grip)
    f.vz = lerp(f.vz, wz * speed, grip)
    const room = f.r + 1.5
    if (far < room && !dummy) { f.vx -= nx * (room - far) * 80 * dt; f.vz -= nz * (room - far) * 80 * dt }
    for (const o of foes) if (o !== f) { const ox = f.x - o.x, oz = f.z - o.z, gap = Math.hypot(ox, oz) || .1, room = (f.r + o.r) * .95; if (gap < room && Math.abs(f.y - o.y) < room) { f.vx += ox / gap * (room - gap) * 14 * dt * 8; f.vz += oz / gap * (room - gap) * 14 * dt * 8 } }
    for (const axis of ['x', 'z'] as const) {
      const from = f[axis], v = axis === 'x' ? 'vx' : 'vz'
      f[axis] = clamp(from + f[v] * dt, -HALF + f.r, HALF - f.r)
      const b = solid(f.x, f.y - f.r * .7, f.z, f.r * .6, f.r * 1.4)
      if (!b) continue
      f[axis] = from
      const slip = axis === 'x' ? 'vz' : 'vx'
      f[slip] += f.side * speed * dt * 9
      if (f.kind === 'crawler' && f.vy === 0) f.vy = b.h > 2.4 ? 0 : 5 + b.h * 2.6
      if (f.kind === 'skimmer' || f.kind === 'lancer') f.vy = 4
      else if (Math.random() < dt * 2) f.side *= -1
    }
    f.y = Math.max(f.r * .5, f.y + f.vy * dt)

    const reach = Math.hypot(far, dy)
    if (!dummy && !engine.over && f.age > .7) {
      f.gun -= dt * haste
      if ((f.kind === 'crawler' || f.kind === 'bruiser' || f.kind === 'warden') && reach < f.r + 1.45 && (f.kind !== 'crawler' || f.age % .9 < dt * 2 || f.bite > .3)) { if (f.bite < 5) { f.bite = f.kind === 'crawler' ? -.2 : .2; if (f.age - f.charge > .8) { f.charge = f.age; hurt(f.kind === 'crawler' ? 9 : 22); me.vx += nx * 9; me.vz += nz * 9 } } }
      if (f.kind === 'lancer') lance(f, dt, reach)
      else if (f.kind !== 'crawler' && f.kind !== 'burster' && f.gun <= 0 && reach < 42) {
        v1.set(f.x, f.y, f.z)
        v2.set(dx, dy - .2, dz).normalize()
        const clear = blocked(v1, v2, reach) > reach - 1.2, boss = f.kind === 'warden'
        f.gun = boss ? 1.5 : f.kind === 'bruiser' ? 2.3 : 1.7 + Math.random() * .7
        if (clear || boss) {
          const count = boss ? 16 : f.kind === 'bruiser' ? 5 : 1, base = Math.atan2(v2.z, v2.x), v = boss ? 9.5 : 13.5
          for (let i = 0; i < count; i++) {
            const a = boss ? base + i / count * 6.283 + f.age : base + (i - (count - 1) / 2) * .15
            if (orbs.length < ORBS) orbs.push({ x: f.x, y: f.y, z: f.z, vx: Math.cos(a) * v, vy: boss ? (dy / reach) * v * .5 : v2.y * v, vz: Math.sin(a) * v, life: 4.5, dmg: boss ? 12 : f.kind === 'bruiser' ? 11 : 8, size: f.kind === 'skimmer' ? .19 : .27 })
          }
          sound.effect('foe')
          f.flash = .5
          if (boss && foes.length < 9 && Math.random() < .35) spawn('crawler', f.x + 2, f.z + 2)
        }
      }
    }
    f.root.position.set(f.x, f.y, f.z)
    f.root.rotation.y = lerp(f.root.rotation.y, f.root.rotation.y + turn(Math.atan2(dx, dz) - f.root.rotation.y), ease(dt, f.kind === 'guard' ? 1.7 : 7))
    f.root.rotation.x = f.kind === 'skimmer' ? .18 : 0
    f.root.rotation.z = f.kind === 'skimmer' ? -f.side * .24 : 0
    f.root.scale.setScalar(Math.min(1, f.age * 3) * (1 + f.flash * .1) * (f.kind === 'burster' ? 1 + f.charge * 1.5 + Math.sin(f.age * (6 + f.charge * 60)) * .05 : 1))
    f.body.emissive.setHex(s.colour).multiplyScalar(.16).addScalar(f.flash * .9)
    f.parts.forEach((p, i) => {
      if (f.kind === 'crawler') p.rotation.x = Math.sin(f.age * 19 + i * 2.1) * .7
      else if (f.kind === 'skimmer') p.position.y = .06 + Math.sin(f.age * 8 + i) * .05
      else if (f.kind === 'lancer' || i > 1) p.rotation.z += dt * (f.charge > 0 && f.kind === 'lancer' ? 16 : 2 + i)
    })
  }
  function lance(f: Foe, dt: number, reach: number) {
    if (f.charge <= 0) {
      if (f.gun > 0 || reach > 48) return
      f.charge = 1.05
      f.beam ??= new T.Mesh(shapes.slab, new T.MeshBasicMaterial({ color: 0xffc93d, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))
      scene.add(f.beam)
      sound.tone(300, 1, .07, 'sawtooth', 1500)
    }
    f.charge -= dt
    v1.set(f.x, f.y + .3, f.z)
    if (f.charge > .26) f.aim.set(me.x, me.y + 1.15, me.z).sub(v1).normalize()
    const far = blocked(v1, f.aim, 70), beam = f.beam!, t = 1 - f.charge / 1.05
    v2.copy(f.aim).multiplyScalar(far / 2).add(v1)
    beam.visible = f.charge > 0
    beam.position.copy(v2)
    beam.quaternion.setFromUnitVectors(up.set(0, 0, 1), f.aim)
    up.set(0, 1, 0)
    beam.scale.set(.02 + t * .035, .02 + t * .035, far)
    ;(beam.material as T.MeshBasicMaterial).opacity = f.charge < .26 ? .95 : .2 + t * .3
    if (f.charge > 0) return
    f.charge = 0
    f.gun = 2.4 + Math.random()
    v2.copy(f.aim).multiplyScalar(far).add(v1)
    streak(v1, v2, .16, .34, 0xffc93d, 3)
    sound.tone(1700, .3, .16, 'sawtooth', 160)
    const ox = me.x - v1.x, oy = me.y + 1 - v1.y, oz = me.z - v1.z, along = ox * f.aim.x + oy * f.aim.y + oz * f.aim.z
    if (along > 0 && along < far + .6 && ox * ox + oy * oy + oz * oz - along * along < .85) hurt(26)
  }

  function world(dt: number, live: boolean) {
    for (const f of [...foes]) if (f.hp > 0) brain(f, dt, !live)
    foes = foes.filter(f => f.hp > 0)
    shells = shells.filter(s => {
      s.life -= dt
      s.vy -= 20 * dt
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt
      s.mesh.position.set(s.x, s.y, s.z)
      s.mesh.rotation.x += dt * 9
      spray(s.x, s.y, s.z, 1, .6, 0x5dffb0, .09, .35, false)
      if (s.life > 0 && s.y > .15 && Math.abs(s.x) < HALF && Math.abs(s.z) < HALF && !solid(s.x, s.y, s.z, .1, .1) && !foes.some(f => Math.hypot(f.x - s.x, f.y - s.y, f.z - s.z) < f.r + .3)) return true
      scene.remove(s.mesh)
      ;(s.mesh.material as T.Material).dispose()
      explode(s.x, Math.max(.4, s.y), s.z, 5.2 + boon.blast * 1.3, 125 * force(), false, 'boom')
      return false
    })
    for (const c of cards) {
      c.age += dt
      const grow = clamp(c.age * 3.4, 0, 1), near = Math.hypot(me.x - c.x, me.z - c.z), size = grow * (near < 2.6 ? 1.1 : 1)
      c.card.position.y = 1.8 + Math.sin(c.age * 2.2 + c.x) * .1
      c.card.scale.set(2.5 * size, 1.56 * size, 1)
      if (live && c.age > .4 && near < 1.5 && me.y < 2.2) { take(c); break }
    }
    let n = 0
    orbs = orbs.filter(o => {
      o.life -= dt
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt
      if (o.life <= 0 || o.y < .05 || Math.abs(o.x) > HALF || Math.abs(o.z) > HALF || solid(o.x, o.y, o.z, .05, .1)) { spray(o.x, o.y, o.z, 4, 3, 0xff5a8a, .07, .3); return false }
      if (live && Math.hypot(o.x - me.x, o.z - me.z) < RADIUS + o.size + .06 && o.y > me.y - .1 && o.y < me.y + 1.9) { hurt(o.dmg); spray(o.x, o.y, o.z, 6, 4, 0xff5a8a, .08, .3); return false }
      if (n < ORBS) orbMesh.setMatrixAt(n++, m4.compose(v1.set(o.x, o.y, o.z), q.setFromAxisAngle(up, o.life * 7), v2.setScalar(o.size * (1 + Math.sin(o.life * 24) * .14))))
      return true
    })
    orbMesh.count = n
    orbMesh.instanceMatrix.needsUpdate = true
    drops = drops.filter(d => {
      d.age += dt
      const p = d.mesh.position, far = Math.hypot(me.x - p.x, me.y + .9 - p.y, me.z - p.z)
      d.mesh.rotation.y += dt * 3
      if (far < 5.5 && live) p.lerp(v1.set(me.x, me.y + .9, me.z), ease(dt, 7.5 - far))
      else p.y = lerp(p.y, .95 + Math.sin(d.age * 3) * .14, ease(dt, 4))
      if (far < 1.15 && live) {
        if (d.kind === 'health') me.hp = Math.min(whole(), me.hp + 32)
        if (d.kind === 'shield') me.shield = Math.min(75, me.shield + 40)
        if (d.kind === 'over') { me.over = 9; say('Overdrive', 'Double damage') }
        sound.effect('heal')
      } else if (d.age < 16) { d.mesh.visible = d.age < 12 || d.age % .3 < .18; return true }
      scene.remove(d.mesh)
      ;(d.mesh.material as T.Material).dispose()
      return false
    })
  }
  function effects(dt: number) {
    let n = 0
    for (const p of bit) {
      if (p.life <= 0) continue
      p.life -= dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      if (p.heavy) p.vy -= 19 * dt
      if (p.y < .03) { p.y = .03; p.vy *= -.4; p.vx *= .7; p.vz *= .7 }
      const t = Math.max(0, p.life / p.max)
      bits.setMatrixAt(n, m4.compose(v1.set(p.x, p.y, p.z), q.setFromAxisAngle(v3.set(.6, .7, .3).normalize(), p.life * 11 + p.size * 70), v2.setScalar(p.size * Math.min(1, t * 1.5))))
      bits.setColorAt(n++, tint.setRGB(p.r, p.g, p.b))
    }
    bits.count = n
    bits.instanceMatrix.needsUpdate = true
    if (bits.instanceColor) bits.instanceColor.needsUpdate = true
    n = 0
    for (const l of line) {
      if (l.life <= 0) continue
      l.life -= dt
      const t = Math.max(0, l.life / l.max), d = v1.copy(l.b).sub(l.a), far = d.length()
      q.setFromUnitVectors(v3.set(0, 0, 1), d.normalize())
      lines.setMatrixAt(n, m4.compose(v2.copy(l.a).lerp(l.b, .5), q, v3.set(l.size * (.4 + t), l.size * (.4 + t), far)))
      lines.setColorAt(n++, tint.copy(l.colour).multiplyScalar(t))
    }
    lines.count = n
    lines.instanceMatrix.needsUpdate = true
    if (lines.instanceColor) lines.instanceColor.needsUpdate = true
    for (let i = rings.length; i--;) {
      const r = rings[i]
      r.life -= dt
      r.mesh.scale.setScalar(.2 + (1 - r.life / .5) * r.grow * .5)
      ;(r.mesh.material as T.MeshBasicMaterial).opacity = Math.max(0, r.life * 2)
      if (r.life <= 0) { scene.remove(r.mesh); (r.mesh.material as T.Material).dispose(); rings.splice(i, 1) }
    }
    flare.intensity *= Math.exp(-dt * 22)
    flash.material.opacity *= Math.exp(-dt * 30)
  }

  let composer: EffectComposer | null = null, quality = 1, slow = 0
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), ratio = Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75, Math.sqrt(2_600_000 / (w * h))) * quality
    renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    composer?.setPixelRatio(ratio)
    composer?.setSize(w, h)
    camera.aspect = w / h
    me.fov = w < h ? 92 : 80
  }
  if (!touch) {
    composer = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 }))
    composer.addPass(new RenderPass(scene, camera))
    composer.addPass(new UnrealBloomPass(new T.Vector2(256, 256), .24, .42, 1))
    composer.addPass(new OutputPass())
  }

  function frame(dt: number, phase: 'demo' | 'live' | 'still') {
    const real = dt
    if (phase === 'still') dt = 0
    if (stop > 0) { stop -= real; dt *= .12 } else if (slowmo > 0) { slowmo -= real; dt *= .28 }
    // The sky, fog and floor drift towards the part of the rift this wave is in.
    const drift = ease(real, 1.1)
    for (const key of ['low', 'mid', 'high', 'sunTop', 'sunLow', 'fog', 'light', 'floor'] as const) mood[key].lerp(tint.setHex(sector[key]), drift)
    ;(scene.fog as T.FogExp2).color.copy(mood.fog)
    dawn.color.copy(mood.light)
    ;(floor.material as T.MeshStandardMaterial).emissive.copy(mood.floor)
    padPaint.uniforms.t.value = time
    time += dt
    wallPaint.uniforms.t.value = time
    if (phase === 'demo') {
      if (foes.length < 7) { const a = Math.random() * 6.283; spawn(pick(['skimmer', 'crawler', 'lancer', 'bruiser'] as const), Math.cos(a) * 9, Math.sin(a) * 9) }
      me.x = Math.sin(time * .16) * 3; me.z = Math.cos(time * .16) * 3
      world(dt, false)
      camera.position.set(Math.sin(time * .13) * 17, 4.6 + Math.sin(time * .3), Math.cos(time * .13) * 17)
      camera.lookAt(0, 2.4, 0)
      hands.visible = false
    } else {
      pad.live = phase === 'live' && !engine.over
      engine.thumb = pad.thumb
      if (dt > 0) {
        if (!engine.over) player(dt)
        world(dt, !engine.over)
        if (!engine.over) {
          if (queue.length) { if ((next -= dt) <= 0) { next = Math.max(.28, 1.15 - wave * .13) + Math.random() * .3; const kind = queue.pop()!; for (let i = 0; i < 24; i++) { const a = Math.random() * 6.283, r = 14 + Math.random() * 10, x = clamp(Math.cos(a) * r, -24, 24), z = clamp(Math.sin(a) * r, -24, 24); if (Math.hypot(x - me.x, z - me.z) > 10 && !solid(x, .2, z, 1.6, 3)) { spawn(kind, x, z); break } } } }
          else if (!foes.length && (rest -= dt) <= 0) {
            // A finished wave earns points and a new power. The next one waits until it is chosen.
            if (wave && dealt < wave) { dealt = wave; hud.score += wave * 100; feed(`+${wave * 100} wave clear`, '#7dffb0'); deal(); rest = cards.length ? 16 : 1 } else { clearCards(); rest = 1.5; nextWave() }
          }
        }
      }
      hands.visible = true
      const pace = Math.min(1, Math.hypot(me.vx, me.vz) / 10), s = calm ? 0 : me.shake
      me.shake = Math.max(0, me.shake - real * 2.6)
      me.kick *= Math.exp(-dt * 13)
      me.swap = Math.max(0, me.swap - dt * 5)
      camera.position.set(me.x + (Math.random() - .5) * s * .16, me.y + EYE + Math.sin(me.bob * 2) * .035 * pace + (Math.random() - .5) * s * .16 - (engine.over ? 1 : 0), me.z)
      camera.rotation.set(me.pitch + me.kick * .013 + (Math.random() - .5) * s * .02, me.yaw, me.tilt + (engine.over ? .5 : 0), 'YXZ')
      camera.fov = lerp(camera.fov, me.fov + (me.dash > 0 ? 17 : pace * 4) + me.kick * .8, ease(real, 14))
      guns.forEach((g, i) => { g.visible = i === me.gun })
      const narrow = Math.min(1, camera.aspect * .95)
      // Held close to the lens, so the gun never pokes into a wall.
      hands.scale.setScalar((camera.aspect < 1 ? .5 : .82) * .36)
      hands.position.set(.27 * narrow + Math.sin(me.bob) * .011 * pace + me.tilt * .5, -.235 - me.swap * .3 + Math.abs(Math.cos(me.bob)) * .01 * pace - clamp(me.vy, -8, 8) * .003, -.6 + me.kick * .05).multiplyScalar(.36)
      hands.rotation.set(me.kick * .07 - me.swap * .7, me.tilt * 2.4, 0)
      flare.position.copy(camera.position).add(camera.getWorldDirection(v1))
      hud.chips = [{ icon: 'heart', text: String(Math.ceil(me.hp)), low: me.hp <= 30 }, { icon: 'flag', text: `Wave ${Math.max(1, wave)}` }]
      hud.goals = career.shown
      if (me.shield >= 1) hud.chips.push({ icon: 'shield', text: String(Math.ceil(me.shield)) })
      if (me.over > 0) hud.chips.push({ icon: 'bolt', text: `${Math.ceil(me.over)}s` })
      const boss = foes.find(f => f.kind === 'warden')
      const boom = { label: 'Grenade', value: Math.round((1 - blastWait / blastEvery()) * 20) / 20, tone: '#5dffb0' }
      hud.bars = boss ? [{ label: 'Warden', value: Math.max(0, Math.round(boss.hp / boss.full * 50) / 50), tone: '#a974ff' }, boom] : [{ label: 'Dash', value: Math.round((1 - me.dashWait / dashEvery()) * 20) / 20, tone: '#5df0ff' }, boom]
    }
    effects(dt)
    digits.frame(dt, camera.position)
    camera.updateProjectionMatrix()
    wallPaint.uniforms.near.value.set(me.x, me.y + 1.5, me.z)
    dome.position.copy(camera.position)
    if (composer) composer.render()
    else renderer.render(scene, camera)
    if (real > .03 && quality > .5 && ++slow > 45) { slow = 0; if (composer && quality < .7) { composer.dispose(); composer = null } quality *= .84; resize() } else if (real < .02) slow = Math.max(0, slow - 1)
  }
  function dispose() {
    pad.dispose()
    scene.traverse(node => { const mesh = node as T.Mesh; mesh.geometry?.dispose(); for (const paint of [mesh.material].flat()) if (paint) { (paint as T.MeshStandardMaterial).map?.dispose(); paint.dispose() } })
    composer?.dispose()
    digits.dispose()
    glow.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  resize()
  return engine
}
