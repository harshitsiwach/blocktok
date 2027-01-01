import * as T from 'three'
import { BOMB, FOESHOT, wrapAngle, type Body, type Moment, World } from '../../../shared/maker/engine.ts'
import type { Creation } from '../../../shared/maker/doc.ts'
import { airCode, dice, look as layers } from '../storm/air.ts'
import { Eye } from '../storm/eye.ts'
import { ball, cable, crowd, fuse, join, model, put, ring, rock, rod, slab, turned } from '../storm/parts.ts'
import { Storm } from '../storm/storm.ts'
import { darken, lighten, luma, mix, sheet, sprite } from './art.ts'
import { cubes, puff, raft, vehicle, type Part } from './figurines.ts'
import { announce, Framing, Popups, type View, type ViewOptions } from './flat.ts'
import { backdrop, floorArt, skin, skyOf } from './paint.ts'
import { card, decor, iron, lacquer, paper, tiles, vinyl, weather, wood } from './props.ts'

const Q = Math.PI / 2, FRONT = 1, vehicles = new Set(['racer', 'car', 'taxi', 'police', 'bus', 'fireengine', 'truck', 'tractor', 'motorbike', 'train', 'scooter']), pointing = new Set(['rocket', 'plane']), prizes = new Set(['collect', 'key', 'heal', 'shield', 'fast', 'win'])
const confetti = [0xffca29, 0xff5f8f, 0x51dffb, 0x7dff9a, 0xb98bff], heights: Record<string, number> = { '#': 1, '=': 1.25, b: .9, l: 1, o: .8, i: 1 }
interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; pull: number; colour: T.Color }
interface Figure { mesh: T.InstancedMesh; paint: T.Material; pad: number; left: boolean; tint: string }
interface Ride { root: T.Group; wheels: T.Object3D[]; paint?: T.MeshStandardMaterial }
interface Pose { turn?: number; angle?: number; sx?: number; sy?: number; lift?: number; flash?: boolean; dim?: number; size?: number; art?: string; upright?: number }

// A whole level built as a little world of real models, standing in the storm. Flat games are filmed from far away through a long lens,
// so everything in them stays exactly where the flat picture had it.
export class Diorama implements View {
  readonly canvas: HTMLCanvasElement
  readonly options: ViewOptions
  private readonly doc: Creation
  private readonly renderer: T.WebGLRenderer
  private readonly scene = new T.Scene()
  private readonly camera = new T.PerspectiveCamera(45, 1, .05, 1200)
  private readonly storm: Storm
  private readonly framing: Framing
  private readonly eye = new Eye()
  private readonly overlay = document.createElement('canvas')
  private readonly popups = new Popups()
  private readonly flat: boolean
  // Standing levels are seen from the side. Lying ones are seen from above.
  private readonly upright: boolean
  private readonly eyes: boolean
  private readonly drive: boolean
  private readonly deep: number
  private readonly sun = new T.DirectionalLight(0xffffff, 2)
  private readonly sunny: number
  // Dark ground swallows most of a light, so there the lamp burns brighter.
  private readonly dim: boolean
  private readonly kit: ReturnType<typeof tiles>
  private readonly crowds: Record<string, T.InstancedMesh> = {}
  private readonly figures = new Map<string, Figure>()
  private readonly rides = new Map<number, Ride>()
  private readonly ways = new Map<number, { turn: number; seen: number }>()
  private readonly parts = new Map<string, ReturnType<typeof vehicle>>()
  private readonly paints = new Map<string, T.Material>()
  private logs?: ReturnType<typeof raft>
  private readonly rideParts: Record<Exclude<Part, 'paint'> | 'tyre', T.Material>
  private readonly lantern = new T.Group()
  private halo?: T.Mesh
  private readonly beacon = new T.Group()
  private readonly gun = new T.Group()
  private readonly rings: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>[] = []
  private readonly panels: { mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>; slow: number }[] = []
  private readonly m = new T.Matrix4()
  private readonly p = new T.Vector3()
  private readonly q = new T.Quaternion()
  private readonly s = new T.Vector3()
  private readonly e = new T.Euler()
  private readonly c = new T.Color()
  private readonly up = new T.Vector3()
  private readonly face = new T.Quaternion()
  private readonly spot = new T.Vector3()
  private readonly look = new T.Vector3()
  private readonly leaves: { x: number; y: number; s: number; p: number }[] = []
  private chips: Chip[] = []
  private paddle?: T.Group
  private w = 1
  private h = 1
  private time = 0
  private shake = 0
  private built = ''
  private shown: World | null = null
  private yaw = 0
  private kick = 0
  private squash = 1
  private far = 15
  private settled = false

  constructor(canvas: HTMLCanvasElement, doc: Creation, options: ViewOptions = {}) {
    const { look, control, side, view } = doc, flat = this.flat = view === 'flat', upright = this.upright = side || (flat && (control === 'slide' || control === 'tap')), eyes = this.eyes = view === 'eyes', drive = this.drive = control === 'drive' && !flat, deep = this.deep = upright ? 1.9 : 1
    this.canvas = canvas
    this.doc = doc
    this.options = options
    this.framing = new Framing(options)
    this.renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance', preserveDrawingBuffer: options.still })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.overlay.className = 'maker-overlay'
    canvas.after(this.overlay)
    // A level without water of its own gets puddles, and a crypt stands ankle-deep in it. Neither changes where anyone can go.
    const puddles = !upright && flat && !doc.map.includes('~') && !this.framing.fit(doc).fixed, flood = puddles ? 'puddles' as const : eyes
    const { palette, grade, print, sea, sun } = weather(look, !!flood), touch = options.still || matchMedia('(pointer: coarse)').matches, board = `vec2(${doc.w.toFixed(1)}, ${doc.h.toFixed(1)})`, cold = look.weather === 'snow' || look.scene === 'snow', wet = upright ? null : this.wetMap()
    this.sunny = sun
    this.dim = luma(skin(look, upright).body) < .24
    if (flat && upright) this.camera.layers.set(FRONT)
    // Where the hero stays on the left, the low sun goes to the right. Nobody should have to look for themselves in its glare.
    this.storm = new Storm(this.renderer, this.scene, {
      palette, grade, print, touch, calm: options.motion === false, radius: 1000, sunAt: upright ? [control === 'dash' || control === 'fly' ? .62 : -.42, .13, -1] : [-.5, .2, -1], mist: upright ? [.0036, .03, -doc.h] : eyes ? [.014, .5, 0] : drive ? [.005, .16, 0] : [.016, .2, 0],
      rain: { bold: flat, drops: flat || upright ? 1500 : 2100, splashes: upright ? 260 : 620, box: upright ? [34, 22, 7] : eyes ? [18, 9, 18] : [34, 20, 34], area: upright ? [34, 2.4] : eyes ? 18 : 30, fall: cold ? [1.4, -7, .6] : [1.7, -17, .8], icy: cold ? .8 : 0, size: cold ? 1 : .9 },
      // Lying levels are islands: calm water in their rivers, open sea around them.
      sea: upright ? { ...sea, level: -4.4, size: 2.1, frothy: 1.1, shelter: 'return .25 + .75 * smoothstep(16., 90., -p.y);' } : {
        ...sea, level: eyes ? .05 : puddles ? .025 : -.17, flood, size: drive ? 1.9 : 1.5, length: .7, frothy: 1.25, near: .5, far: 560, rows: 130, values: { uWetMap: { value: wet?.texture } }, extra: 'uniform sampler2D uWetMap;',
        shelter: `vec2 o = max(vec2(0.), max(-p, p - ${board})); return ${flood ? '.008' : '.028'} + .97 * smoothstep(.6, 26., length(o));`, bed: `vec2 o = max(-p, p - ${board}); if (max(o.x, o.y) > 0.) return -.5 - max(o.x, o.y) * 1.1; return ${eyes ? '-.06' : puddles ? '(texture(uStuff, p * .067).r - .47) * .16' : '0.'} - .9 * smoothstep(.46, .98, texture(uWetMap, vec2(p.x, ${board}.y - p.y) / ${board}).r);`,
      },
    })
    const { storm, scene } = this, { surfaces } = storm
    for (const light of [storm.strike, storm.lamp]) light.layers.enableAll()
    if (upright && flat) storm.rain?.group.traverse(o => o.layers.set(FRONT))
    this.sun.color.copy(new T.Color(palette.low).lerp(new T.Color(0xffffff), .45))
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.normalBias = .02
    this.sun.layers.enableAll()
    const fill = new T.HemisphereLight(0xffffff, new T.Color(look.ground), layers.sky ? look.dark ? .08 : .3 : look.dark ? .4 : 1.6)
    fill.layers.enableAll()
    scene.add(this.sun, this.sun.target, fill)
    storm.air.uKeyAt.value.copy(storm.sky.uniforms.uSunAt.value)
    storm.air.uKeyTint.value.copy(this.sun.color).multiplyScalar(sun * .26)
    // A paper world is cut from card, whatever it shows.
    this.kit = tiles(storm, look, upright, deep)
    if (look.style === 'paper') for (const key of ['body', 'walls', 'top'] as const) { const old = this.kit[key], own = surfaces.wear(key === 'walls' ? card : paper, { tile: 2, box: true }); own.color.copy(new T.Color(key === 'walls' ? look.block : key === 'top' ? skin(look, upright).cap : skin(look, upright).body)).multiplyScalar(1.1); this.kit[key] = own; old.dispose() }
    this.rideParts = {
      trim: surfaces.wear(lacquer, { tile: .5, clear: .8 }), dark: surfaces.wear(vinyl, { tile: .4, tint: 0x23263a }), metal: surfaces.wear(iron, { tile: .4, tint: 0xdfe4f4 }), glass: surfaces.plain({ color: 0x14243c, roughness: .05, metalness: .6 }), tyre: surfaces.wear({ low: 0x1a1b22, high: 0x3c3e4a, bumps: [20, .2], rough: [.82, .1], seed: 251 }, { tile: .3 }),
      lamp: this.kit.glow(0xffe0a0, 4), rear: this.kit.glow(0xff3a2a, 2.4),
    }
    this.fixtures()
    if (!upright) this.ground(wet!)
    else if (flat) this.horizon()
    else this.shoreline()
    if (eyes && control === 'walk') this.hands()
    this.resize()
  }

  // Models the whole cast and draws everything once, before anyone plays.
  async ready() {
    const { doc, storm } = this, { things, hero, control } = doc
    for (const art of new Set([hero.art, hero.shot, 'bomb', ...things.map(t => t.art)])) this.figure(art)
    const stand = (id: number, art: string) => ({ id: -id, art, x: 0, y: 0, vx: 0, vy: 0, size: 1 }) as unknown as Body
    if (control === 'drive') this.ride(stand(1, hero.art), hero.art, 0, { car: vehicles.has(hero.art) })
    things.forEach((t, i) => { if (t.move === 'race' || (control === 'step' && vehicles.has(t.art))) this.ride(stand(i + 2, t.art), t.art, 0, { car: vehicles.has(t.art) }); else if (t.touch === 'carry' && !doc.side) this.ride(stand(i + 2, t.art), t.art, 0, { log: true }) })
    const back = this.flat && this.upright
    const still = new World(doc, 1), cost = await storm.ready(back ? this.eye.camera : this.camera, this.options.still ? undefined : () => this.frame(still, 0), back ? this.camera : undefined)
    this.settled = this.framing.settled = false
    return cost
  }

  private at(x: number, y: number, up = 0, out = this.p) { return this.upright ? out.set(x, -y + up, .3) : out.set(x, up, y) }
  private add<O extends T.Object3D>(o: O, wet = true): O { if (this.upright && this.flat) o.traverse(n => n.layers.set(FRONT)); if (wet) this.storm.land(o); this.scene.add(o); return o }
  private crowd(key: string, [shape, paint]: [T.BufferGeometry, T.Material | T.Material[]], n: number, { wet = true, shadows = true } = {}) { const o = crowd(shape, paint as T.Material, n, shadows); o.instanceMatrix.setUsage(T.DynamicDrawUsage); o.setColorAt(0, this.c.setRGB(1, 1, 1)); this.crowds[key] = o; return this.add(o, wet) }
  private stamp(key: string, x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, turn = this.q.identity(), tint?: T.Color) { const o = this.crowds[key]; if (!o || o.count >= o.instanceMatrix.count) return; o.setMatrixAt(o.count, this.m.compose(this.spot.set(x, y, z), turn, this.s.set(sx, sy, sz))); o.setColorAt(o.count++, tint ?? this.c.setRGB(1, 1, 1)) }

  // Where the liquid of a lying level is: smooth, so rivers have round banks, and brighter further from the shore.
  private wetMap() {
    const { w, h, map } = this.doc, n = Math.min(10, Math.floor(1000 / Math.max(w, h))), [canvas, c] = sheet(w * n, h * n), image = c.createImageData(w * n, h * n), at = (x: number, y: number) => map[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))] === '~' ? 1 : 0
    // How much each of the sixteen tiles around a spot counts depends only on where in its own tile the spot lies.
    const weights = Array.from({ length: n * n }, (_, i) => { const part = (k: number) => ((k + .5) / n + .5) % 1, fx = part(i % n), fy = part(i / n | 0), all = Array.from({ length: 16 }, (_, k) => Math.max(0, 1.6 - Math.hypot(k % 4 - 1 - fx, (k >> 2) - 1 - fy)) ** 2), total = all.reduce((a, b) => a + b); return all.map(v => v / total) })
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
      const around = Array.from({ length: 16 }, (_, k) => at(x - 2 + k % 4, y - 2 + (k >> 2)))
      if (!around.includes(1)) continue
      const half = Math.ceil((n - 1) / 2)
      for (let py = Math.max(0, (y - 1) * n + half); py < Math.min(h * n, y * n + half); py++) for (let px = Math.max(0, (x - 1) * n + half); px < Math.min(w * n, x * n + half); px++) {
        const own = weights[py % n * n + px % n]
        let v = 0
        for (let k = 0; k < 16; k++) if (around[k]) v += own[k]
        image.data[(py * w * n + px) * 4] = v * 255
      }
    }
    c.putImageData(image, 0, 0)
    const texture = new T.CanvasTexture(canvas)
    texture.minFilter = T.LinearFilter
    texture.generateMipmaps = false
    return { texture, image }
  }

  // Everything that comes in numbers: the tiles, what grows, and the small moving things.
  private fixtures() {
    const { kit, upright, eyes, doc, storm, flat } = this, { surfaces } = storm, neon = doc.look.style === 'neon', cube = new T.BoxGeometry(1, 1, 1), many = doc.loop ? 1400 : Math.max(1400, doc.w * (doc.h + 14))
    this.crowd('body', [cube, kit.body], upright ? many : 4)
    this.crowd('walls', [cube.clone(), kit.walls], many)
    this.crowd('cap', [kit.cap.shape, kit.top], 900)
    if (kit.fringe && upright && !neon) this.crowd('fringe', kit.fringe, 420)
    for (const key of ['crate', 'plank', 'spikes', 'spring', 'ice', 'lock', 'ladder'] as const) this.crowd(key, kit[key], key === 'crate' || key === 'ice' ? 420 : 260)
    this.crowd('decor', decor(storm, doc.look), 420)
    if (neon) { this.crowd('tube', [slab(1, 1, 1, .4, 2), kit.glow(parseInt(lighten(doc.look.block, .1).slice(1), 16), 1.9)], 2600, { wet: false, shadows: false }); this.crowd('tube2', [slab(1, 1, 1, .4, 2), kit.glow(parseInt(lighten(doc.look.ground, .1).slice(1), 16), 1.9)], 2600, { wet: false, shadows: false }) }
    if (upright) this.crowd('pool', [new T.BoxGeometry(1, 1, this.deep, 10, 1, 8), this.poolPaint()], 420, { wet: false, shadows: false })
    this.crowd('blob', [new T.CircleGeometry(.5, 24).rotateX(-Q), new T.MeshBasicMaterial({ color: 0x04050c, transparent: true, opacity: .34, depthWrite: false })], 260, { wet: false, shadows: false })
    if (doc.things.some(t => t.move === 'pop')) {
      const clay = surfaces.wear({ low: 0x8a6a58, high: 0xe0bca0, bumps: [9, .5], pits: [10, -.2], rough: [.84, .1], seed: 264 }, { tile: .5, tint: parseInt(mix(doc.look.block, '#ffffff', .25).slice(1), 16) }), roll = dice(8)
      this.crowd('hole', fuse([[clay, [ring(.45, .085, 34, 9), ...Array.from({ length: 11 }, (_, i) => put(rock(20 + i % 5, 2, [.09 + roll() * .05, .08, .08], 7), Math.cos(i * .571) * .47, Math.sin(i * .571) * .47, .02))]], [new T.MeshBasicMaterial({ color: 0x07040a }), [new T.CircleGeometry(.44, 32)]]]), 40)
    }
    this.crowd('orb', [ball(.17, 16), kit.glow(0xff3d5e, 2.2)], 120, { wet: false, shadows: false })
    this.crowd('chip', [slab(1, 1, 1, .22, 2), new T.MeshBasicMaterial({ toneMapped: false })], 300, { wet: false, shadows: false })
    this.crowd('puff', [ball(.5, 12), surfaces.plain({ color: 0xffffff, transparent: true, opacity: .42, roughness: 1, depthWrite: false }, { soak: 0 })], 120, { wet: false, shadows: false })
    this.crowd('leaf', [new T.OctahedronGeometry(.5, 1), new T.MeshBasicMaterial({ toneMapped: false })], 90, { wet: false, shadows: false })
    for (const [r, hex] of [[.68, 0x6fe8ff], [.78, 0xffffff], [.8, 0xffe27a]] as const) { const o = new T.Mesh(ring(r, .028, 44, 8), new T.MeshBasicMaterial({ color: new T.Color(hex).multiplyScalar(1.4), transparent: true, toneMapped: false })); o.visible = false; this.rings.push(this.add(o, false)) }
    // The warm lantern that keeps the hero company.
    const brass = surfaces.wear({ low: 0x9a6a20, high: 0xffd88a, bumps: [14, .12], scratches: .5, rough: [.3, .16], metal: [1, 0], seed: 252 }, { tile: .4 }), body = new T.Group()
    body.add(model(join([put(turned([[0, .3], [.11, .28], [.15, .22], [.14, .19], [0, .19]], 18), 0, 0, 0), put(turned([[0, -.22], [.13, -.22], [.15, -.18], [.13, -.15], [0, -.15]], 18), 0, 0, 0), ...[0, 1, 2, 3].map(i => put(rod(.012, .38, 6), Math.cos(i * Q) * .12, .02, Math.sin(i * Q) * .12)), put(ring(.07, .012, 16, 6), 0, .36, 0)]), brass), new T.Mesh(ball(.085, 14), kit.glow(0xffb054, flat ? 2.6 : 5)))
    body.traverse(o => { o.castShadow = false })
    body.scale.setScalar(eyes ? .34 : .62)
    this.lantern.add(body)
    this.add(this.lantern, false)
    // A level seen flat has its far view filmed apart, so the light that hangs in the wet air around the lantern needs a sheet of its own, behind the hero.
    if (upright && flat && layers.lamp) {
      const { style, scene } = doc.look, pale = (style === 'ink' || style === 'lcd' ? .3 : style === 'paper' ? .34 : .5) * (luma(skyOf(scene)[0]) > .4 ? .55 : 1)
      this.halo = this.add(new T.Mesh(new T.PlaneGeometry(11, 11), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false, vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec2 u; void main(){ float r = length(u), a = max(0., 1. - r); gl_FragColor = vec4(vec3(1., .5, .17) * (pow(a, 2.6) * ${pale.toFixed(2)} + pow(a, 12.) * .5), 1.); }` })), false)
      this.halo.renderOrder = -1
    }
    storm.light({ at: [0, 0, 0], tint: 0xff9a46, power: 12, reach: eyes ? 11 : 13, haze: eyes ? .0035 : doc.look.dark ? .004 : flat ? .0009 : .003 })
    if (doc.goal.win === 'laps') {
      const paint = kit.glow(0xffc93d, 1.6)
      this.beacon.add(new T.Mesh(put(ring(1.15, .07, 52, 10), 0, 0, 0, [Q]), paint), new T.Mesh(join([0, 1].map(i => put(turned([[0, -.34], [.34, .1], [.2, .1], [0, -.12]], 4), 0, i * .42, 0))), paint))
      this.add(this.beacon, false)
    }
    if (doc.control === 'slide' && doc.things.some(t => t.move === 'ball')) {
      const tone = doc.look.style === 'lcd' ? darken(doc.look.ground, .6) : doc.look.block, g = this.paddle = new T.Group()
      g.add(model(join([put(new T.CapsuleGeometry(.5, 1, 8, 20), 0, 0, 0, [0, 0, Q])]), surfaces.wear(lacquer, { tile: .6, tint: parseInt(mix(tone, '#ffffff', .2).slice(1), 16), clear: 1 })), model(join([-.3, .3].map(x => put(ring(.52, .07, 26, 8), x, 0, 0, [0, Q]))), this.rideParts.metal), new T.Mesh(put(slab(.5, .12, .2, .05), 0, .12, .46), kit.glow(0xffe7b0, 2)))
      this.add(g)
    }
  }

  // Liquid in a standing level: a body of water with a moving surface, darker the deeper it goes.
  private poolPaint() {
    const { storm, doc } = this, { sea } = weather(doc.look), tone = (hex: number) => ({ value: new T.Color(hex) })
    return new T.ShaderMaterial({
      uniforms: { ...storm.air, uDeep: tone(sea.deep), uShallow: tone(sea.shallow), uScatter: tone(sea.glow), uFoam: tone(sea.foam ?? 0xe9f3ff), uHot: { value: sea.hot ? 1 : 0 }, uWaves: { value: layers.water } }, transparent: true,
      vertexShader: `varying vec3 vAt, vN; varying float vUnder, vRim; uniform float uTime, uWaves;
        float rise(vec2 p){ return (sin(p.x * 1.7 + uTime * 1.9) * .05 + sin(p.x * 3.1 - uTime * 2.7 + p.y * 2.) * .032 + sin(p.x * 6.3 + uTime * 4.1 - p.y * 3.) * .014) * uWaves; }
        void main(){ vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.); float top = step(.01, position.y), open = step(instanceColor.r, .01); vec2 w = p.xz; float y = rise(w) - .1; p.y += top * open * y; vUnder = instanceColor.r * 20. + (.5 - position.y) - top * open * .0; vRim = open; vAt = p.xyz;
          vN = normal.y > .5 ? normalize(vec3(rise(w - vec2(.05, 0.)) - rise(w + vec2(.05, 0.)), .1, rise(w - vec2(0., .05)) - rise(w + vec2(0., .05)))) : normal; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `varying vec3 vAt, vN; varying float vUnder, vRim; uniform vec3 uDeep, uShallow, uScatter, uFoam; uniform float uHot, uWaves; ${airCode}
        void main(){ vec3 v = normalize(cameraPosition - vAt), n = normalize(vN); float t = uTime; vec2 small = texture(uRipple, vAt.xz * .4 + t * .05).xy + texture(uRipple, vec2(vAt.x, vAt.y) * .3 - t * .03).xy - 1.; n = normalize(n + vec3(small.x, 0., small.y) * .3 * uWaves);
          vec3 up = texture(uGlow, vec2(.5, .97)).rgb; float top = step(.5, n.y), shine = mix(.03, .6, pow(1. - max(dot(n, v), 0.), 3.)); vec3 mirror = textureLod(uSky, toUV(normalize(reflect(-v, n) + vec3(0., .2, 0.))), 1.).rgb * uSkyPower;
          float deep = clamp(vUnder * .42, 0., 1.), caustic = pow(texture(uStuff, vec2(vAt.x * .22 + sin(vAt.y * 2. + t) * .02, vAt.y * .22 - t * .03)).b, 1.5) * (1. - deep); vec3 c = mix(uShallow, uDeep, deep) * (up * 2.4 + .08) + uScatter * caustic * (.25 + up) * uWaves;
          float lip = vRim * smoothstep(.13, .03, abs(vUnder - .1)) * (1. - top), lace = texture(uStuff, vAt.xz * .33 + small * .1 + t * .01).b, foam = max(lip, top * vRim * smoothstep(.45, .9, lace + small.x)) * (.35 + .65 * uWaves);
          vec3 l = uLampAt - vAt; float q = dot(l, l); vec3 L = l / sqrt(q); c += uLampTint / (1. + q * .5) * (pow(max(dot(n, normalize(L + v)), 0.), 40.) * 3. + .12 * uShallow); c = mix(c, mirror, shine * .8 * mix(.4, 1., top)); c = mix(c, uFoam * (up * 2. + .1), foam * .9);
          if (uHot > 0.) { float seam = texture(uStuff, vec2(vAt.x + vAt.z, vAt.y) * .19 + vec2(t * .01, -t * .02)).b, heat = smoothstep(.1, .8, seam + lip * .8 + top * .2); c = mix(vec3(.16, .03, .015), mix(vec3(1.3, .24, .04), vec3(2.6, 1.3, .36), heat), .25 + .75 * heat); }
          gl_FragColor = vec4(haze(c, vAt), mix(.9, 1., max(uHot, max(deep, foam)))); }`,
    })
  }

  // The floor of a lying level, cut open where its rivers run, and the island it lies on.
  private ground({ image: wet }: { image: ImageData }) {
    const { doc, storm, eyes } = this, { w, h, look } = doc, crisp = look.style === 'pixel' || look.style === 'lcd', art = floorArt(doc, [...doc.map]), [canvas, c] = sheet(art.width, art.height), k = skin(look, false)
    c.drawImage(art, 0, 0)
    if (layers.water) {
      const [hole, o] = sheet(wet.width, wet.height), to = o.createImageData(wet.width, wet.height)
      for (let i = 0; i < wet.data.length; i += 4) to.data[i + 3] = Math.max(0, Math.min(1, (wet.data[i] / 255 - .47) * 14)) * 255
      o.putImageData(to, 0, 0)
      c.globalCompositeOperation = 'destination-out'
      c.drawImage(hole, 0, 0, canvas.width, canvas.height)
    }
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 8
    if (crisp) map.magFilter = T.NearestFilter
    const rough: [number, number] = look.style === 'neon' ? [.3, .14] : [.74, .16], paint = storm.surfaces.dress(map, { relief: 1.1, grain: [Math.round(w * 5), .22], pits: [Math.round(w * 2), .05], rough, size: [Math.min(2048, w * 64), Math.min(2048, h * 64)], alphaTest: .5, lit: look.style === 'neon' ? .5 : 0, pools: .4, soak: .7 }), plane = new T.Mesh(new T.PlaneGeometry(w, h).rotateX(-Q), paint)
    plane.position.set(w / 2, 0, h / 2)
    plane.receiveShadow = true
    this.add(plane)
    const earth = storm.surfaces.wear({ low: 0x8a8a8e, high: 0xe8e8ec, bumps: [6, .5], ridges: [5, .6], rough: [.86, .12], dirt: .5, seed: 261 }, { tile: 2.4, tint: parseInt(darken(k.floor, .34).slice(1), 16) }), roll = dice(31), rim: T.BufferGeometry[] = []
    // A rocky shore all the way round.
    for (const [long, turn, x, z] of [[w, 0, w / 2, h], [w, Math.PI, w / 2, 0], [h, Q, w, h / 2], [h, -Q, 0, h / 2]] as const) {
      rim.push(put(put(slab(long + .5, 1.6, .7, .2), 0, -.84, -.18), x, 0, z, [0, turn]))
      const n = Math.ceil(long / 1.15)
      for (let i = 0; i < n; i++) { const r = .32 + roll() * .42; rim.push(put(put(rock(70 + i % 9, 2, [r * 1.2, r * .8, r], 9, .1), (i + roll() * .6) / n * long - long / 2, -.4 - roll() * .16, .2 + roll() * .34), x, 0, z, [0, turn])) }
    }
    this.add(model(join(rim), earth))
    this.add(new T.Mesh(new T.PlaneGeometry(w, h).rotateX(-Q).translate(w / 2, -1.25, h / 2), earth))
    if (eyes) return void this.ruin()
    // Stacks of rock further out, where nothing in the game ever goes.
    const far: T.BufferGeometry[] = []
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + roll() * .2, r = Math.hypot(w, h) * .62 + 5 + roll() * 46, high = this.drive ? 3 + roll() * 11 : .8 + roll() * 2.4; far.push(put(rock(90 + i % 11, 3, [high * .6 + .8, high, high * .55 + .8], 14, .1), w / 2 + Math.cos(a) * r, high * .2 - .6, h / 2 + Math.sin(a) * r)) }
    this.add(model(join(far), earth))
  }

  // A crypt that lost its roof. Ribs of stone still cross overhead and let the storm in.
  private ruin() {
    const { doc, storm } = this, { w, h, look } = doc, paint = storm.surfaces.wear({ low: 0x86868e, high: 0xe4e4ec, groove: 0x3a3a44, grid: 'bricks', cells: [3, 2], gap: .05, deep: .5, bumps: [9, .3], rough: [.8, .14], dirt: .5, seed: 262 }, { tile: 1.4, tint: parseInt(lighten(look.block, .05).slice(1), 16) }), ribs: T.BufferGeometry[] = []
    for (let x = 1.5; x < w; x += 3) ribs.push(put(slab(.22, .2, h, .05), x, 1.78, h / 2))
    for (let z = 2.5; z < h; z += 4) ribs.push(put(slab(w, .16, .18, .05), w / 2, 1.8, z))
    this.add(model(join(ribs), paint))
  }

  // Behind a flat standing level: the sea to the horizon, and the painted hills of its world as real cut-outs in the mist.
  private horizon() {
    const { doc, storm } = this, { look } = doc, art = backdrop(look, !layers.sky)
    for (const [canvas, far, tall, slow] of [[art.far, 220, 116, .16], [art.near, 112, 54, .4]] as const) {
      const map = new T.CanvasTexture(canvas)
      map.colorSpace = T.SRGBColorSpace
      map.wrapS = T.MirroredRepeatWrapping
      map.repeat.x = 4
      if (art.crisp) map.magFilter = T.NearestFilter
      const mesh = new T.Mesh(new T.PlaneGeometry(tall * 8, tall), storm.surfaces.dress(map, { relief: 1, grain: [60, .2], rough: [.86, .1], size: [1024, 512], alphaTest: .4, soak: .3, lit: look.style === 'neon' ? .5 : 0 }))
      mesh.position.set(0, tall / 2 - 5, -far)
      this.scene.add(mesh)
      this.panels.push({ mesh, slow: slow / far * 6 })
    }
    this.eye.camera.position.set(0, 0, 0)
    if (this.framed) this.boardFrame()
  }
  private get framed() { return this.upright && !this.doc.side }
  // A board game gets a board: a smoked plate in a steel frame.
  private boardFrame() {
    const { w, h, look } = this.doc, { surfaces } = this.storm, pale = look.style === 'lcd' || look.style === 'ink', plate = pale ? surfaces.wear(paper, { tile: 3, tint: look.style === 'ink' ? 0xfffaf0 : 0xffffff, emissive: 0xffffff, glow: look.style === 'lcd' ? .5 : .12, soak: 0 }) : surfaces.plain({ color: new T.Color(darken(look.block, .8)), roughness: .24, metalness: .3, transparent: true, opacity: .7 }), frame: T.BufferGeometry[] = [], x = w / 2, y = -h / 2
    for (const s of [-1, 1]) { frame.push(put(slab(w + .7, .24, .7, .08), x, y + s * (h / 2 + .16), -.3), put(slab(.24, h + .7, .7, .08), x + s * (w / 2 + .16), y, -.3)); for (const t of [-1, 1]) { frame.push(put(slab(.62, .62, .84, .12), x + s * (w / 2 + .14), y + t * (h / 2 + .14), -.3)); for (const k of [-.12, .12]) frame.push(put(rod(.05, .06, 8), x + s * (w / 2 + .14) + k, y + t * (h / 2 + .14) + k, .14, [Q])) } }
    const back = new T.Mesh(new T.PlaneGeometry(w + .2, h + .2), plate)
    back.position.set(x, y, -.75)
    back.receiveShadow = true
    this.add(back, false)
    this.add(model(join(frame), surfaces.wear(iron, { tile: 1.2, tint: parseInt(lighten(look.block, .5).slice(1), 16) })))
  }
  // A standing level in full perspective keeps its painted hills too, close behind the track.
  private shoreline() {
    const { doc, storm, scene } = this, art = backdrop(doc.look, !layers.sky)
    storm.tide = -doc.h - 3.2
    for (const [canvas, z, high, lift, slow] of [[art.far, -70, 62, 8, .0016], [art.near, -24, 30, -1, .0046]] as const) {
      const map = new T.CanvasTexture(canvas)
      map.colorSpace = T.SRGBColorSpace
      map.wrapS = T.MirroredRepeatWrapping
      map.repeat.x = 4
      const mesh = new T.Mesh(new T.PlaneGeometry(high * 8, high), storm.surfaces.dress(map, { relief: 1, grain: [60, .2], rough: [.86, .1], size: [1024, 512], alphaTest: .4, soak: .3 }))
      mesh.position.set(0, lift - doc.h * .5, z)
      scene.add(mesh)
      this.panels.push({ mesh, slow })
    }
  }

  private hands() {
    const { look, hero } = this.doc, { surfaces } = this.storm, steel = surfaces.wear(iron, { tile: .4 }), grip = surfaces.wear(wood, { tile: .3 }), bright = this.kit.glow(parseInt(lighten(look.block, .3).slice(1), 16), 2), shell = surfaces.wear(lacquer, { tile: .3, tint: parseInt(lighten(look.block, .2).slice(1), 16), clear: .7 })
    if (hero.power === 'slash') {
      this.gun.add(model(join([put(slab(.035, .66, .1, .012), 0, .45, 0), put(slab(.042, .6, .03, .01), 0, .43, 0), put(turned([[.0, .0], [.05, .0], [.035, .12], [0, .16]], 4), 0, .76, 0, [0, .78, 0], [.5, 1, 1])]), steel), model(join([put(slab(.07, .045, .3, .02), 0, .1, 0), put(ball(.045, 12), 0, -.13, 0), ...[-1, 1].map(s => put(ball(.035, 10), 0, .1, s * .15))]), shell), model(join([put(rod(.03, .2, 10), 0, 0, 0), ...[0, 1, 2, 3].map(i => put(ring(.032, .008, 12, 5), 0, -.07 + i * .045, 0, [Q]))]), grip))
      this.gun.rotation.set(-.5, 0, -.35)
    } else if (hero.power !== 'none') {
      this.gun.scale.setScalar(.72)
      this.gun.add(model(join([put(slab(.13, .15, .46, .03, 3), 0, 0, .02), put(rod(.034, .4, 14), 0, .03, -.38, [Q]), put(slab(.085, .22, .11, .025), 0, -.15, .14, [-.2]), put(ring(.05, .008, 16, 6), 0, -.09, .04, [0, Q]), ...[0, 1, 2, 3].map(i => put(ring(.045, .008, 16, 6), 0, .03, -.3 - i * .06)), put(slab(.03, .04, .06, .01), 0, .12, .16)]), steel), model(join([put(slab(.15, .045, .32, .018), 0, .085, .02), ...[-1, 1].map(s => put(slab(.012, .08, .3, .005), s * .068, 0, -.02))]), shell), new T.Mesh(join([put(ring(.036, .01, 18, 7), 0, .03, -.58), ...[-1, 1].map(s => put(slab(.01, .016, .22, .004), s * .074, .03, -.02)), put(slab(.02, .02, .02, .006), 0, .15, .16)]), bright), model(join([cable([[.05, -.06, .16], [.1, -.05, .0], [.07, .0, -.2]], .009)]), grip))
    }
    this.camera.add(this.gun)
    this.scene.add(this.camera)
  }

  resize() {
    const { clientWidth, clientHeight } = this.canvas, w = this.w = Math.max(1, clientWidth), h = this.h = Math.max(1, clientHeight)
    Object.assign(this.framing, { w, h })
    this.storm.resize(w, h, Math.min(devicePixelRatio || 1, 1.8, Math.sqrt(2_600_000 / (w * h))))
    this.camera.aspect = w / h
    this.eye.aim(w, h, h / .9, h * .6)
    this.overlay.width = w * Math.min(2, devicePixelRatio || 1)
    this.overlay.height = h * Math.min(2, devicePixelRatio || 1)
  }

  dispose() {
    this.scene.traverse(node => {
      const mesh = node as T.Mesh
      mesh.geometry?.dispose()
      for (const m of [mesh.material].flat()) if (m) { (m as T.MeshBasicMaterial).map?.dispose(); m.dispose() }
    })
    for (const { body, tyre, rim } of this.parts.values()) { tyre.dispose(); rim.dispose(); Object.values(body).forEach(g => g.dispose()) }
    if (this.logs) Object.values(this.logs).forEach(g => g.dispose())
    this.storm.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.overlay.remove()
  }

  // Lays out the tiles. Only done again when the level changes or an endless one has moved on.
  private stack(world: World) {
    const { doc, upright, eyes, flat, kit, deep } = this, { look, w, h, loop } = doc, low = upright && flat && doc.side ? Math.ceil(this.framing.toWorld(0, this.h)[1]) + 1 : 0, cx = Math.floor(world.hero.x), edge = upright && doc.side && !loop && flat ? 14 : 0, key = `${loop ? cx : 0}|${world.version}|${low}`
    if (key === this.built && world === this.shown) return
    this.built = key
    this.shown = world
    const neon = look.style === 'neon', x0 = loop ? cx - 14 : -edge, x1 = loop ? cx + 34 : w + edge, y1 = doc.side ? Math.max(h + 5, Math.min(h + 24, low)) : h, z0 = upright ? .5 - deep / 2 : 0, wallHigh = flat ? .5 : 1
    for (const k of ['body', 'walls', 'cap', 'fringe', 'crate', 'plank', 'spikes', 'spring', 'ice', 'lock', 'ladder', 'decor', 'pool', 'tube', 'tube2']) if (this.crowds[k]) this.crowds[k].count = 0
    const tile = (x: number, y: number) => { const t = world.tile(loop ? x : Math.max(0, Math.min(w - 1, x)), Math.min(h - 1, y)); return (y >= h || (!loop && (x < 0 || x >= w))) && !'#=i~'.includes(t) ? '.' : t }, solid = (x: number, y: number) => '#='.includes(tile(x, y))
    const shade = new T.Color()
    for (let y = 0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const t = tile(x, y)
      if (t === '.') continue
      shade.setScalar(t === '#' && upright ? 1 : .92 + ((x * 31 + y * 17) % 7) * .025)
      if (upright) {
        const cy = -y - .5, mx = x + .5
        if (t === '#' || t === '=') {
          // Ground gets darker the deeper it lies under the open air.
          let under = 0
          while (under < 5 && solid(x, y - 1 - under)) under++
          this.stamp(t === '#' ? 'body' : 'walls', mx, cy, z0, 1, 1, deep, undefined, this.c.copy(shade).multiplyScalar(t === '#' ? 1 - under * .11 : 1))
          if (!solid(x, y - 1) && !neon) { const wide = (solid(x - 1, y) && !solid(x - 1, y - 1) ? 0 : 1) + (solid(x + 1, y) && !solid(x + 1, y - 1) ? 0 : 1), shift = ((solid(x + 1, y) && !solid(x + 1, y - 1) ? 0 : 1) - (solid(x - 1, y) && !solid(x - 1, y - 1) ? 0 : 1)) * kit.cap.over / 2; if (t === '#') { this.stamp('cap', mx + shift, -y - kit.cap.lift / 2 + .02, z0, 1 + wide * kit.cap.over / 2 + .015, kit.cap.lift, deep + kit.cap.over * 2); this.stamp('fringe', mx, -y, .02 + kit.cap.over) } }
          if (neon) for (const [dx, dy, sx, sy, ox, oy] of [[0, -1, 1, .06, 0, .47], [0, 1, 1, .06, 0, -.47], [-1, 0, .06, 1, -.47, 0], [1, 0, .06, 1, .47, 0]]) if (!solid(x + dx, y + dy)) this.stamp(t === '#' ? 'tube2' : 'tube', mx + ox, cy + oy, .52, sx, sy, .06)
        } else if (t === '~') { let under = 0; while (under < 6 && tile(x, y - 1 - under) === '~') under++; this.stamp('pool', mx, cy, z0, 1, 1, 1, undefined, this.c.setRGB(under / 20, 0, 0)) }
        else if (t === 'b') this.stamp('crate', mx, cy, 0, 1, 1, 1, undefined, shade)
        else if (t === '-') this.stamp('plank', mx, -y - .02, z0)
        else if (t === '^') this.stamp('spikes', mx, -y - 1, 0)
        else if (t === 'o') this.stamp('spring', mx, -y - 1, .1)
        else if (t === 'i') this.stamp('ice', mx, cy, z0)
        else if (t === 'l') this.stamp('lock', mx, cy, 0)
        else if (t === 'h') this.stamp('ladder', mx, cy, .34)
        else if (t === '*') { const s = (.8 + ((x * 7 + y * 3) % 5) * .1) * .86; this.stamp('decor', mx, -y - 1, -.55, s, s, s, this.q.setFromEuler(this.e.set(0, ((x * 5 + y * 11) % 7) * .5 - 1.4, 0))) }
      } else {
        const mx = x + .5, mz = y + .5, tall = (heights[t] ?? 0) * (eyes && solid(x, y) ? 1.7 / heights[t] : wallHigh)
        if (t === '#' || t === '=') {
          this.stamp('walls', mx, tall / 2, mz, 1, tall, 1, undefined, shade)
          if (!neon) this.stamp('cap', mx, tall + .02, mz, 1.05, .12, 1.05)
          if (neon) for (const [dx, dy, sx, sz, ox, oz] of [[0, -1, 1, .06, 0, -.47], [0, 1, 1, .06, 0, .47], [-1, 0, .06, 1, -.47, 0], [1, 0, .06, 1, .47, 0]]) if (!solid(x + dx, y + dy)) this.stamp('tube', mx + ox, tall + .01, mz + oz, sx, .06, sz)
        } else if (t === 'b') this.stamp('crate', mx, tall / 2, mz, 1, tall / .9, 1, undefined, shade)
        else if (t === 'l') this.stamp('lock', mx, tall / 2, mz, 1, tall, 1)
        else if (t === '^') this.stamp('spikes', mx, 0, mz, 1, flat ? .7 : .9, 1)
        else if (t === 'o') this.stamp('spring', mx, 0, mz, .9, .7, .9)
        else if (t === '*') { const s = (.8 + ((x * 7 + y * 3) % 5) * .1) * (flat ? .74 : 1); this.stamp('decor', mx, 0, mz, s, s, s, this.q.setFromEuler(this.e.set(0, (x * 5 + y * 11) % 7, 0))) }
      }
    }
    this.flush()
  }
  private flush(keys = Object.keys(this.crowds)) { for (const k of keys) { const o = this.crowds[k]; o.instanceMatrix.needsUpdate = true; o.instanceColor!.needsUpdate = true } }

  // Every character is modelled once from its picture, and the whole cast shares it.
  private figure(art: string): Figure | null {
    const { look, pixels } = this.doc, known = this.figures.get(art)
    if (known) return known
    const made = sprite(art, look.style, look.ground, pixels)
    if (!made) return null
    const { surfaces } = this.storm, neon = look.style === 'neon', cardy = look.style === 'paper'
    let shape: T.BufferGeometry, paint: T.Material
    if (made.crisp) { shape = cubes(made.image); paint = surfaces.wear(vinyl, { tile: .5, vertexColors: true, relief: .4, soak: .25, front: this.flat && !this.upright }) }
    else {
      const map = new T.CanvasTexture(made.image)
      map.colorSpace = T.SRGBColorSpace
      map.anisotropy = 4
      shape = puff(made.image, cardy ? .07 : art === 'coin' ? .2 : .36, cardy)
      paint = surfaces.dress(map, { relief: cardy ? .3 : .8, grain: cardy ? [60, .3] : [24, .05], pits: [30, .02], rough: cardy ? [.95, .04] : neon ? [.4, .1] : [.74, .08], clear: cardy || this.flat ? 0 : .22, size: [256, 256], repeat: false, alphaTest: .45, soak: .12, tint: this.flat ? 0xb4b4b4 : 0xd8d8d8, lit: neon ? 1.1 : this.flat ? .52 : .34, front: this.flat && !this.upright })
    }
    const mesh = crowd(shape, paint, 64)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.setColorAt(0, this.c.setRGB(1, 1, 1))
    const f: Figure = { mesh: this.add(mesh, false), paint, pad: made.pad, left: made.left, tint: made.tint }
    this.figures.set(art, f)
    return f
  }

  // Puts one of the cast on stage, facing the camera the way its picture always did.
  private pose(b: Body, art: string, { turn = 0, angle = 0, sx = 1, sy = 1, lift = 0, flash, dim = 1, size = b.size, upright }: Pose = {}) {
    const f = this.figure(art)
    if (!f) return
    let { mesh } = f
    if (mesh.count >= mesh.instanceMatrix.count) { const more = crowd(mesh.geometry, f.paint, mesh.count * 2), n = mesh.count; for (let i = 0; i < n; i++) { mesh.getMatrixAt(i, this.m); more.setMatrixAt(i, this.m); mesh.getColorAt(i, this.c); more.setColorAt(i, this.c) } more.count = n; this.scene.remove(mesh); mesh.dispose(); f.mesh = mesh = this.add(more, false) }
    const way = this.way(b.id), flip = f.left ? b.dir > 0 : /^p\d/.test(art) && b.dir < 0, goal = flip ? Math.PI : 0
    way.turn += (goal - way.turn) * .3
    const full = size * (1 + 2 * f.pad), at = this.at(b.x, b.y, lift, this.spot), paint = this.c.setScalar(flash ? 3.4 : dim)
    if (!this.flat && !this.upright) at.addScaledVector(this.up, full * sy * .46)
    this.q.copy(this.face)
    if (upright !== undefined) this.q.setFromEuler(this.e.set(0, upright, 0))
    if (angle) this.q.multiply(q2.setFromAxisAngle(AHEAD, -angle))
    this.q.multiply(q2.setFromAxisAngle(ABOVE, way.turn + turn))
    mesh.setMatrixAt(mesh.count, this.m.compose(at, this.q, this.s.set(full * sx, full * sy, full * Math.min(1.1, Math.abs(sx)))))
    mesh.setColorAt(mesh.count++, paint)
  }
  private way(id: number) { let w = this.ways.get(id); if (!w) this.ways.set(id, w = { turn: NaN, seen: this.time }); if (Number.isNaN(w.turn)) w.turn = 0; return w }
  private blob(b: Body, lift = 0) {
    if (this.upright) return
    const size = b.size * .84 * Math.max(.4, 1 - lift * .4)
    this.stamp('blob', b.x, this.eyes ? .08 : .03, b.y + (this.flat ? b.hh * .8 : 0), size, 1, size * (this.flat ? .7 : 1))
  }

  // Karts, cars and log rafts turn with their driver, so each one stands on its own.
  private ride(b: Body, art: string, angle: number, { car, log }: { car?: boolean; log?: boolean }) {
    let r = this.rides.get(b.id)
    const tint = this.figure(art)?.tint ?? '#51dffb', { surfaces } = this.storm
    if (!r) {
      const root = new T.Group(), wheels: T.Object3D[] = []
      const painted = (key: string, make: () => T.Material) => { let paint = this.paints.get(key); if (!paint) this.paints.set(key, paint = make()); return paint }
      if (log) { const g = this.logs ??= raft(); root.add(model(g.bark, painted(`bark ${tint}`, () => surfaces.wear(wood, { tile: .6, tint: parseInt(lighten(tint, .3).slice(1), 16) }))), model(g.ends, painted('ends', () => surfaces.wear(wood, { tile: .5, tint: 0xffe2b4 }))), model(g.rope, this.rideParts.tyre)) }
      else {
        const key = car ? 'car' : 'kart'
        let parts = this.parts.get(key)
        if (!parts) this.parts.set(key, parts = vehicle(!!car))
        const paint = painted(tint, () => surfaces.wear(lacquer, { tile: .7, tint: parseInt(tint.startsWith('#') ? mix(tint, '#ffffff', .08).slice(1) : 'ffffff', 16), clear: 1 }))
        for (const [k, g] of Object.entries(parts.body) as [Part, T.BufferGeometry][]) root.add(model(g, k === 'paint' ? paint : this.rideParts[k], k !== 'lamp' && k !== 'rear'))
        for (const [x, y, z] of parts.wheels) { const wheel = new T.Group(); wheel.add(model(parts.tyre, this.rideParts.tyre), model(parts.rim, this.rideParts.metal)); wheel.position.set(x, y, z); root.add(wheel); wheels.push(wheel) }
      }
      this.rides.set(b.id, r = { root: this.add(root), wheels })
    }
    r.root.visible = true
    this.at(b.x, b.y, 0, r.root.position)
    r.root.rotation.y = -angle
    r.root.scale.setScalar(b.size)
    const speed = Math.hypot(b.vx, b.vy)
    for (const wheel of r.wheels) wheel.rotation.z -= speed * .09
    return r
  }

  burst(m: Moment) {
    announce(this.popups, m)
    const base = this.at(m.x, m.y, this.upright || this.flat ? 0 : .5, new T.Vector3()), spray = (n: number, colours: number[], speed: number, size = .12, life = .6, pull = 11) => {
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = speed * (.4 + Math.random() * .7); this.chips.push({ x: base.x, y: base.y, z: base.z + .2, vx: Math.cos(a) * v, vy: this.upright ? Math.sin(a) * v + 1.5 : v * (.5 + Math.random() * .7), vz: Math.sin(a) * v * (this.upright ? .25 : 1), life, max: life, size: size * (.6 + Math.random() * .8), pull, colour: new T.Color(colours[i % colours.length]) }) }
    }
    switch (m.kind) {
      case 'jump': case 'step': spray(5, [0xffffff], 1.6, .09, .3, 0); this.squash = m.kind === 'jump' ? 1.25 : .8; break
      case 'land': spray(7, [0xffffff], 2, .1, .35, 0); this.squash = .72; break
      case 'collect': case 'key': case 'heal': case 'gate': case 'lap': spray(12, [0xffe27a, 0xffffff, 0xffca29], 3.6, .11); break
      case 'zap': spray(18, [0xffffff, 0xff8f5a, 0xffd35c, 0xff5f8f], 5, .14); this.shake = Math.max(this.shake, .15); break
      case 'hit': spray(6, [0xffffff, 0xffd35c], 3, .08, .35); break
      case 'break': spray(14, [0xc98f52, 0x8a5a34, 0xffd9a0], 4.4, .18); break
      case 'boom': spray(40, [0xffdf7a, 0xff8a3c, 0xff4d4d, 0x5a5468], 7.5, .28, .8); this.shake = .6; break
      case 'hurt': spray(14, [0xff4d6d, 0xffffff], 4.6, .13); this.shake = .5; break
      case 'shoot': this.kick = 1; break
      case 'slash': this.kick = 1.6; break
      case 'fast': spray(10, [0xffe27a, 0xff9f1c], 3.8, .12); break
      case 'portal': case 'turn': spray(18, [0xa58bff, 0x6fd6ff, 0xffffff], 4.4, .13, .6, 0); break
      case 'open': case 'flip': spray(8, [0xffd25a, 0xffffff], 3.4, .14); break
      case 'bounce': spray(5, [0xffffff], 2, .08, .3); if (!m.n) this.squash = 1.3; break
      case 'launch': spray(8, [0xffffff], 3.4, .12, .35, 0); break
      case 'shake': this.shake = .7; break
      case 'lose': this.shake = .5; break
      case 'win': for (let i = 0; i < 110; i++) { const p = this.look; this.chips.push({ x: p.x + (Math.random() - .5) * 14, y: p.y + 4 + Math.random() * 5, z: p.z + (Math.random() - .5) * (this.upright ? 2 : 10), vx: (Math.random() - .5) * 2, vy: -1, vz: (Math.random() - .5) * 2, life: 2.8, max: 2.8, size: .16, pull: 2.2, colour: new T.Color(confetti[i % 5]) }) } break
    }
    if (this.chips.length > 300) this.chips.splice(0, this.chips.length - 300)
  }

  private film(world: World, dt: number) {
    const { doc, camera, framing, flat, storm } = this, h = world.hero, tall = this.h > this.w, k = this.settled ? 1 - Math.exp(-dt * 6) : 1
    storm.runUp = 0
    if (this.flat) {
      // A long lens from far away, tilted just enough to show the tops of things. The picture is stretched back, so a tile is exactly as big as ever.
      framing.follow(world, dt)
      const high = this.h / framing.scale, tip = this.upright ? .15 : 1.1, tan = Math.tan(1.7 * Math.PI / 180), stretch = 1 / (this.upright ? Math.cos(tip) : Math.sin(tip)), far = high / 2 / tan
      camera.fov = 3.4
      camera.near = Math.max(1, far - 60)
      camera.far = far + 700
      this.at(framing.x, framing.y, 0, this.look)
      camera.position.set(this.look.x, this.look.y + Math.sin(tip) * far, this.look.z + Math.cos(tip) * far)
      camera.lookAt(this.look)
      camera.updateProjectionMatrix()
      camera.projectionMatrix.elements[5] *= stretch
      camera.projectionMatrix.elements[9] *= stretch
      storm.runUp = far - 16
      // Worth a metre and a half towards the lens.
      if (!this.upright) this.storm.air.uFront.value = 3 * camera.near * camera.far / ((camera.far - camera.near) * far * far)
    } else {
      const { insets = { top: 0, bottom: 0 } } = this.options, fixed = doc.control === 'slide' || doc.control === 'tap' || (doc.control === 'aim' && doc.w * doc.h < 900), eye = this.p
      camera.near = .05
      camera.far = 1200
      camera.fov = this.eyes ? tall ? 82 : 70 : this.drive ? tall ? 70 : 58 : 42
      if (this.eyes) {
        const step = Math.hypot(h.vx, h.vy) > .6 && !this.drive ? Math.sin(this.time * 11) * .035 : 0
        eye.set(h.x, (this.drive ? .85 : .82) + step, h.y)
        this.look.set(h.x + Math.cos(h.angle), eye.y - (this.drive ? .12 : .03), h.y + Math.sin(h.angle))
      } else if (this.drive) {
        this.yaw = this.settled ? this.yaw + wrapAngle(h.angle - this.yaw) * (1 - Math.exp(-dt * 5)) : h.angle
        const back = tall ? 5.4 : 4.7
        camera.fov += Math.min(1, Math.hypot(h.vx, h.vy) / 16) * 12
        eye.set(h.x - Math.cos(this.yaw) * back, tall ? 3.3 : 2.5, h.y - Math.sin(this.yaw) * back)
        this.look.set(h.x + Math.cos(this.yaw) * 3.5, .5, h.y + Math.sin(this.yaw) * 3.5)
      } else {
        const half = Math.tan(camera.fov * Math.PI / 360), pitch = doc.side ? .1 : doc.control === 'step' ? .92 : 1.02, goal = new T.Vector3()
        let far = (doc.side ? tall ? 21 : 14.5 : tall ? 19 : 15.5) * (this.options.still ? .74 : 1)
        if (fixed) {
          const usable = Math.max(.5, (this.h - insets.top - insets.bottom) / this.h), across = doc.w / 2 / (half * camera.aspect), down = (doc.side ? doc.h : doc.h * Math.sin(pitch) + 1.5) / 2 / half / usable
          far = Math.max(across, down) * 1.04 + (doc.side ? 1 : doc.h * .22)
          this.at(doc.w / 2, doc.h / 2 + (insets.bottom - insets.top) / this.h * doc.h * .5, 0, goal)
        } else {
          const boss = doc.loop || this.options.still ? null : world.boss
          // Step back until the boss fits in the picture too.
          if (boss) { far = Math.min(far * 1.9, Math.max(far, (Math.abs(boss.y - h.y) + boss.size + 5) / 2 / half, (Math.abs(boss.x - h.x) + boss.size + 5) / 2 / half / camera.aspect)); this.far += (far - this.far) * k } else this.far += (far - this.far) * k
          far = this.settled ? this.far : this.far = far
          const lead = boss ? (boss.x - h.x) / 2 : doc.loop || doc.control === 'dash' ? (tall ? 2.6 : 5) : doc.side ? h.dir * 1.4 : h.vx * .2, clampTo = (n: number, size: number, m: number) => Math.max(Math.min(m, size / 2), Math.min(Math.max(size - m, size / 2), n))
          const gx = doc.loop ? h.x + lead : clampTo(h.x + lead, doc.w, tall ? 4.6 : doc.side ? 9 : 8), gy = doc.side ? clampTo(h.y - .8, doc.h + 1 + insets.bottom / this.h * 2 * half * far, half * far * .9) : clampTo(h.y + h.vy * .15 - (doc.control === 'step' ? 1.6 : 0), doc.h, 5)
          this.at(gx, gy, 0, goal)
        }
        if (this.settled) this.look.lerp(goal, doc.loop ? 1 - Math.exp(-dt * 24) : k)
        else this.look.copy(goal)
        const yaw = doc.control === 'step' ? -.13 : doc.side ? -.1 : 0
        eye.set(this.look.x + Math.sin(yaw) * Math.cos(pitch) * far, this.look.y + Math.sin(pitch) * far, this.look.z + Math.cos(yaw) * Math.cos(pitch) * far)
      }
      camera.position.copy(eye)
      if (this.shake > 0 && this.options.motion !== false) { camera.position.x += Math.sin(this.time * 71) * this.shake * .12; camera.position.y += Math.cos(this.time * 83) * this.shake * .1 }
      camera.lookAt(this.look)
      camera.updateProjectionMatrix()
    }
    if (this.flat && this.shake > 0 && this.options.motion !== false) { camera.projectionMatrix.elements[8] += Math.sin(this.time * 71) * this.shake * 34 / this.w; camera.projectionMatrix.elements[9] += Math.cos(this.time * 83) * this.shake * 26 / this.h }
    this.settled = true
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
    camera.getWorldQuaternion(this.face)
    this.up.set(0, 1, 0).applyQuaternion(this.face)
    const reach = this.flat ? Math.min(24, this.h / framing.scale * Math.max(.6, this.w / this.h) * .6 + 2) : this.drive || this.eyes ? 17 : 15, box = this.sun.shadow.camera
    if (Math.abs(box.right - reach) > 1) { Object.assign(box, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 90 }); box.updateProjectionMatrix() }
    this.sun.target.position.copy(this.look)
    this.sun.position.copy(this.look).add(this.p.set(this.upright ? -9 : -12, 26, this.upright ? 21 : 9))
    if (this.upright && !this.flat) for (const { mesh, slow } of this.panels) { mesh.position.x = this.look.x; mesh.material.map!.offset.x = this.look.x * slow }
    else for (const { mesh, slow } of this.panels) mesh.material.map!.offset.x = this.look.x * slow * .1
    // The lantern floats after the hero, or hangs over a board that has none.
    const own = this.lantern.children[0], slow = 1 - Math.exp(-dt * 15), still = this.framed || doc.control === 'tap'
    if (this.eyes) { own.position.set(-.3 * Math.min(1, camera.aspect), -.2 + Math.sin(this.time * 3) * .006, -.62).applyMatrix4(camera.matrixWorld); own.quaternion.copy(this.face); this.storm.lamp.position.set(h.x + Math.cos(h.angle) * .3, 1.02, h.y + Math.sin(h.angle) * .3) }
    else if (this.drive) { own.visible = false; this.storm.lamp.position.set(h.x + Math.cos(h.angle) * 1.7, 1.15, h.y + Math.sin(h.angle) * 1.7) }
    else {
      if (still) this.at(doc.w - .2, .2, 0, this.p)
      else { this.at(h.x - h.dir * .78, h.y - (this.upright ? .82 : .1), this.upright ? 0 : 1.15, this.p); if (this.upright) this.p.z = .75 }
      this.p.y += Math.sin(this.time * 2.4) * .06
      if (still) this.p.z += 1
      own.position.lerp(this.p, Math.abs(own.position.x - this.p.x) > 6 ? 1 : slow)
      own.rotation.z = Math.sin(this.time * 1.9) * .1
      this.storm.lamp.position.copy(own.position)
      this.halo?.position.set(own.position.x, own.position.y, -.05)
      if (this.upright) { this.storm.lamp.position.z += 1.5; this.storm.lamp.position.y += .5 } else this.storm.lamp.position.y += 1.2
    }
    this.storm.lampLevel = world.dark ? (this.eyes ? 4.6 : 20) : still ? doc.look.style === 'ink' || doc.look.style === 'lcd' ? 12 : 30 : this.drive ? 15 : this.upright ? this.dim ? 30 : 17 : 7
    this.sun.intensity = world.dark ? flat ? 1.5 : .22 : layers.sky ? this.sunny : 2.2
  }

  frame(world: World, dt: number) {
    const { doc, camera, flat, upright, storm } = this, h = world.hero, board = flat || upright
    this.time += dt
    this.shake = Math.max(0, this.shake - dt * 1.7)
    this.kick = Math.max(0, this.kick - dt * 7)
    this.squash += (1 - this.squash) * Math.min(1, dt * 11)
    this.film(world, dt)
    this.stack(world)
    for (const f of this.figures.values()) f.mesh.count = 0
    const live = ['blob', 'orb', 'chip', 'puff', 'leaf', 'hole'].filter(k => this.crowds[k])
    for (const k of live) this.crowds[k].count = 0
    for (const r of this.rides.values()) r.root.visible = false

    const target = doc.goal.win === 'laps' && world.gates.length ? world.gates[world.gate % world.gates.length] : null
    for (const a of world.actors) this.actor(world, a, a === target)
    this.beacon.visible = !!target
    if (target) { this.at(target.x, target.y, .14, this.beacon.position); this.beacon.children[0].scale.setScalar(1 + Math.sin(this.time * 6) * .07); this.beacon.children[1].position.y = 2.1 + Math.sin(this.time * 5) * .2; this.beacon.children[1].rotation.y = this.time * 2 }
    for (const s of world.shots) {
      if (s.kind === FOESHOT) { const p = this.at(s.x, s.y, board ? 0 : .6, this.spot); this.stamp('orb', p.x, p.y, p.z + (flat && !upright ? .5 : .2), 1 + Math.sin(this.time * 20 + s.id) * .12) }
      else if (s.kind === BOMB) this.pose(s, 'bomb', { size: flat ? .85 + Math.sin(s.age * .3) * .08 : s.size, flash: s.age > 40 && s.age % 14 < 4 })
      else if (!this.eyes || Math.hypot(s.x - h.x, s.y - h.y) > 1.7) this.pose(s, doc.hero.shot, { size: flat ? .6 : s.size, lift: board ? 0 : .42, angle: pointing.has(doc.hero.shot) ? s.angle + Math.PI / 4 : s.age * .25, turn: this.time * 5 })
    }
    if (!h.hidden && !this.eyes) this.hero(world)
    for (const [id, r] of this.rides) if (!r.root.visible) { this.scene.remove(r.root); this.rides.delete(id) }
    if (this.ways.size > 600) this.ways.clear()
    for (const f of this.figures.values()) { f.mesh.instanceMatrix.needsUpdate = true; f.mesh.instanceColor!.needsUpdate = true }
    if (this.gun.children.length) {
      const sway = Math.hypot(h.vx, h.vy) > .6 ? Math.sin(this.time * 11) : 0
      this.gun.position.set(Math.min(.27, .27 * camera.aspect * 1.15) + sway * .008, -.24 + Math.abs(sway) * .012 - this.kick * .02, -.56 + this.kick * .1)
      if (doc.hero.power === 'slash') this.gun.rotation.set(-.5 - this.kick * .9, this.kick * .5, -.35 + this.kick * .9)
      else this.gun.rotation.x = this.kick * .16
    }
    this.chip(dt)
    this.drift(dt)
    this.flush(live)

    // In the dark only the lantern tells you where things are.
    storm.air.uSkyPower.value = layers.sky * (world.dark ? flat ? 1.7 : .3 : 1)
    storm.finish.dot = this.framing.scale * this.renderer.getPixelRatio() / (doc.look.style === 'ink' ? 9 : 16)
    const back = flat && upright
    this.eye.camera.updateMatrixWorld()
    if (back) storm.sky.dome.position.copy(this.eye.camera.position)
    storm.frame(dt, this.look, back ? this.eye.camera : camera, undefined, back || flat ? this.look : undefined, camera)
    storm.render(back ? this.eye.camera : camera, back ? camera : undefined)
    this.draw(world, dt)
    if (!this.options.still) storm.pace.sample(dt)
  }

  private actor(world: World, a: Body, target: boolean) {
    const t = world.thing(a), { doc, flat, upright } = this, h = world.hero, side = doc.side
    if (!t || a.dead) { this.ways.delete(a.id); return }
    if (a.hidden) { this.ways.delete(a.id); if (t.move === 'pop') this.hole(a); return }
    if (Math.abs(a.x - h.x) > 42 || Math.abs(a.y - h.y) > 42) return
    const fresh = !this.ways.has(a.id), way = this.way(a.id), prize = prizes.has(t.touch), coin = t.art === 'coin'
    if (fresh) way.seen = this.time - (a.age < 4 && world.tick > 5 ? 0 : 1)
    if (t.move === 'pop') this.hole(a)
    if (flat || upright) {
      const since = this.time - way.seen, grow = since < .22 ? Math.sin(Math.min(1, since / .22) * 1.9) * 1.06 : 1, clock = this.time * 3.4 + a.id
      let angle = 0, sx = 1, sy = 1, lift = side && a.ground !== undefined && !t.float && !prize ? -(a.hh - a.size / 2) : 0, turn = 0
      if (prize) { lift -= Math.sin(clock) * .06; turn = coin ? clock * 1.2 : Math.sin(clock * .6) * .5; if (!coin) angle = Math.sin(clock * .7) * .09 }
      else if (t.art === 'portal' || t.art === 'gear') angle = this.time * 2
      else if (a.vx || a.vy) { const speed = Math.min(1, Math.hypot(a.vx, a.vy) / 4); sy = 1 + Math.sin(this.time * 13 + a.id) * .06 * speed; sx = 2 - sy; angle = Math.sin(this.time * 9 + a.id) * .06 * speed }
      if (t.move === 'ball') { angle = this.time * 6; turn = this.time * 4 }
      if (!prize) this.blob(a)
      if (t.touch === 'carry' && !side) return void this.ride(a, t.art, 0, { log: true })
      if (t.move === 'race') { this.ride(a, t.art, a.angle, { car: vehicles.has(t.art) }); if (vehicles.has(t.art)) return; lift += .2 }
      const size = a.size * grow * (t.move === 'race' ? .78 : 1)
      // The picture already shows a boss this big. As a model it also has to turn to face you.
      this.pose(a, t.art, { size, angle, sx, sy, lift: upright ? lift : lift * .5, turn: turn || (prize ? 0 : Math.sin(this.time * 1.3 + a.id) * .14), flash: a.hit > 0, dim: world.frozen > 0 && !prize ? .7 : doc.goal.win === 'laps' && t.touch === 'gate' && !target ? .5 : 1 })
      return
    }
    const clock = this.time * 3 + a.id, wobble = a.vx || a.vy ? Math.sin(this.time * 12 + a.id) * .06 : 0, floats = prize && t.touch !== 'win', lift = floats ? .16 + Math.sin(clock) * .07 : t.float ? .4 + Math.sin(clock) * .1 : 0, raced = t.move === 'race', log = t.touch === 'carry', car = doc.control === 'step' && vehicles.has(t.art)
    this.blob(a, lift)
    if (raced || log || car) { this.ride(a, t.art, raced ? a.angle : a.dir > 0 ? 0 : Math.PI, { car: vehicles.has(t.art), log }); if (log || vehicles.has(t.art)) return }
    this.pose(a, t.art, { size: a.size * (this.eyes ? prize ? .72 : 1.1 : 1.12) * (raced ? .8 : 1), lift: raced ? .3 : lift, turn: coin ? clock * .8 : floats ? Math.sin(clock * .5) * .6 : Math.sin(this.time * 1.4 + a.id) * .16, sx: 1 - wobble, sy: 1 + wobble, flash: a.hit > 0 })
  }
  private hole(a: Body) { const p = this.at(a.x, a.y + a.size * .32, .03, this.spot); if (this.upright) this.stamp('hole', p.x, p.y, -.62, a.size * 1.02, a.size * .42, a.size); else this.stamp('hole', p.x, .03, p.z, a.size * 1.02, a.size * .6, a.size, this.q.setFromEuler(this.e.set(-Q, 0, 0))) }

  private hero(world: World) {
    const { doc, flat, upright } = this, h = world.hero, { control, side, hero } = doc, moving = Math.hypot(h.vx, h.vy), blink = h.inv > 0 && h.inv % 10 < 4, hop = h.hop ? Math.sin(h.hop.t * Math.PI) : 0
    this.ring(0, h, h.shield > 0, .6 + Math.sin(this.time * 8) * .3)
    this.ring(1, h, control === 'aim' && h.ready, .5 + Math.sin(this.time * 6) * .4)
    if (this.paddle) { this.at(h.x, h.y, 0, this.paddle.position); const high = Math.max(.3, h.hh * .9); this.paddle.scale.set(h.hw, high, high); return }
    if (blink) return
    if (h.fast > 0 || h.dash > 0 || h.drift) this.chips.push({ x: h.x - Math.cos(h.angle) * .5 + (Math.random() - .5) * .5, y: this.at(h.x, h.y, .1).y, z: this.p.z - (upright ? 0 : Math.sin(h.angle) * .5), vx: 0, vy: .8, vz: 0, life: .4, max: .4, size: .18, pull: 2, colour: new T.Color(h.fast > 0 ? 0xffa53c : 0xffffff) })
    const sx = 2 - Math.max(.62, Math.min(1.38, this.squash))
    if (control === 'drive') {
      const car = vehicles.has(hero.art)
      this.blob(h)
      this.ride(h, hero.art, h.angle, { car })
      if (!car) this.pose(h, hero.art, { size: h.size * (flat ? .8 : .9), lift: .3 })
      return
    }
    if (flat || upright) {
      let angle = 0, lift = side ? -(h.hh - h.size / 2) * world.flip : 0
      if (control === 'run' && h.ground && moving > 1) { lift += Math.abs(Math.sin(this.time * 14)) * .07; angle = Math.sin(this.time * 14) * .07 + h.vx * .008 }
      else if (control === 'run') angle = h.vx * .014
      else if (control === 'walk' && moving > .6) { lift += Math.abs(Math.sin(this.time * 12)) * .08; angle = Math.sin(this.time * 12) * .09 }
      else if (control === 'fly' || control === 'aim') angle = h.angle
      else if (control === 'slide') angle = h.vx * .016
      else if (control === 'dash' && !h.ground) angle = -.16 * world.flip
      if (pointing.has(hero.art)) angle += control === 'slide' ? -Math.PI / 4 : control === 'walk' ? h.angle + Math.PI / 4 : Math.PI / 4
      this.blob(h, hop)
      this.pose(h, hero.art, { size: h.size, angle, lift: upright ? lift : lift + hop * .9, sx, sy: this.squash * world.flip, turn: Math.sin(this.time * 1.1) * .08 })
      if (h.slash > 0) { const t = 1 - h.slash / 14, a = control === 'run' ? h.dir > 0 ? 0 : Math.PI : h.angle; for (let i = 0; i < 3; i++) { const b = a - 1 + t * 1.6 + i * .18, p = this.at(h.x + Math.cos(b) * 1.25, h.y + Math.sin(b) * 1.25, 0); this.chips.push({ x: p.x, y: p.y, z: p.z + .3, vx: 0, vy: 0, vz: 0, life: .16, max: .16, size: .2, pull: 0, colour: new T.Color(0xffffff) }) } }
      return
    }
    const run = moving > .7 && control === 'walk' ? Math.abs(Math.sin(this.time * 12)) * .12 : 0
    this.blob(h, hop)
    this.pose(h, hero.art, { size: h.size * 1.12, lift: run + hop * .75, sx, sy: this.squash, turn: Math.sin(this.time * 1.1) * .1 })
  }
  private ring(i: number, b: Body, on: boolean, opacity: number) { const o = this.rings[i]; o.visible = on; if (!on) return; this.at(b.x, b.y, this.flat || this.upright ? 0 : .5, o.position); if (!this.upright) o.position.addScaledVector(this.s.set(0, 0, 1).applyQuaternion(this.face), .6); o.quaternion.copy(this.face); o.scale.setScalar(b.size); o.material.opacity = opacity }

  private chip(dt: number) {
    const turn = new T.Quaternion(), axis = this.p.set(.5, .7, .3).normalize()
    for (const p of this.chips) {
      p.life -= dt
      if (p.life <= 0) continue
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      p.vy -= p.pull * dt
      if (!this.upright && p.y < .05) { p.y = .05; p.vy = Math.abs(p.vy) * .35 }
      if (!p.pull) { const t = 1 - p.life / p.max; this.stamp('puff', p.x, p.y, p.z, p.size * 2.6 * (.5 + t) * (1 - t * t)); continue }
      // Seen through your own eyes, bits must never fly into the lens.
      const near = this.eyes ? Math.min(1, Math.max(0, Math.hypot(p.x - this.camera.position.x, p.y - this.camera.position.y, p.z - this.camera.position.z) - .7) * .8) * .6 : 1
      this.stamp('chip', p.x, p.y, p.z, near * p.size * Math.min(1, p.life / p.max * 1.6), undefined, undefined, turn.setFromAxisAngle(axis, p.life * 9 + p.size * 90), p.colour)
    }
    this.chips = this.chips.filter(p => p.life > 0)
  }
  // Leaves, embers, bubbles and stars keep to the air in front of the level.
  private drift(dt: number) {
    const kind = this.doc.look.weather
    if (kind === 'none' || kind === 'rain' || kind === 'snow' || this.options.still) return
    const wide = this.flat ? this.w / this.framing.scale * 1.15 : 20, high = this.flat ? this.h / this.framing.scale * 1.15 : 12, tones = { leaves: [0xffb347, 0x8fd06a, 0xff8a5a], embers: [0xff9a4a, 0xff6a2a, 0xffc86a], stars: [0xffffff], bubbles: [0xd6f5ff], petals: [0xffb7d5] }[kind], speed = { leaves: .09, embers: -.12, stars: 0, bubbles: -.1, petals: .08 }[kind]
    while (this.leaves.length < 70) this.leaves.push({ x: Math.random(), y: Math.random(), s: .4 + Math.random() * .8, p: Math.random() * 6.28 })
    for (const d of this.leaves) {
      d.y = (d.y + speed * d.s * dt + 1) % 1
      const x = ((d.x * wide + Math.sin(this.time * .9 + d.p) * .5 - this.look.x * .4 * d.s) % wide + wide) % wide - wide / 2, y = (.5 - d.y) * high, size = (kind === 'bubbles' ? .16 : .1) * d.s, glow = kind === 'embers' || kind === 'stars'
      const p = this.spot.copy(this.look).addScaledVector(this.s.set(1, 0, 0).applyQuaternion(this.face), x).addScaledVector(this.up, y).addScaledVector(this.s.set(0, 0, 1).applyQuaternion(this.face), 2 + d.s * 2)
      this.stamp('leaf', p.x, p.y, p.z, size * (glow ? .6 : 1.5), size * .7, size * .3, this.q.setFromEuler(this.e.set(this.time * d.s + d.p, d.p, this.time + d.p)), this.c.setHex(tones[Math.floor(d.p * 3) % tones.length]).multiplyScalar(glow ? 2 * (.5 + .5 * Math.abs(Math.sin(this.time * 1.4 + d.p))) : this.storm.sky.soft.r + .2))
    }
  }

  private draw(world: World, dt: number) {
    const c = this.overlay.getContext('2d')!, r = this.overlay.width / this.w, up = this.flat || this.upright ? 0 : 1
    c.setTransform(r, 0, 0, r, 0, 0)
    c.clearRect(0, 0, this.w, this.h)
    if (this.flat && world.dark) {
      const h = world.hero, [x, y] = h.hidden ? [this.w / 2, this.h / 2] : this.framing.place(h.x, h.y), far = this.framing.scale * (5 + Math.sin(this.time * 9) * .08), g = c.createRadialGradient(x, y, far * .25, x, y, far)
      g.addColorStop(0, '#04030c00'); g.addColorStop(.6, '#04030c70'); g.addColorStop(1, '#04030cf2')
      c.fillStyle = g
      c.fillRect(0, 0, this.w, this.h)
    }
    if (this.flat) for (const a of world.actors) { const t = world.thing(a); if (!t || a.dead || a.hidden || t.hp < 2 || a.hp >= t.hp || a.hp <= 0) continue; const p = this.project(a.x, a.y, 0), size = a.size * this.framing.scale; if (!p) continue; c.fillStyle = '#05060fbb'; c.fillRect(p[0] - size * .4, p[1] - size * .64, size * .8, 6); c.fillStyle = '#ff5f7e'; c.fillRect(p[0] - size * .4 + 1, p[1] - size * .64 + 1, (size * .8 - 2) * a.hp / t.hp, 4) }
    this.popups.draw(c, dt, (x, y) => this.project(x, y, up), this.flat ? this.framing.scale : 44, this.w)
  }
  private project(x: number, y: number, up: number): [number, number] | null {
    const p = this.at(x, y, up, new T.Vector3()).project(this.camera)
    return p.z > 1 ? null : [(p.x + 1) / 2 * this.w, (1 - p.y) / 2 * this.h]
  }
  aimLine(world: World, launch: [number, number]) {
    const c = this.overlay.getContext('2d')!, h = world.hero, power = Math.min(1, Math.hypot(...launch)), a = Math.atan2(launch[1], launch[0]), v = 5 + this.doc.hero.jump * 1.9
    for (let i = 1; i <= 9; i++) {
      const t = i * .05 * (this.doc.side ? 1.5 : 1), p = this.project(h.x + Math.cos(a) * v * power * t, h.y + Math.sin(a) * v * power * t + (this.doc.side ? .5 * (12 + this.doc.hero.gravity * 6) * t * t : 0), this.flat ? 0 : .2)
      if (!p) continue
      c.globalAlpha = 1 - i / 11
      c.fillStyle = power > .75 ? '#ff7a5a' : '#ffffff'
      c.beginPath(); c.arc(p[0], p[1], Math.max(2, 8 - i * .6), 0, 7); c.fill()
    }
    c.globalAlpha = 1
  }
  toWorld(px: number, py: number): [number, number] {
    if (this.flat) return this.framing.toWorld(px, py)
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2(px / this.w * 2 - 1, 1 - py / this.h * 2), this.camera)
    const hit = ray.ray.intersectPlane(this.upright ? new T.Plane(new T.Vector3(0, 0, 1), -.3) : new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3())
    return hit ? this.upright ? [hit.x, -hit.y] : [hit.x, hit.z] : [0, 0]
  }
}
const q2 = new T.Quaternion(), AHEAD = new T.Vector3(0, 0, 1), ABOVE = new T.Vector3(0, 1, 0)
