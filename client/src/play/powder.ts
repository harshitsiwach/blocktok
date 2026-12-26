import * as T from 'three'
import { clamp, ease, lerp, newHud, Pad, turn, type Build, type Engine } from './engine.ts'

const CHUNK = 44, SIDE = 17, ROW = 3, ROWS = 92, COLS = 43, TAU = Math.PI * 2
type Kind = 'tree' | 'rock' | 'coin' | 'ramp' | 'rail' | 'snowman' | 'gate' | 'star'
interface Item { kind: Kind; x: number; s: number; y: number; r: number; turn: number; size: number; gone: boolean; close: boolean; hit?: boolean }
interface Chunk { at: number; items: Item[] }

const centre = (s: number) => Math.sin(s * .0061) * 23 + Math.sin(s * .0023 + 1) * 28
function height(x: number, s: number) {
  const off = Math.abs(x - centre(s)), edge = Math.max(0, off - SIDE)
  return -s * .37 + Math.sin(s * .023) * 3.1 + Math.sin(s * .057 + 1.2) * .95 + Math.sin(x * .085 + s * .014) * .85 + Math.sin(x * .2 - s * .031) * .3 + Math.min(18, edge * edge * .055) * (1 + Math.sin(s * .05 + x * .1) * .18)
}
const hours: [name: string, top: number, low: number, sun: number, snow: number, light: number][] = [
  ['Morning', 0x3d8fe0, 0xffd9b8, 0xfff0cf, 0xffffff, 2.5], ['Midday', 0x2f8df0, 0xcfeeff, 0xffffff, 0xffffff, 2.8], ['Golden hour', 0x5a4fb8, 0xffa56b, 0xffc070, 0xffe9dc, 2.5], ['Dusk', 0x261a5e, 0xe0559a, 0xff7fae, 0xd9c4f5, 1.8], ['Night run', 0x050a26, 0x1f4a86, 0x9cc8ff, 0xa9c6f5, 1.25],
]

export const powder: Build = ({ root, canvas, sound, touch, calm }): Engine => {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(70, 1, .1, 520), hud = newHud(), pad = new Pad(root, { split: .55 })
  scene.fog = new T.Fog(0xcfeeff, 60, 250)
  const sky = new T.HemisphereLight(0xdff1ff, 0x8aa6d8, 1.5), sun = new T.DirectionalLight(0xffffff, 2.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 34, bottom: -20, near: 1, far: 110 })
  sun.shadow.normalBias = .06
  scene.add(sky, sun, sun.target)
  const v1 = new T.Vector3(), v2 = new T.Vector3(), q = new T.Quaternion(), m4 = new T.Matrix4(), c1 = new T.Color(), c2 = new T.Color(), e1 = new T.Euler()

  const dome = new T.Mesh(new T.SphereGeometry(400, 30, 18), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new T.Color() }, low: { value: new T.Color() }, sun: { value: new T.Color() }, night: { value: 0 }, t: { value: 0 } },
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform vec3 top, low, sun; uniform float night, t; varying vec3 p; float h(vec2 v){ return fract(sin(dot(v,vec2(12.9898,78.233)))*43758.5453); }
      float n(vec2 v){ vec2 i=floor(v),f=fract(v); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      void main(){ vec3 d = normalize(p); vec3 c = mix(low, top, smoothstep(-.24,.5,d.y)); vec3 s = normalize(vec3(-.42,.16,-1.)); float a = distance(d,s); c += sun * (.55*smoothstep(.6,.0,a)) + sun * smoothstep(.058,.052,a);
      vec2 g = floor(vec2(atan(d.z,d.x)*140., d.y*150.)); c += step(.995,h(g)) * night * smoothstep(.02,.3,d.y);
      float band = n(vec2(atan(d.x,-d.z)*3.+t*.05, 1.)) ; float aur = smoothstep(.16,.0,abs(d.y-.27-band*.2)) * n(vec2(atan(d.x,-d.z)*24., d.y*3.+t*.2)); c += aur * night * vec3(.12,.85,.5);
      float cl = smoothstep(.52,.8,n(d.xz/(d.y+.32)*2.4+t*.01)*.65+n(d.xz/(d.y+.32)*6.)*.35) * smoothstep(-.02,.18,d.y); c = mix(c, mix(low,vec3(1.),.5), cl*.6*(1.-night)); gl_FragColor = vec4(c,1.); }`,
  }))
  scene.add(dome)
  const peaks = new T.Group(), peakPaint = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false })
  for (let i = 0; i < 22; i++) {
    const g = new T.ConeGeometry(34 + (i * 29 % 34), 60 + (i * 47 % 62), 5, 5), p = g.attributes.position, tints = new Float32Array(p.count * 3), high = 60 + (i * 47 % 62)
    for (let k = 0; k < p.count; k++) { const y = p.getY(k) / high + .5; if (y > .02 && y < .98) p.setXYZ(k, p.getX(k) * (1 + Math.sin(k * 7 + i) * .22), p.getY(k) + Math.sin(k * 3 + i) * 4, p.getZ(k) * (1 + Math.cos(k * 5 + i) * .22)); c1.set(y > .55 ? 0xffffff : 0x7f97c9).lerp(c2.set(0xb9cdf0), .3).toArray(tints, k * 3) }
    g.setAttribute('color', new T.BufferAttribute(tints, 3))
    const m = new T.Mesh(g, peakPaint), a = -2.5 + i / 21 * 5
    m.position.set(Math.sin(a) * 315, -66, -Math.cos(a) * 315)
    peaks.add(m)
  }
  scene.add(peaks)

  // Snow: rows are pinned to the slope, so nothing swims as the mesh follows the rider.
  const detail = (() => {
    const c = document.createElement('canvas'), x = c.getContext('2d')!
    c.width = c.height = 256
    x.fillStyle = '#f4f8ff'
    x.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 256; i += 8) { x.fillStyle = i % 16 ? '#e6eefc' : '#fbfdff'; x.fillRect(i, 0, 4, 256) }
    for (let i = 0; i < 900; i++) { x.fillStyle = Math.random() < .5 ? '#ffffff' : '#d9e6fb'; x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 3, 1 + Math.random() * 3) }
    const t = new T.CanvasTexture(c)
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.anisotropy = 8
    t.colorSpace = T.SRGBColorSpace
    return t
  })()
  const snow = new T.BufferGeometry(), place = new Float32Array(ROWS * COLS * 3), facing = new Float32Array(ROWS * COLS * 3), uv = new Float32Array(ROWS * COLS * 2), shade = new Float32Array(ROWS * COLS * 3), faces: number[] = []
  for (let r = 0; r < ROWS - 1; r++) for (let c = 0; c < COLS - 1; c++) { const a = r * COLS + c; faces.push(a, a + 1, a + COLS, a + 1, a + COLS + 1, a + COLS) }
  snow.setAttribute('position', new T.BufferAttribute(place, 3))
  snow.setAttribute('normal', new T.BufferAttribute(facing, 3))
  snow.setAttribute('uv', new T.BufferAttribute(uv, 2))
  snow.setAttribute('color', new T.BufferAttribute(shade, 3))
  snow.setIndex(faces)
  const snowPaint = new T.MeshStandardMaterial({ map: detail, vertexColors: true, roughness: .82, metalness: 0 }), slope = new T.Mesh(snow, snowPaint)
  slope.frustumCulled = false
  slope.receiveShadow = true
  scene.add(slope)
  let firstRow = -1e9
  function sculpt(row: number) {
    if (row === firstRow) return
    firstRow = row
    for (let r = 0; r < ROWS; r++) {
      const s = (row + r) * ROW, mid = centre(s)
      for (let c = 0; c < COLS; c++) {
        const k = c - (COLS - 1) / 2, x = mid + k * 1.6 + Math.sign(k) * Math.max(0, Math.abs(k) - 11) ** 2 * .32, i = (r * COLS + c) * 3, y = height(x, s), dx = (height(x + 1, s) - height(x - 1, s)) / 2, ds = (height(x, s + 1) - height(x, s - 1)) / 2, size = Math.hypot(dx, 1, ds)
        place[i] = x; place[i + 1] = y; place[i + 2] = -s
        facing[i] = -dx / size; facing[i + 1] = 1 / size; facing[i + 2] = ds / size
        uv[i / 3 * 2] = x * .11; uv[i / 3 * 2 + 1] = s * .11
        const groomed = Math.abs(x - mid) < SIDE - 1 ? 1 : .93, dip = clamp(1 + (ds + .37) * .32 - Math.abs(dx) * .1, .74, 1.05) * groomed
        shade[i] = dip * .97; shade[i + 1] = dip * .985; shade[i + 2] = Math.min(1, dip * 1.03)
      }
    }
    for (const name of ['position', 'normal', 'uv', 'color']) snow.attributes[name].needsUpdate = true
  }

  // Scenery is drawn as a handful of instanced meshes refilled when a new stretch appears.
  const merge = (parts: [T.BufferGeometry, number][]) => {
    const pos: number[] = [], nor: number[] = [], col: number[] = []
    for (const [g, colour] of parts) { const flat = g.index ? g.toNonIndexed() : g; flat.computeVertexNormals(); pos.push(...flat.attributes.position.array); nor.push(...flat.attributes.normal.array); c1.setHex(colour); for (let i = 0; i < flat.attributes.position.count; i++) col.push(c1.r, c1.g, c1.b) }
    const out = new T.BufferGeometry()
    out.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
    out.setAttribute('color', new T.Float32BufferAttribute(col, 3))
    return out
  }
  const wedge = () => { const g = new T.BufferGeometry(), w = 2.7, l = 3.6, h = 1.9, p = [[-w, 0, l], [w, 0, l], [w, h, -l], [-w, h, -l], [-w, -1.6, -l], [w, -1.6, -l], [-w, -1.6, l], [w, -1.6, l]], f = [[0, 1, 2], [0, 2, 3], [3, 2, 5], [3, 5, 4], [0, 3, 4], [0, 4, 6], [1, 5, 2], [1, 7, 5]]; g.setAttribute('position', new T.Float32BufferAttribute(f.flatMap(t => t.flatMap(i => p[i])), 3)); return g }
  const chevrons = [[-1.4, 1.5], [0, .2], [1.4, -1.1]].map(([, z], i): [T.BufferGeometry, number] => [new T.BoxGeometry(3.4, .05, .42).rotateX(.262).translate(0, .98 - z * .264 + .05, z), i % 2 ? 0xffffff : 0xffca29])
  const forms: Record<Kind, T.BufferGeometry> = {
    tree: merge([[new T.CylinderGeometry(.17, .27, 1.3, 6).translate(0, .4, 0), 0x6b4633], [new T.ConeGeometry(1.75, 2.5, 7).translate(0, 2, 0), 0x2c6b58], [new T.ConeGeometry(1.35, 2.2, 7).translate(0, 3.3, 0), 0x338066], [new T.ConeGeometry(.92, 1.9, 7).translate(0, 4.6, 0), 0x3f9474], [new T.ConeGeometry(.62, 1, 7).translate(0, 5.24, 0), 0xf3f9ff], [new T.ConeGeometry(1.42, .5, 7).translate(0, 2.9, 0), 0xe8f3ff]]),
    rock: merge([[new T.DodecahedronGeometry(1, 0).scale(1.15, .85, 1), 0x6c7796], [new T.DodecahedronGeometry(.8, 0).scale(1.1, .42, 1).translate(0, .56, 0), 0xf4f9ff]]),
    coin: merge([[new T.CylinderGeometry(.46, .46, .12, 18).rotateX(Math.PI / 2), 0xffc21f], [new T.CylinderGeometry(.31, .31, .15, 18).rotateX(Math.PI / 2), 0xffe582]]),
    ramp: merge([[wedge(), 0xff4f6d], ...chevrons]),
    rail: merge([[new T.BoxGeometry(.5, .22, 15).translate(0, .72, 0), 0xffb52e], [new T.BoxGeometry(.3, .06, 15).translate(0, .86, 0), 0xfff1c4], ...[-6, 0, 6].map((z): [T.BufferGeometry, number] => [new T.BoxGeometry(.18, 1.7, .18).translate(0, -.1, z), 0x3b4470])]),
    snowman: merge([[new T.IcosahedronGeometry(.62, 1).translate(0, .5, 0), 0xffffff], [new T.IcosahedronGeometry(.44, 1).translate(0, 1.3, 0), 0xffffff], [new T.IcosahedronGeometry(.32, 1).translate(0, 1.93, 0), 0xffffff], [new T.ConeGeometry(.07, .42, 5).rotateX(Math.PI / 2).translate(0, 1.93, .42), 0xff8a2b], [new T.CylinderGeometry(.24, .24, .32, 10).translate(0, 2.32, 0), 0x2b2f4d], [new T.TorusGeometry(.33, .09, 5, 12).rotateX(Math.PI / 2).translate(0, 1.62, 0), 0xff4f6d]]),
    gate: merge([-1, 1].flatMap((x): [T.BufferGeometry, number][] => [[new T.CylinderGeometry(.06, .06, 2.8, 6).translate(x * 3.1, 1.3, 0), 0xffffff], [new T.BoxGeometry(1.1, .8, .05).translate(x * 2.52, 2.2, 0), 0x22b8ff]])),
    star: merge([[new T.OctahedronGeometry(.62, 0), 0x6ff0ff], [new T.TorusGeometry(.92, .07, 6, 22), 0xffffff]]),
  }
  const limits: Record<Kind, number> = { tree: 460, rock: 90, coin: 260, ramp: 24, rail: 24, snowman: 40, gate: 30, star: 16 }, paint = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide }), shine = new T.MeshBasicMaterial({ vertexColors: true }), crowds = {} as Record<Kind, T.InstancedMesh>
  for (const kind of Object.keys(forms) as Kind[]) { const mesh = crowds[kind] = new T.InstancedMesh(forms[kind], kind === 'coin' || kind === 'star' ? shine : paint, limits[kind]); mesh.frustumCulled = false; mesh.castShadow = kind !== 'coin' && kind !== 'star'; mesh.count = 0; scene.add(mesh) }

  let chunks: Chunk[] = []
  function stretch(at: number): Chunk {
    const items: Item[] = [], from = at * CHUNK, hard = clamp((from - 200) / 2600, 0, 1), rnd = Math.random
    const add = (kind: Kind, x: number, s: number, more: Partial<Item> = {}) => { items.push({ kind, x, s, y: height(x, s), r: 1, turn: rnd() * TAU, size: 1, gone: false, close: false, ...more }) }
    for (let i = 0; i < 17; i++) { const s = from + rnd() * CHUNK, side = rnd() < .5 ? -1 : 1; add('tree', centre(s) + side * (SIDE + 3.5 + rnd() * 19), s, { size: .85 + rnd() * .85, r: .5 }) }
    if (at < 2) return { at, items }
    const lane = () => (rnd() - .5) * (SIDE * 2 - 6), taken: number[] = [], roll = rnd(), feature = lane()
    if (roll < .34) {
      const s = from + 16
      add('ramp', centre(s) + feature, s, { turn: 0 })
      for (let i = 0; i < 7; i++) { const cs = s + 7 + i * 3.4; add('coin', centre(cs) + feature, cs, { y: height(centre(cs) + feature, cs) + 2.7 + Math.sin(i / 6 * Math.PI) * 2.6 }) }
      taken.push(feature)
    } else if (roll < .56) {
      const s = from + 20
      add('rail', centre(s) + feature, s, { turn: Math.atan2(centre(s + 4) - centre(s - 4), 8) })
      for (let i = 0; i < 5; i++) { const cs = s - 6 + i * 3; add('coin', centre(s) + feature + Math.sin(Math.atan2(centre(s + 4) - centre(s - 4), 8)) * (cs - s), cs, { y: height(centre(s) + feature, cs) + 2 }) }
      taken.push(feature)
    } else {
      const bend = (rnd() - .5) * 9
      for (let i = 0; i < 8; i++) { const cs = from + 6 + i * 3.6, x = centre(cs) + feature + Math.sin(i * .5) * bend; add('coin', x, cs, { y: height(x, cs) + .95 }) }
      if (rnd() < .5) { const gs = from + 36, x = centre(gs) + lane() * .8; add('gate', x, gs, { turn: 0 }) }
    }
    const count = 1 + Math.floor(rnd() * (1.6 + hard * 4.4))
    for (let i = 0; i < count; i++) {
      const s = from + rnd() * CHUNK, x = lane(), wx = centre(s) + x
      if (taken.some(t => Math.abs(t - x) < 5.5) || items.some(o => o.kind !== 'coin' && Math.hypot(o.x - wx, o.s - s) < 5)) continue
      if (rnd() < .55) add('tree', wx, s, { size: .8 + rnd() * .5, r: .5 })
      else add('rock', wx, s, { size: .9 + rnd() * .7, r: 1 })
    }
    if (rnd() < .45) { const s = from + rnd() * CHUNK; add('snowman', centre(s) + lane(), s, { turn: Math.PI }) }
    if (rnd() < .09) { const s = from + 30; add('star', centre(s) + lane() * .6, s, { y: height(centre(s), s) + 1.4 }) }
    return { at, items }
  }
  function fill(spin: number) {
    const counts = {} as Record<Kind, number>
    for (const kind of Object.keys(crowds) as Kind[]) counts[kind] = 0
    for (const chunk of chunks) for (const o of chunk.items) {
      if (o.gone || counts[o.kind] >= limits[o.kind]) continue
      const flat = o.kind === 'ramp' || o.kind === 'rail', tilt = flat ? -Math.atan2(height(o.x, o.s - 4) - height(o.x, o.s + 4), 8) : 0
      q.setFromEuler(e1.set(tilt, o.kind === 'coin' || o.kind === 'star' ? spin + o.s * .4 : flat ? -o.turn : o.turn, 0, 'YXZ'))
      // Anything the rider has passed shrinks away before it can fill the lens.
      const behind = clamp((me.s + .5 - o.s) / 7, 0, 1), side = Math.abs(o.x - lerp(me.x, eye.x, behind)), room = o.s < me.s + .5 && o.kind !== 'ramp' && o.kind !== 'rail' ? clamp((side - 1.6 * o.size) / 2.6, 0, 1) : 1
      if (!room) continue
      crowds[o.kind].setMatrixAt(counts[o.kind]++, m4.compose(v1.set(o.x, o.y + (o.kind === 'rock' ? .25 : 0), -o.s), q, v2.setScalar(o.size * room)))
    }
    for (const kind of Object.keys(crowds) as Kind[]) { crowds[kind].count = counts[kind]; crowds[kind].instanceMatrix.needsUpdate = true }
  }

  // The rider
  const rider = new T.Group(), body = new T.Group(), board = new T.Group(), limbs: T.Mesh[] = [], cloth = (colour: number) => new T.MeshLambertMaterial({ color: colour, flatShading: true })
  const piece = (g: T.BufferGeometry, colour: number, x: number, y: number, z: number, parent: T.Object3D = body) => { const m = new T.Mesh(g, cloth(colour)); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m }
  piece(new T.CapsuleGeometry(.2, 1.42, 4, 10).rotateX(Math.PI / 2).scale(1, .16, 1), 0xffca29, 0, .06, 0, board)
  piece(new T.BoxGeometry(.3, .02, .5), 0xff4f6d, 0, .1, 0, board)
  for (const z of [-.86, .86]) piece(new T.BoxGeometry(.34, .05, .2).rotateX(z > 0 ? -.5 : .5), 0xffe27a, 0, .12, z, board)
  for (const z of [-.3, .3]) { limbs.push(piece(new T.CapsuleGeometry(.12, .44, 3, 8), 0x2b3560, 0, .42, z)); piece(new T.BoxGeometry(.3, .15, .18), 0x171b30, .03, .16, z) }
  const torso = new T.Group()
  torso.position.y = .72
  body.add(torso)
  piece(new T.CapsuleGeometry(.23, .36, 4, 10), 0xff4f6d, 0, .3, 0, torso)
  piece(new T.BoxGeometry(.5, .1, .44), 0xffffff, 0, .28, 0, torso)
  const head = piece(new T.IcosahedronGeometry(.235, 2), 0x31d0ff, .02, .82, 0, torso)
  piece(new T.BoxGeometry(.13, .15, .36), 0x1b1035, .17, .84, 0, torso)
  piece(new T.BoxGeometry(.04, .1, .31), 0xffa53c, .235, .84, 0, torso)
  const arms = [-1, 1].map(side => { const g = new T.Group(); g.position.set(0, .5, side * .22); piece(new T.CapsuleGeometry(.085, .42, 3, 8).translate(0, -.26, 0), 0xe03e5c, 0, 0, 0, g); piece(new T.IcosahedronGeometry(.1, 1), 0x171b30, 0, -.54, 0, g); torso.add(g); return g })
  const scarf = [0, 1, 2, 3].map(i => piece(new T.BoxGeometry(.13, .05, .19), i % 2 ? 0xffffff : 0xffca29, 0, 0, 0, scene))
  rider.add(board, body)
  scene.add(rider)

  const trail = new T.BufferGeometry(), TRAIL = 110, track = new Float32Array(TRAIL * 6), trackFaces: number[] = []
  for (let i = 0; i < TRAIL - 1; i++) trackFaces.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  trail.setAttribute('position', new T.BufferAttribute(track, 3))
  trail.setIndex(trackFaces)
  const groove = new T.Mesh(trail, new T.MeshBasicMaterial({ color: 0x8fb2ea, transparent: true, opacity: .55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: T.DoubleSide }))
  groove.frustumCulled = false
  scene.add(groove)
  let marks: [number, number, number, number, number, number][] = [], markWait = 0

  const soft = (() => { const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = c.height = 32; const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, '#fff'); g.addColorStop(.5, '#ffffffcc'); g.addColorStop(1, '#ffffff00'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new T.CanvasTexture(c) })()
  const cloudOf = (n: number, size: number, opacity: number) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3).fill(-9999), 3)); const p = new T.Points(g, new T.PointsMaterial({ map: soft, size, transparent: true, opacity, depthWrite: false, color: 0xffffff })); p.frustumCulled = false; scene.add(p); return p }
  const SPRAY = 420, sprayed = cloudOf(SPRAY, .42, .9), puff = Array.from({ length: SPRAY }, () => ({ x: 0, y: -9999, z: 0, vx: 0, vy: 0, vz: 0, life: 0 })), flakes = cloudOf(420, .17, .85), wall = cloudOf(260, 13, .85), wallBits = Array.from({ length: 260 }, () => [Math.random() * 2 - 1, Math.random(), Math.random(), Math.random() * TAU])
  let puffAt = 0
  const kickUp = (n: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, wide: number) => { for (let i = 0; i < n; i++) { const p = puff[puffAt = (puffAt + 1) % SPRAY]; p.x = x + (Math.random() - .5) * .5; p.y = y + .1; p.z = z + (Math.random() - .5) * .8; p.vx = vx + (Math.random() - .5) * wide; p.vy = vy * (.4 + Math.random()); p.vz = vz + (Math.random() - .5) * wide; p.life = .5 + Math.random() * .5 } }

  const me = { x: 0, s: 0, y: 0, vy: 0, v: 15, head: 0, air: false, airTime: 0, spin: 0, flip: 0, spun: 0, flipped: 0, grab: 0, grabbing: false, load: 0, crash: 0, rail: null as Item | null, lean: 0, steer: 0, boost: 0, squash: 0, base: 0, jumpHeld: false, spinPush: 0, flipPush: 0, look: 0, shake: 0 }
  let gap = 70, coins = 0, tricks = 0, time = 0, chain = 0, banner = 0, points = 0, ramped: Item | null = null, hour = 0
  const eye = new T.Vector3(), aim = new T.Vector3()
  const engine: Engine = { hud, over: null, thumb: null, frame, begin, press, release, resize, dispose }
  const say = (text: string, note?: string) => { hud.banner = { id: ++banner, text, note } }

  function begin() {
    Object.assign(me, { x: centre(0), s: 0, y: height(centre(0), 0), vy: 0, v: 13, head: 0, air: false, airTime: 0, spin: 0, flip: 0, spun: 0, flipped: 0, grab: 0, grabbing: false, load: 0, crash: 0, rail: null, lean: 0, steer: 0, boost: 0, base: 0, jumpHeld: false, spinPush: 0, flipPush: 0, shake: 0 })
    Object.assign(hud, newHud())
    gap = 70; coins = tricks = chain = points = 0; time = 0; chunks = []; marks = []; engine.over = null; ramped = null; hour = 0
    eye.set(me.x, me.y + 4, 8)
    pad.release()
    pad.live = true
    say('Drop in!', 'The mountain is waking up')
  }
  function release() { pad.release(); pad.live = !engine.over; me.jumpHeld = false; me.grabbing = false }
  function press(id: string, down: boolean) { if (id === 'jump') hold(down); if (id === 'grab') me.grabbing = down }
  function hold(down: boolean) { if (me.jumpHeld && !down) leap(); me.jumpHeld = down }
  function leap() {
    if (me.crash > 0 || engine.over || (me.air && !me.rail)) return
    const power = 5.6 + Math.min(1, me.load / .55) * 5.2
    me.vy = Math.max(me.vy, 0) + power
    take()
    me.load = 0
    sound.effect('jump')
    kickUp(14, me.x, me.y, -me.s, 0, 2.5, 6, 4)
  }
  function take() { me.air = true; me.airTime = me.spin = me.flip = me.spun = me.flipped = me.grab = 0; me.rail = null; me.spinPush = me.flipPush = 0 }
  pad.onSwipe = (dx, dy) => { if (!me.air) { if (dy < -30 && Math.abs(dy) > Math.abs(dx)) { me.load = .4; leap() } return } if (Math.abs(dx) > Math.abs(dy)) me.spinPush += Math.sign(dx) * TAU; else me.flipPush += Math.sign(dy) * TAU }

  function crash(what: string) {
    if (me.crash > 0 || engine.over) return
    me.crash = 1.15
    me.v *= .3
    me.air = false
    me.rail = null
    chain = 0
    hud.combo = 0
    hud.hurt++
    me.shake = 1
    say('Wipeout!', what)
    sound.effect('hurt')
    sound.hiss(.5, .4, 500, 0, undefined, 'lowpass')
    kickUp(60, me.x, me.y, -me.s, 0, 5, -8, 9)
    navigator.vibrate?.(60)
  }
  function land() {
    const spins = Math.round(me.spun / Math.PI), flips = Math.round(me.flipped / TAU), offSpin = Math.abs(turn(me.spin * 2)) / 2, offFlip = Math.abs(turn(me.flip)), hard = me.airTime
    me.air = false
    me.squash = Math.min(1, hard * .7)
    sound.effect('land')
    kickUp(Math.min(40, 8 + hard * 18), me.x, me.y, -me.s, 0, 3, 5, 7)
    if (offFlip > .95 || (offSpin > .95 && spins)) return crash(offFlip > .95 ? 'Finish the flip next time' : 'Land it straight')
    if (hard < .55 && !spins && !flips) return
    const clean = offFlip < .32 && offSpin < .35, spun = Math.abs(spins) * 180, names = [spun >= 180 ? `${spun}` : '', flips ? `${Math.abs(flips) > 1 ? ['', '', 'Double ', 'Triple '][Math.min(3, Math.abs(flips))] : ''}${flips > 0 ? 'Frontflip' : 'Backflip'}` : '', me.grab > .25 ? 'Grab' : ''].filter(Boolean)
    const worth = Math.round((spun / 180 * 120 + Math.abs(flips) * 380 + me.grab * 220 + hard * 60) * (clean ? 1.25 : 1) / 10) * 10
    if (names.length) {
      chain++
      tricks++
      hud.combo = Math.min(10, chain)
      points += worth * hud.combo
      me.v = Math.min(44, me.v + 3 + names.length * 1.5)
      say(names.join(' + '), `+${(worth * hud.combo).toLocaleString('en-US')}${clean ? ' Clean!' : ''}`)
      sound.effect('lap')
    } else if (hard > 1.1) { points += worth; say('Big air', `+${worth}`) }
  }

  function ride(dt: number, demo: boolean) {
    let x = Number(pad.held('KeyD', 'ArrowRight')) - Number(pad.held('KeyA', 'ArrowLeft')), y = Number(pad.held('KeyS', 'ArrowDown')) - Number(pad.held('KeyW', 'ArrowUp'))
    if (pad.thumb) { x = pad.thumb.dx; y = Math.abs(pad.thumb.dy) > .45 ? pad.thumb.dy : 0 }
    if (demo) {
      // Look ahead for the clearest line so the title screen shows someone who can actually ride.
      let best = -1e9
      for (let k = -4; k <= 4; k++) { const lane = me.x + k * 2.4, off = Math.abs(lane - centre(me.s + 16)); let good = -Math.abs(k) * .4 - Math.max(0, off - 9) * 3; for (const c of chunks) for (const o of c.items) if (!o.gone && o.s > me.s + 1 && o.s < me.s + 34) { const near = Math.abs(o.x - lane); if (near < 2.2) good += o.kind === 'tree' || o.kind === 'rock' ? -40 : o.kind === 'coin' ? .8 : o.kind === 'ramp' || o.kind === 'rail' ? 5 : .5 } if (good > best) { best = good; x = clamp(k * .5, -1, 1) } }
      if (me.air) { x = 0; if (me.airTime < .02 && me.vy > 6) { me.spinPush = Math.random() < .5 ? TAU : 0; me.flipPush = me.spinPush ? 0 : -TAU } me.grabbing = me.airTime > .2 && me.airTime < .7 }
    } else {
      const key = pad.held('Space')
      if (key !== me.jumpHeld && !touch) hold(key)
      if (!touch) me.grabbing = pad.held('ShiftLeft', 'ShiftRight', 'KeyF')
    }
    const wasY = me.y, wasS = me.s
    if (me.crash > 0) { me.crash -= dt; x = 0; me.load = 0 }
    if (me.jumpHeld && (!me.air || me.rail)) me.load = Math.min(.7, me.load + dt)
    me.steer = lerp(me.steer, x, ease(dt, 9))
    me.boost = Math.max(0, me.boost - dt)

    const down = (height(me.x, me.s - 1.5) - height(me.x, me.s + 1.5)) / 3
    if (!me.air || me.rail) {
      me.head = lerp(me.head, me.steer * .92 + Math.atan2(centre(me.s + 5) - centre(me.s - 5), 10) * .55, ease(dt, 5.2))
      const skid = Math.abs(me.steer) * Math.max(0, me.v - 12) * .1
      me.v += (down * 26 * Math.cos(me.head) + (me.load > 0 ? 2 : 0) - me.v * me.v * .0068 - skid + (me.boost > 0 ? 17 : 0)) * dt
      me.v = clamp(me.v, me.crash > 0 ? 3 : 9, me.boost > 0 ? 50 : 40)
      if (Math.abs(me.steer) > .35 && me.v > 13 && !me.rail) { const side = -Math.sign(me.steer); kickUp(touch ? 1 : 2, me.x + side * .3, me.y, -me.s + .4, side * (3 + me.v * .12), 2.2 + me.v * .05, -me.v * .35, 2.4); if (Math.random() < dt * 9) sound.hiss(.12, .05 * Math.abs(me.steer), 1800) }
    }
    if (me.rail) { const r = me.rail, along = me.s - r.s; me.x = r.x + Math.sin(r.turn) * along; me.head = r.turn; if (along > 7.6) { me.vy = 1.5; take(); points += 60 } else { points += 90 * dt; me.y = r.y + .92 - along * .37 + (height(r.x, r.s) - height(r.x, me.s) - along * .37) * -1; if (Math.random() < dt * 30) kickUp(1, me.x, me.y, -me.s, 0, 1.5, 0, 3) } }
    me.x += Math.sin(me.head) * me.v * dt * (me.rail ? 0 : 1)
    me.s += Math.cos(me.head) * me.v * dt

    let ground = height(me.x, me.s)
    for (const c of chunks) for (const o of c.items) if (o.kind === 'ramp' && Math.abs(o.x - me.x) < 2.8 && me.s > o.s - 3.7 && me.s < o.s + 3.6) { ground += (me.s - o.s + 3.6) / 7.2 * 1.95; ramped = o }
    if (!me.rail) {
      if (me.air) {
        me.airTime += dt
        me.vy -= 19.5 * dt
        me.y += me.vy * dt
        const wantSpin = x * 6.4 + clamp(me.spinPush * 3, -8.4, 8.4), wantFlip = y * 5.6 + clamp(me.flipPush * 3, -7.4, 7.4), idle = Math.abs(x) < .2 && Math.abs(me.spinPush) < .1
        const ds = wantSpin * dt, df = wantFlip * dt
        me.spinPush = Math.abs(me.spinPush) < Math.abs(ds) ? 0 : me.spinPush - (Math.abs(me.spinPush) > .01 ? clamp(me.spinPush * 3, -8.4, 8.4) * dt : 0)
        me.flipPush = Math.abs(me.flipPush) < Math.abs(df) ? 0 : me.flipPush - (Math.abs(me.flipPush) > .01 ? clamp(me.flipPush * 3, -7.4, 7.4) * dt : 0)
        me.spin += ds; me.spun += ds; me.flip += df; me.flipped += df
        // Let go and the board settles toward the nearest safe landing.
        if (idle) { const fix = -turn(me.spin * 2) / 2 * ease(dt, 4.5); me.spin += fix; me.spun += fix }
        if (Math.abs(y) < .2 && Math.abs(me.flipPush) < .1) { const fix = -turn(me.flip) * ease(dt, 3.4); me.flip += fix; me.flipped += fix }
        if (me.grabbing) me.grab += dt
        for (const c of chunks) for (const o of c.items) if (o.kind === 'rail' && !me.rail && me.vy < 2 && Math.abs(me.s - o.s) < 7) { const rx = o.x + Math.sin(o.turn) * (me.s - o.s), ry = height(o.x, o.s) + .92 - (me.s - o.s) * .37; if (Math.abs(rx - me.x) < 1.25 && me.y < ry + .5 && me.y > ry - .9) { const kept = me.airTime; land(); if (me.crash <= 0) { me.rail = o; me.air = true; me.airTime = kept; chain++; hud.combo = Math.min(10, Math.max(1, chain)); say('Grind!', 'Hold it to the end'); sound.effect('open') } } }
        if (me.y <= ground && !me.rail) { me.y = ground; land(); me.vy = 0 }
      } else {
        const climb = (ground - wasY) / dt, floor = wasY + me.base * dt - 9.5 * dt * dt * 1.4
        if (ground < floor - .012 && me.crash <= 0 && me.s > 3 && me.base > -me.v * .37 + (ramped ? 2.4 : 3.6)) { me.vy = clamp(me.base, -9, 15) + (ramped ? 2.2 : 0); me.y = wasY + me.vy * dt; take(); if (ramped) { sound.effect('launch'); kickUp(16, me.x, me.y, -me.s, 0, 3, 4, 4) } }
        else { me.y = ground; me.base = lerp(me.base, climb, ramped ? .8 : ease(dt, 18)) }
      }
    }
    if (ramped && me.s > ramped.s + 4) ramped = null

    const off = me.x - centre(me.s)
    // The banks of the run tip you back toward the middle, harder the higher you climb.
    const bank = Math.max(0, Math.abs(off) - SIDE * .72)
    if (bank && !me.rail) { me.x -= Math.sign(off) * Math.min(15, bank * 1.9) * dt; if (!me.air) me.head = lerp(me.head, -Math.sign(off) * .55, ease(dt, Math.min(5, bank * .8))) }
    if (Math.abs(off) > SIDE + 9) { me.x = centre(me.s) + Math.sign(off) * (SIDE + 9); me.v *= .985 }
    for (const c of chunks) {
      if (Math.abs(c.at * CHUNK + CHUNK / 2 - me.s) > CHUNK) continue
      for (const o of c.items) {
        if (o.gone) continue
        const dx = me.x - o.x, dz = me.s - o.s, far = Math.hypot(dx, dz), rise = me.y - o.y
        if (o.kind === 'coin') { if (far < 1.5 && Math.abs(rise + .7) < 1.75) { o.gone = true; coins++; points += 10; sound.effect('collect') } }
        else if (o.kind === 'star') { if (far < 1.8 && Math.abs(rise) < 2.4) { o.gone = true; me.boost = 3; points += 100; say('Turbo!'); sound.effect('fast') } }
        else if (o.kind === 'snowman') { if (far < 1.25 && rise < 2.2 && me.crash <= 0) { o.gone = true; points += 50; me.shake = .3; kickUp(34, o.x, o.y + 1, -o.s, 0, 5, -me.v * .4, 7); sound.effect('break'); sound.effect('pop') } }
        else if (o.kind === 'gate') { if (wasS < o.s && me.s >= o.s) { if (Math.abs(dx) < 3) { points += 100; me.v = Math.min(46, me.v + 5); say('Gate!', '+100'); sound.effect('gate') } } }
        else if (o.kind === 'tree' || o.kind === 'rock') {
          const r = o.r * o.size + .28
          // Each obstacle only counts once, so a wipeout can never turn into a loop against the same tree.
          if (far < r && !o.hit && rise < (o.kind === 'tree' ? 4.4 * o.size : .95 * o.size)) { o.hit = o.close = true; me.x += (Math.sign(dx) || 1) * 1.1; if (me.crash <= 0) crash(o.kind === 'tree' ? 'Hello, tree' : 'That was a rock') }
          else if (!o.close && far < r + 1.15 && me.v > 20 && me.crash <= 0) { o.close = true; points += 25; sound.tone(900, .09, .06, 'sine', 1500); if (Math.random() < .35) say('Close!', '+25') }
        }
      }
    }
    const chase = Math.min(34.5, 16.5 + time * .19)
    if (!demo) {
      gap = Math.min(78, gap + (Math.cos(me.head) * me.v - chase) * dt * .62)
      if (gap <= 0) { engine.over = { won: false, reason: `${Math.floor(me.s).toLocaleString('en-US')} m, ${tricks} ${tricks === 1 ? 'trick' : 'tricks'}, ${coins} coins` }; me.shake = 1.6; sound.effect('boom'); sound.effect('lose'); me.crash = 9 }
      else if (gap < 22) { me.shake = Math.max(me.shake, (22 - gap) / 22 * .3); if (Math.random() < dt * 7) sound.hiss(.3, (22 - gap) / 22 * .22, 220, 0, undefined, 'lowpass') }
      time += dt
    }
    hud.score = Math.floor(me.s) + Math.round(points)
  }

  function pose(dt: number) {
    rider.position.set(me.x, me.y, -me.s)
    const down = Math.atan2(height(me.x, me.s - 1) - height(me.x, me.s + 1), 2), side = me.air ? 0 : Math.atan2(height(me.x + .8, me.s) - height(me.x - .8, me.s), 1.6)
    me.lean = lerp(me.lean, me.steer, ease(dt, 8))
    me.squash = Math.max(0, me.squash - dt * 2.7)
    const tumble = me.crash > 0 && !engine.over ? me.crash : 0
    e1.set(-(me.air && !me.rail ? .12 : down) - me.flip + tumble * 7, -me.head - me.spin, (me.air ? 0 : side) - me.lean * .5 + tumble * 3, 'YXZ')
    rider.quaternion.slerp(q.setFromEuler(e1), me.air ? 1 : ease(dt, 20))
    const low = Math.max(me.load / .55 * .8, me.squash, me.grabbing && me.air ? 1 : 0, clamp((me.v - 26) / 40, 0, .3))
    torso.position.set(lerp(0, .08, low), lerp(.76, .5, low), 0)
    torso.rotation.set(0, 0, -.18 - low * .55 + Math.sin(time * 9) * .02)
    limbs.forEach((l, i) => { l.position.y = lerp(.44, .33, low); l.scale.y = lerp(1, .66, low); l.rotation.z = (i ? -1 : 1) * .05 - low * .32 })
    const spread = me.air ? 1.35 + Math.sin(time * 7) * .15 : .75 + Math.abs(me.lean) * .45
    arms[0].rotation.set(me.grabbing && me.air ? .35 : spread, 0, me.grabbing && me.air ? .9 : .25)
    arms[1].rotation.set(-(me.air ? spread : .55 + Math.abs(me.lean) * .5), 0, .35)
    head.rotation.y = .2
    board.rotation.z = -me.lean * .22
    // A scarf that trails the neck.
    torso.localToWorld(v1.set(-.05, .62, 0))
    scarf.forEach((s, i) => { const t = (i + 1) * .19; s.position.lerp(v2.set(v1.x - Math.sin(me.head) * t + Math.sin(time * 14 - i) * .05 * i, v1.y + .02 * i + Math.sin(time * 11 - i * .9) * .05 * i, v1.z + t), ease(dt, 46 - i * 8)); s.rotation.set(Math.sin(time * 11 - i) * .3, -me.head, 0) })
    if ((markWait -= dt) <= 0 && me.crash <= 0) {
      markWait = .032
      const a = me.head + me.lean * .4, w = .17 + Math.abs(me.lean) * .16, px = Math.cos(a) * w, pz = Math.sin(a) * w, y = height(me.x, me.s) + .035
      marks.push(me.air ? [me.x, -9999, -me.s, me.x, -9999, -me.s] : [me.x - px, y, -me.s - pz, me.x + px, y, -me.s + pz])
      if (marks.length > TRAIL) marks.shift()
      for (let i = 0; i < TRAIL; i++) track.set(marks[Math.min(i, marks.length - 1)], i * 6)
      // Cut the ribbon across jumps by collapsing the segments that touch the air.
      for (let i = 1; i < TRAIL; i++) if (track[i * 6 + 1] < -9000) track.copyWithin(i * 6, (i - 1) * 6, i * 6)
      trail.attributes.position.needsUpdate = true
    }
  }

  function film(dt: number, demo: boolean) {
    const tall = camera.aspect < 1, back = (tall ? 8.6 : 6.9) + (me.air ? 1.6 : 0), high = (tall ? 4.3 : 3.1) + (me.air ? .5 : 0), swing = demo ? Math.sin(performance.now() / 5200) * .8 : 0
    v1.set(me.x - Math.sin(me.head * .55 + swing) * back, me.y + high, -me.s + Math.cos(me.head * .55 + swing) * back)
    v1.y = Math.max(v1.y, height(v1.x, -v1.z) + 1.5)
    eye.x = lerp(eye.x, v1.x, ease(dt, 7))
    eye.y = lerp(eye.y, v1.y, ease(dt, me.air ? 4.5 : 9))
    eye.z = lerp(eye.z, v1.z, ease(dt, 26))
    if (Math.abs(eye.z - v1.z) > 14) eye.copy(v1)
    aim.set(me.x + Math.sin(me.head) * 5, me.y + (me.air ? .5 : -.7), -me.s - 7.5)
    me.shake = Math.max(0, me.shake - dt * 1.9)
    const s = calm ? 0 : me.shake
    camera.position.copy(eye).add(v2.set((Math.random() - .5) * s * .4, (Math.random() - .5) * s * .4, 0))
    camera.up.set(Math.sin(me.lean * .07), 1, 0)
    camera.lookAt(aim)
    camera.fov = lerp(camera.fov, (tall ? 74 : 62) + clamp(me.v - 14, 0, 34) * .72 + (me.boost > 0 ? 7 : 0), ease(dt, 4))
    camera.updateProjectionMatrix()
    const day = (me.s / 1050) % hours.length, i = Math.floor(day), t = clamp((day - i - .72) / .28, 0, 1), a = hours[i], b = hours[(i + 1) % hours.length], u = dome.material.uniforms
    if (i !== hour && !demo) { hour = i; say(a[0], `${Math.floor(me.s)} m`) }
    u.top.value.setHex(a[1]).lerp(c1.setHex(b[1]), t)
    u.low.value.setHex(a[2]).lerp(c1.setHex(b[2]), t)
    u.sun.value.setHex(a[3]).lerp(c1.setHex(b[3]), t)
    u.night.value = (i === 4 ? 1 - t : i === 3 ? t : 0)
    u.t.value = performance.now() / 1000
    ;(scene.fog as T.Fog).color.copy(u.low.value).lerp(c1.setHex(0xffffff), .12)
    snowPaint.color.setHex(a[4]).lerp(c1.setHex(b[4]), t)
    sun.color.copy(u.sun.value)
    sun.intensity = lerp(a[5], b[5], t)
    sky.intensity = lerp(1.65, .95, u.night.value)
    sky.color.copy(u.top.value).lerp(c1.setHex(0xffffff), .55)
    peakPaint.color.copy(u.low.value).lerp(c1.setHex(0xffffff), .45)
    dome.position.copy(camera.position)
    peaks.position.set(camera.position.x, camera.position.y - 26, camera.position.z)
    sun.position.set(me.x - 26, me.y + 38, -me.s - 24)
    sun.target.position.set(me.x, me.y - 4, -me.s - 11)
  }

  function weather(dt: number) {
    const s = sprayed.geometry.attributes.position as T.BufferAttribute, f = flakes.geometry.attributes.position as T.BufferAttribute, w = wall.geometry.attributes.position as T.BufferAttribute
    puff.forEach((p, i) => { if (p.life > 0) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 11 * dt; p.vx *= 1 - dt * 1.5; if (p.life <= 0) p.y = -9999 } s.setXYZ(i, p.x, p.y, p.z) })
    s.needsUpdate = true
    for (let i = 0; i < f.count; i++) {
      let x = f.getX(i), y = f.getY(i), z = f.getZ(i)
      y -= dt * (1.7 + i % 5 * .4)
      x += Math.sin(time * .8 + i) * dt * .7
      if (y < camera.position.y - 9 || z > camera.position.z + 3 || Math.abs(x - camera.position.x) > 21 || z < camera.position.z - 44) { x = camera.position.x + (Math.random() - .5) * 40; y = camera.position.y - 7 + Math.random() * 16; z = camera.position.z - Math.random() * 42 }
      f.setXYZ(i, x, y, z)
    }
    f.needsUpdate = true
    // The avalanche rolls in from behind the lens as it closes on you.
    const near = engine.over ? 1 : clamp(1 - gap / 26, 0, 1)
    wall.visible = near > 0
    if (near > 0) {
      wallBits.forEach(([x, y, z, a], i) => { const t = performance.now() / 1000, px = x * 27, front = 5.5 - near * 16 - z * 7 + Math.abs(x) * -9; w.setXYZ(i, me.x + px + Math.sin(t * 2.3 + a) * 1.6, me.y - 2.5 + y * (4 + Math.abs(x) * 11) * (.4 + near) + Math.sin(t * 4 + a) * 1.2, -me.s + 6 + (engine.over ? front : 7 - near * (7 + Math.abs(x) * 11) + z * 4)) })
      w.needsUpdate = true
      ;(wall.material as T.PointsMaterial).opacity = engine.over ? .97 : .3 + near * .5
    }
  }

  let quality = 1, slow = 0
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.8, Math.sqrt(2_700_000 / (w * h))) * quality)
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  function frame(dt: number, phase: 'demo' | 'live' | 'still') {
    const real = dt, demo = phase === 'demo'
    if (phase === 'still') dt = 0
    pad.live = phase === 'live' && !engine.over
    engine.thumb = pad.thumb
    const at = Math.floor((me.s - 30) / CHUNK)
    if (chunks[0]?.at !== at) { const kept = chunks.filter(c => c.at >= at && c.at < at + 7); chunks = Array.from({ length: 7 }, (_, i) => kept.find(c => c.at === at + i) ?? stretch(at + i)) }
    if (dt > 0) { const steps = dt > .02 ? 2 : 1; for (let i = 0; i < steps; i++) if (!engine.over) ride(dt / steps, demo) }
    if (demo) time += dt
    sculpt(Math.floor(me.s / ROW) - 6)
    fill(performance.now() / 420)
    if (dt > 0) { pose(dt); film(dt, demo); weather(dt) }
    if (!demo) {
      hud.chips = [{ icon: 'speed', text: `${Math.round(me.v * 2.6)} km/h` }, { icon: 'coin', text: String(coins) }]
      hud.bars = [{ label: gap < 22 ? 'Avalanche!' : 'Avalanche', value: Math.round(clamp(1 - gap / 78, .03, 1) * 40) / 40, tone: gap < 22 ? '#ff4d6d' : '#9fd4ff' }]
    }
    renderer.render(scene, camera)
    if (real > .03 && quality > .5 && ++slow > 45) { slow = 0; quality *= .84; if (quality < .75) renderer.shadowMap.enabled = false; resize() } else if (real < .02) slow = Math.max(0, slow - 1)
  }
  function dispose() {
    pad.dispose()
    scene.traverse(node => { const mesh = node as T.Mesh; mesh.geometry?.dispose(); for (const p of [mesh.material].flat()) p?.dispose() })
    detail.dispose()
    soft.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  begin()
  hud.banner = null
  pad.live = false
  resize()
  return engine
}
