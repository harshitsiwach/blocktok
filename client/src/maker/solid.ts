import * as T from 'three'
import { BOMB, FOESHOT, wrapAngle, type Body, type Moment, type World } from '../../../shared/maker/engine.ts'
import type { Creation } from '../../../shared/maker/doc.ts'
import { darken, lighten, mix, sheet, sprite, type Sprite } from './art.ts'
import { announce, Popups, type View, type ViewOptions } from './flat.ts'
import { backdrop, floorArt, skin, skyOf, tileArt } from './paint.ts'

const CELL = 64, GRID = 16
const vehicles = new Set(['racer', 'car', 'taxi', 'police', 'bus', 'fireengine', 'truck', 'tractor', 'motorbike', 'train', 'scooter'])
const roofed = new Set(['cave', 'spooky', 'lava'])
const heights: Record<string, number> = { '#': 1, '=': 1.25, b: .9, l: 1, o: .8, i: 1 }
const confetti = [0xffca29, 0xff5f8f, 0x51dffb, 0x7dff9a, 0xb98bff]
const canvasTexture = (canvas: HTMLCanvasElement, crisp = false) => {
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.magFilter = crisp ? T.NearestFilter : T.LinearFilter
  t.minFilter = T.LinearFilter
  t.generateMipmaps = false
  return t
}

interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; colour: T.Color }
interface Figure { root: T.Group; art: string; kind: 'card' | 'voxel' | 'cart'; card?: T.Sprite; mesh?: T.Object3D; shadow: T.Mesh; wheels: T.Object3D[]; angle: number; flash: boolean }

export class SolidView implements View {
  readonly canvas: HTMLCanvasElement
  readonly options: ViewOptions
  private readonly doc: Creation
  private readonly renderer: T.WebGLRenderer
  private readonly scene = new T.Scene()
  private readonly camera = new T.PerspectiveCamera(45, 1, .05, 220)
  private readonly overlay = document.createElement('canvas')
  private readonly popups = new Popups()
  private readonly sun = new T.DirectionalLight(0xffffff, 2)
  private readonly torch = new T.PointLight(0xffc27a, 0, 11, 1.4)
  private readonly figures = new Map<number, Figure>()
  private readonly cards = new Map<string, [T.SpriteMaterial, T.SpriteMaterial, T.SpriteMaterial]>()
  private readonly voxels = new Map<string, T.BufferGeometry>()
  private readonly atlas = sheet(CELL * GRID)
  private readonly atlasTexture: T.CanvasTexture
  private readonly slots = new Map<string, number>()
  private readonly blocks: T.InstancedMesh
  private readonly cells: T.InstancedBufferAttribute
  private readonly chipMesh: T.InstancedMesh
  private readonly shadowShape = new T.CircleGeometry(.5, 20)
  private readonly shadowPaint = new T.MeshBasicMaterial({ color: 0x05060f, transparent: true, opacity: .32, depthWrite: false })
  private readonly orb = new T.SphereGeometry(.18, 12, 10)
  private readonly foePaint = new T.MeshBasicMaterial({ color: 0xff3d5e })
  private readonly voxelPaint = new T.MeshLambertMaterial({ vertexColors: true })
  private readonly gun = new T.Group()
  private readonly sky = new T.Group()
  private readonly beacon = new T.Group()
  private readonly matrix = new T.Matrix4()
  private readonly point = new T.Vector3()
  private readonly eye = new T.Vector3()
  private readonly look = new T.Vector3()
  private chips: Chip[] = []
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
  private quality = 1
  private slow = 0

  constructor(canvas: HTMLCanvasElement, doc: Creation, options: ViewOptions = {}) {
    this.canvas = canvas
    this.doc = doc
    this.options = options
    const { look } = doc, crisp = look.style === 'pixel' || look.style === 'lcd', flatLit = look.style === 'neon' || look.style === 'lcd'
    this.renderer = new T.WebGLRenderer({ canvas, antialias: !crisp, powerPreference: 'high-performance', preserveDrawingBuffer: options.still })
    this.renderer.shadowMap.enabled = !flatLit && doc.view !== 'eyes'
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.overlay.className = 'maker-overlay'
    canvas.after(this.overlay)
    this.atlasTexture = canvasTexture(this.atlas[0], crisp)

    const [top, low] = skyOf(look.scene), dark = look.dark, haze = new T.Color(dark ? '#07060f' : look.style === 'neon' ? darken(low, .82) : look.style === 'ink' ? lighten(low, .6) : low)
    this.scene.background = haze
    this.scene.fog = doc.view === 'eyes' || doc.control === 'drive' ? new T.Fog(haze, dark ? 3 : 14, dark ? 12 : doc.view === 'eyes' ? 34 : 58) : new T.Fog(haze, 26, dark ? 34 : 70)
    this.scene.add(new T.HemisphereLight(new T.Color(lighten(low, .5)), new T.Color(lighten(look.ground, .1)), dark ? .5 : look.style === 'ink' || look.style === 'paper' ? 2.6 : 1.7))
    this.sun.color.set(lighten(low, .7))
    this.sun.intensity = dark ? .35 : 2.1
    this.sun.castShadow = this.renderer.shadowMap.enabled
    this.sun.shadow.mapSize.set(1024, 1024)
    Object.assign(this.sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60 })
    this.sun.shadow.normalBias = .03
    this.scene.add(this.sun, this.sun.target)
    if (dark) this.torch.intensity = 16
    this.scene.add(this.torch, this.sky)

    const box = new T.BoxGeometry(1, 1, 1), tops = new Float32Array(24)
    tops.fill(1, 8, 12)
    box.setAttribute('aTop', new T.BufferAttribute(tops, 1))
    this.cells = new T.InstancedBufferAttribute(new Float32Array(3000 * 4), 4)
    box.setAttribute('aCell', this.cells)
    const paint = flatLit ? new T.MeshBasicMaterial({ map: this.atlasTexture }) : new T.MeshLambertMaterial({ map: this.atlasTexture })
    paint.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCell;\nattribute float aTop;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = ( mix( aCell.xy, aCell.zw, aTop ) + mix( vec2( .025 ), vec2( .975 ), uv ) ) / ${GRID}.0;`)
    }
    this.blocks = new T.InstancedMesh(box, paint, 3000)
    this.blocks.castShadow = this.blocks.receiveShadow = true
    this.blocks.frustumCulled = false
    this.chipMesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), 240)
    this.chipMesh.frustumCulled = false
    this.chipMesh.count = 0
    this.scene.add(this.blocks, this.chipMesh)
    this.scenery(top, low, haze)
    if (!doc.side) this.floor(crisp, flatLit)
    if (doc.view === 'eyes' && doc.hero.power !== 'none' && doc.control === 'walk') this.weapon()
    if (doc.goal.win === 'laps') this.scene.add(this.beacon)
    const ring = new T.Mesh(new T.TorusGeometry(1.15, .09, 8, 32), new T.MeshBasicMaterial({ color: 0xffe27a }))
    const arrow = new T.Mesh(new T.ConeGeometry(.36, .7, 4), new T.MeshBasicMaterial({ color: 0xffca29 }))
    ring.rotation.x = Math.PI / 2
    arrow.rotation.x = Math.PI
    arrow.position.y = 2.3
    this.beacon.add(ring, arrow)
    this.resize()
  }

  private at(x: number, y: number, up = 0, out = this.point) { return this.doc.side ? out.set(x, -y + up, 0) : out.set(x, up, y) }

  resize() {
    const { clientWidth, clientHeight } = this.canvas
    this.w = Math.max(1, clientWidth)
    this.h = Math.max(1, clientHeight)
    const ratio = Math.min(devicePixelRatio || 1, 1.8, Math.sqrt(2_400_000 / (this.w * this.h))) * this.quality
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(this.w, this.h, false)
    this.camera.aspect = this.w / this.h
    this.camera.updateProjectionMatrix()
    this.overlay.width = this.w * Math.min(2, devicePixelRatio || 1)
    this.overlay.height = this.h * Math.min(2, devicePixelRatio || 1)
  }

  dispose() {
    this.scene.traverse(node => {
      const mesh = node as T.Mesh
      mesh.geometry?.dispose()
      for (const m of [mesh.material].flat()) if (m) { (m as T.MeshBasicMaterial).map?.dispose(); m.dispose() }
    })
    for (const set of this.cards.values()) for (const m of set) { m.map?.dispose(); m.dispose() }
    for (const g of this.voxels.values()) g.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.overlay.remove()
  }

  private slot(key: string, draw: () => HTMLCanvasElement): [number, number] {
    let index = this.slots.get(key)
    if (index === undefined) {
      index = this.slots.size % (GRID * GRID)
      this.slots.set(key, index)
      const c = this.atlas[1], x = index % GRID * CELL, y = (index / GRID | 0) * CELL, art = draw()
      c.clearRect(x, y, CELL, CELL)
      c.imageSmoothingEnabled = art.width >= CELL
      c.drawImage(art, x, y, CELL, CELL)
      this.atlasTexture.needsUpdate = true
    }
    return [index % GRID, GRID - 1 - (index / GRID | 0)]
  }

  private floor(crisp: boolean, flatLit: boolean) {
    const { doc } = this, { w, h, look } = doc
    const paint = { map: canvasTexture(floorArt(doc, [...doc.map]), crisp) }, plane = new T.Mesh(new T.PlaneGeometry(w, h), flatLit ? new T.MeshBasicMaterial(paint) : new T.MeshLambertMaterial(paint))
    plane.rotation.x = -Math.PI / 2
    plane.position.set(w / 2, 0, h / 2)
    plane.receiveShadow = true
    const k = skin(look, false), beyond = new T.Mesh(new T.CircleGeometry(110, 40), new T.MeshLambertMaterial({ color: look.style === 'neon' ? darken(k.floor, .82) : darken(k.floor, doc.control === 'drive' ? .06 : .22) }))
    beyond.rotation.x = -Math.PI / 2
    beyond.position.set(w / 2, -.04, h / 2)
    this.scene.add(plane, beyond)
    if (doc.view === 'eyes' && doc.control === 'walk' && (roofed.has(look.scene) || look.dark)) {
      const roof = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map: canvasTexture(tileArt({ ...look, ground: darken(look.block, .3) }, false, '.', 0, 1), crisp) }))
      const map = (roof.material as T.MeshLambertMaterial).map!
      map.wrapS = map.wrapT = T.RepeatWrapping
      map.repeat.set(w, h)
      roof.rotation.x = Math.PI / 2
      roof.position.set(w / 2, 1.7, h / 2)
      this.scene.add(roof)
    }
  }

  private scenery(top: string, low: string, haze: T.Color) {
    const { doc } = this, { look } = doc, b = backdrop(look), layer = (canvas: HTMLCanvasElement) => { const map = canvasTexture(canvas, b.crisp); map.wrapS = T.RepeatWrapping; return map }
    if (doc.side) {
      this.scene.background = canvasTexture(b.sky, b.crisp)
      for (const [canvas, z, high, lift] of [[b.far, -30, 34, -1], [b.near, -12, 21, -1.5]] as const) {
        const map = layer(canvas)
        map.repeat.x = 4
        const m = new T.Mesh(new T.PlaneGeometry(high * 8, high), new T.MeshBasicMaterial({ map, transparent: true, fog: false, depthWrite: false }))
        m.position.set(0, lift, z)
        m.renderOrder = z
        this.sky.add(m)
      }
      return
    }
    if (doc.view !== 'eyes' && doc.control !== 'drive') return
    const dome = new T.SphereGeometry(120, 24, 14), tint = new Float32Array(dome.attributes.position.count * 3), a = new T.Color(look.dark ? '#05040c' : look.style === 'neon' ? darken(top, .8) : look.style === 'ink' ? '#fffdf5' : top), c = new T.Color()
    for (let i = 0; i < dome.attributes.position.count; i++) c.copy(haze).lerp(a, Math.max(0, Math.min(1, dome.attributes.position.getY(i) / 80))).toArray(tint, i * 3)
    dome.setAttribute('color', new T.BufferAttribute(tint, 3))
    this.sky.add(new T.Mesh(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })))
    const map = layer(b.far)
    map.repeat.x = 3
    const band = new T.Mesh(new T.CylinderGeometry(96, 96, 62, 40, 1, true), new T.MeshBasicMaterial({ map, transparent: true, side: T.BackSide, fog: false, depthWrite: false, opacity: look.dark ? .12 : .95 }))
    band.position.y = 21
    this.sky.add(band)
    void low
  }

  private weapon() {
    const { look, hero } = this.doc, dark = new T.MeshLambertMaterial({ color: mix(look.block, '#1b1f36', .72) }), bright = new T.MeshBasicMaterial({ color: lighten(look.block, .35) })
    if (hero.power === 'slash') {
      const blade = new T.Mesh(new T.BoxGeometry(.035, .62, .09), new T.MeshLambertMaterial({ color: '#dfe9ff' })), grip = new T.Mesh(new T.BoxGeometry(.06, .2, .08), dark), guard = new T.Mesh(new T.BoxGeometry(.08, .04, .22), bright)
      blade.position.y = .42; guard.position.y = .1
      this.gun.add(blade, grip, guard)
      this.gun.rotation.set(-.5, 0, -.35)
    } else {
      this.gun.scale.setScalar(.72)
      for (const [w, h, l, x, y, z, paint] of [[.13, .15, .5, 0, 0, 0, dark], [.07, .07, .34, 0, .04, -.36, bright], [.09, .22, .11, 0, -.15, .14, dark], [.15, .04, .3, 0, .09, .02, bright]] as const) {
        const part = new T.Mesh(new T.BoxGeometry(w, h, l), paint)
        part.position.set(x, y, z)
        this.gun.add(part)
      }
    }
    this.camera.add(this.gun)
    this.scene.add(this.camera)
  }

  private stack(world: World) {
    const { doc } = this, { look, side, w, h, loop } = doc, cx = Math.floor(world.hero.x), moved = loop ? cx : 0, key = `${moved}|${world.version}`
    if (key === this.built && world === this.shown) return
    this.built = key
    this.shown = world
    const eyes = doc.view === 'eyes' && doc.control === 'walk', walls = side ? look : { ...look, ground: look.block }
    const x0 = loop ? cx - 13 : 0, x1 = loop ? cx + 34 : w, y1 = side ? h + 5 : h, scale = new T.Vector3(), turn = new T.Quaternion(), pos = new T.Vector3()
    let n = 0
    const same = (a: string, x: number, y: number) => y >= h || world.tile(x, y) === a || (a === '=' && side && world.tile(x, y) === '#')
    const put = (x: number, y: number, z: number, sx: number, sy: number, sz: number, front: [number, number], cap: [number, number]) => {
      if (n >= 3000) return
      this.blocks.setMatrixAt(n, this.matrix.compose(pos.set(x, y, z), turn, scale.set(sx, sy, sz)))
      this.cells.setXYZW(n, front[0], front[1], cap[0], cap[1])
      n++
    }
    for (let y = 0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const tile = world.tile(x, Math.min(y, h - 1))
      if (y >= h && tile !== '#' && tile !== '=') continue
      if (side) {
        if (tile === '.' || tile === '*' || tile === 'h') continue
        const mask = 'blo^i'.includes(tile) ? 0 : (same(tile, x, y - 1) ? 1 : 0) | (same(tile, x + 1, y) ? 2 : 0) | (y >= h - 1 || same(tile, x, y + 1) ? 4 : 0) | (same(tile, x - 1, y) ? 8 : 0)
        const v = (x * 31 + y * 17) % 4 + 0, front = this.slot(`${tile}${mask}${v}`, () => tileArt(look, true, tile, mask, v)), cap = tile === '#' ? this.slot('cap', () => this.plain(skin(look, true).cap)) : tile === '~' ? this.slot('wet', () => this.plain(lighten(skin(look, true).liquid, .3))) : front
        if (tile === '^') { for (let i = 0; i < 3; i++) put(x + .17 + i * .33, -y - .72, (i % 2) * .5 - .25, .16, .56, .16, this.slot('spike', () => this.plain('#e8eefc')), this.slot('spike', () => this.plain('#e8eefc'))); continue }
        if (tile === '-') put(x + .5, -y - .15, 0, 1, .3, 1.5, front, this.slot('plank', () => this.plain(lighten(skin(look, true).wall, .3))))
        else if (tile === '~') put(x + .5, -y - .6, 0, 1, .8, 1.7, front, cap)
        else put(x + .5, -y - .5, 0, tile === 'b' ? .94 : 1, tile === 'b' ? .94 : 1, tile === 'b' ? .94 : 1.9, front, cap)
      } else {
        const tall = (heights[tile] ?? 0) * (eyes && (tile === '#' || tile === '=') ? 1.7 / (tile === '=' ? 1.25 : 1) : 1)
        if (tile === '^') { for (let i = 0; i < 4; i++) put(x + .28 + (i % 2) * .44, .22, y + .28 + (i >> 1) * .44, .13, .44, .13, this.slot('spike', () => this.plain('#e8eefc')), this.slot('spike', () => this.plain('#e8eefc'))); continue }
        if (!tall || tile === 'o' || tile === 'i' || tile === '*') continue
        const front = this.slot(`w${tile}${(x + y) % 3}`, () => tileArt(walls, true, tile === '#' && eyes ? '=' : tile, look.style === 'neon' || look.style === 'pixel' || look.style === 'lcd' ? 0 : 14, (x + y) % 3))
        const cap = tile === 'b' || tile === 'l' ? front : this.slot('roof', () => this.plain(lighten(look.block, .16), look.style === 'neon' ? lighten(look.block, .3) : ''))
        put(x + .5, tall / 2, y + .5, tile === 'b' ? .9 : 1, tall, tile === 'b' ? .9 : 1, front, cap)
      }
    }
    this.blocks.count = n
    this.blocks.instanceMatrix.needsUpdate = true
    this.cells.needsUpdate = true
    this.props(world, x0, x1)
  }

  private plain(colour: string, edge = '') {
    const [canvas, c] = sheet(CELL), { style } = this.doc.look
    c.fillStyle = style === 'neon' ? darken(colour, .7) : style === 'ink' ? lighten(colour, .55) : colour
    c.fillRect(0, 0, CELL, CELL)
    if (edge || style === 'ink' || style === 'neon') { c.strokeStyle = style === 'ink' ? '#1a1720' : edge || lighten(colour, .3); c.lineWidth = 5; c.strokeRect(2, 2, CELL - 4, CELL - 4) }
    return canvas
  }

  private decor: T.InstancedMesh[] = []
  private props(world: World, x0: number, x1: number) {
    const spots: [number, number][] = [], ladders: [number, number][] = []
    for (let y = 0; y < this.doc.h; y++) for (let x = x0; x < x1; x++) { const tile = world.tile(x, y); if (tile === '*') spots.push([x, y]); if (tile === 'h') ladders.push([x, y]) }
    if (!this.decor.length) {
      const { scene, style } = this.doc.look, lit = (colour: string) => style === 'neon' ? new T.MeshBasicMaterial({ color: colour, wireframe: true }) : new T.MeshLambertMaterial({ color: style === 'ink' ? lighten(colour, .5) : colour, flatShading: true })
      const [leaf, leafTone, stem, stemTone]: [T.BufferGeometry, string, T.BufferGeometry, string] = scene === 'desert' ? [new T.CapsuleGeometry(.17, .8, 3, 7).translate(0, .58, 0), '#3f9a63', new T.CapsuleGeometry(.09, .34, 3, 6).translate(.3, .72, 0), '#4fae74']
        : scene === 'cave' || scene === 'space' ? [new T.OctahedronGeometry(.34).scale(.7, 1.9, .7).translate(0, .5, 0), scene === 'cave' ? '#6fe3ff' : '#9d8cff', new T.OctahedronGeometry(.2).scale(.7, 1.7, .7).translate(.32, .26, .1), '#c9f4ff']
          : scene === 'spooky' ? [new T.BoxGeometry(.5, .78, .16).translate(0, .39, 0), '#9a94bd', new T.BoxGeometry(.66, .12, .34).translate(0, .06, 0), '#6f6993']
            : scene === 'city' ? [new T.SphereGeometry(.17, 10, 8).translate(0, 1.42, 0), '#ffe9a8', new T.CylinderGeometry(.045, .07, 1.35, 7).translate(0, .67, 0), '#4d5178']
              : scene === 'candy' ? [new T.CylinderGeometry(.36, .36, .12, 18).rotateX(Math.PI / 2).translate(0, 1.12, 0), '#ff6fae', new T.CylinderGeometry(.05, .05, .9, 7).translate(0, .45, 0), '#ffffff']
                : scene === 'snow' ? [new T.ConeGeometry(.5, 1.25, 7).translate(0, .95, 0), '#dcefff', new T.CylinderGeometry(.1, .12, .4, 6).translate(0, .2, 0), '#7a5a44']
                  : [new T.IcosahedronGeometry(.5, 1).translate(0, 1.02, 0), scene === 'lava' ? '#a63f2c' : '#3fae5a', new T.CylinderGeometry(.1, .14, .66, 7).translate(0, .33, 0), '#8a5a38']
      const rung = new T.BoxGeometry(.72, .09, .12)
      for (const [g, m] of [[leaf, lit(leafTone)], [stem, lit(stemTone)], [rung, lit('#c98f52')], [new T.BoxGeometry(.09, 1, .12), lit('#a8743f')]] as const) { const mesh = new T.InstancedMesh(g, m, 700); mesh.castShadow = true; mesh.frustumCulled = false; this.decor.push(mesh); this.scene.add(mesh) }
    }
    const turn = new T.Quaternion(), up = new T.Vector3(0, 1, 0), one = new T.Vector3()
    spots.slice(0, 700).forEach(([x, y], i) => {
      const s = .8 + ((x * 7 + y * 3) % 5) * .1, p = this.doc.side ? this.point.set(x + .5, -y - 1, (x * 13 + y) % 2 ? -.6 : -.75) : this.point.set(x + .5, 0, y + .5)
      this.matrix.compose(p, turn.setFromAxisAngle(up, (x * 5 + y * 11) % 7), one.setScalar(s * (this.doc.side ? .85 : 1)))
      this.decor[0].setMatrixAt(i, this.matrix)
      this.decor[1].setMatrixAt(i, this.matrix)
    })
    let r = 0, s = 0
    turn.identity()
    for (const [x, y] of ladders) {
      for (const o of [.2, .5, .8]) this.decor[2].setMatrixAt(r++, this.matrix.compose(this.point.set(x + .5, -y - o, .35), turn, one.setScalar(1)))
      for (const o of [.16, .84]) this.decor[3].setMatrixAt(s++, this.matrix.compose(this.point.set(x + o, -y - .5, .35), turn, one.setScalar(1)))
    }
    ;[spots.length, spots.length, r, s].forEach((count, i) => { this.decor[i].count = Math.min(700, count); this.decor[i].instanceMatrix.needsUpdate = true })
  }

  private card(art: string, made: Sprite) {
    let set = this.cards.get(art)
    if (!set) {
      const paint = (canvas: HTMLCanvasElement, flip: boolean) => {
        const map = canvasTexture(canvas, made.crisp)
        if (flip) { map.wrapS = T.RepeatWrapping; map.repeat.x = -1; map.offset.x = 1 }
        return new T.SpriteMaterial({ map, alphaTest: .12, transparent: true })
      }
      set = [paint(made.image, false), paint(made.image, true), paint(made.ghost, false)]
      this.cards.set(art, set)
    }
    return set
  }

  private voxel(art: string, made: Sprite) {
    let g = this.voxels.get(art)
    if (g) return g
    const n = made.image.width, data = made.image.getContext('2d')!.getImageData(0, 0, n, n).data, position: number[] = [], colour: number[] = [], normal: number[] = [], c = new T.Color(), deep = 2.2
    const full = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && data[(y * n + x) * 4 + 3] > 90
    const face = (corners: number[][], normals: number[]) => { for (const i of [0, 1, 2, 0, 2, 3]) { position.push(...corners[i].map((v, k) => k === 2 ? v / n : v / n - .5)); normal.push(...normals); colour.push(c.r, c.g, c.b) } }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!full(x, y)) continue
      const i = (y * n + x) * 4, a = x, b = x + 1, u = n - y, v = n - y - 1
      c.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, T.SRGBColorSpace)
      face([[a, v, deep], [b, v, deep], [b, u, deep], [a, u, deep]], [0, 0, 1])
      face([[b, v, -deep], [a, v, -deep], [a, u, -deep], [b, u, -deep]], [0, 0, -1])
      if (!full(x, y - 1)) face([[a, u, deep], [b, u, deep], [b, u, -deep], [a, u, -deep]], [0, 1, 0])
      if (!full(x, y + 1)) face([[a, v, -deep], [b, v, -deep], [b, v, deep], [a, v, deep]], [0, -1, 0])
      if (!full(x - 1, y)) face([[a, v, -deep], [a, v, deep], [a, u, deep], [a, u, -deep]], [-1, 0, 0])
      if (!full(x + 1, y)) face([[b, v, deep], [b, v, -deep], [b, u, -deep], [b, u, deep]], [1, 0, 0])
    }
    g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colour, 3))
    this.voxels.set(art, g)
    return g
  }

  private raft(tint: string) {
    const g = new T.Group(), bark = new T.MeshLambertMaterial({ color: tint, flatShading: true }), end = new T.MeshLambertMaterial({ color: lighten(tint, .4) })
    for (const z of [-.24, .24]) { const m = new T.Mesh(new T.CylinderGeometry(.22, .22, 1.02, 9).rotateZ(Math.PI / 2), [bark, end, end]); m.position.set(0, .1, z); m.castShadow = true; g.add(m) }
    return { g, wheels: [] as T.Object3D[] }
  }

  private cart(tint: string, car: boolean) {
    const g = new T.Group(), body = new T.MeshLambertMaterial({ color: tint, flatShading: true }), trim = new T.MeshLambertMaterial({ color: lighten(tint, .45), flatShading: true }), dark = new T.MeshLambertMaterial({ color: '#191b2a' }), wheels: T.Object3D[] = []
    const part = (w: number, h: number, l: number, x: number, y: number, z: number, paint: T.Material) => { const m = new T.Mesh(new T.BoxGeometry(l, h, w), paint); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m }
    if (car) { part(.62, .24, 1.3, 0, .3, 0, body); part(.54, .24, .66, -.08, .53, 0, new T.MeshLambertMaterial({ color: '#1d2742' })); part(.56, .05, .62, -.08, .67, 0, body); part(.5, .06, .06, .65, .32, 0, trim) }
    else { part(.44, .16, 1.15, 0, .22, 0, body); part(.62, .1, .3, .5, .2, 0, trim); part(.2, .12, .5, .1, .33, .26, trim); part(.2, .12, .5, .1, .33, -.26, trim); part(.5, .26, .12, -.44, .42, 0, body); part(.6, .05, .18, -.6, .56, 0, trim) }
    const tyre = new T.CylinderGeometry(.17, .17, .16, 12).rotateX(Math.PI / 2)
    for (const [x, z] of [[.4, .36], [.4, -.36], [-.42, .36], [-.42, -.36]]) { const m = new T.Mesh(tyre, dark); m.position.set(x, .17, z); g.add(m); wheels.push(m) }
    return { g, wheels }
  }

  private figure(b: Body, art: string, cart: boolean, raft: boolean) {
    let f = this.figures.get(b.id)
    if (f && f.art === art) return f
    if (f) { this.scene.remove(f.root); this.figures.delete(b.id) }
    const { look, pixels } = this.doc, made = sprite(art, look.style, look.ground, pixels)
    if (!made) return null
    const root = new T.Group(), shadow = new T.Mesh(this.shadowShape, this.shadowPaint)
    shadow.rotation.x = -Math.PI / 2
    root.add(shadow)
    f = { root, art, kind: cart ? 'cart' : made.crisp ? 'voxel' : 'card', shadow, wheels: [], angle: 0, flash: false }
    if (cart) { const { g, wheels } = raft ? this.raft(made.tint) : this.cart(made.tint, vehicles.has(art)); f.mesh = g; f.wheels = wheels; root.add(g) }
    if (made.crisp && !raft && !(cart && vehicles.has(art))) {
      const mesh = new T.Mesh(this.voxel(art, made), this.voxelPaint)
      mesh.castShadow = true
      if (cart) f.card = undefined
      if (!cart) f.mesh = mesh
      else { mesh.position.y = .72; mesh.scale.setScalar(.72); mesh.rotation.y = Math.PI / 2; f.mesh!.add(mesh) }
      if (!cart) root.add(mesh)
    } else if (!raft && !(cart && vehicles.has(art))) {
      f.card = new T.Sprite(this.card(art, made)[0])
      f.card.center.set(.5, this.doc.side ? .5 : .04)
      root.add(f.card)
    }
    this.scene.add(root)
    this.figures.set(b.id, f)
    return f
  }

  private pose(b: Body, art: string, o: { lift?: number; angle?: number; spin?: number; sx?: number; sy?: number; flash?: boolean; cart?: boolean; raft?: boolean; hide?: boolean; roll?: number; prize?: boolean }) {
    const f = this.figure(b, art, !!o.cart, !!o.raft)
    if (!f) return
    const { side, look, pixels } = this.doc, made = sprite(art, look.style, look.ground, pixels)!, eyes = this.doc.view === 'eyes'
    f.root.visible = !o.hide
    const size = b.size * (side ? 1 : eyes ? o.prize ? .72 : 1.1 : 1.12), full = size * (1 + 2 * made.pad), rise = o.lift ?? 0
    this.at(b.x, side ? b.y + b.hh - b.size / 2 : b.y, rise, f.root.position)
    f.shadow.visible = !side && look.style !== 'neon'
    f.shadow.position.y = .02 - rise
    f.shadow.scale.setScalar(size * .8 * Math.max(.4, 1 - rise * .4))
    if (f.card) {
      const set = this.card(art, made), flip = made.left ? b.dir > 0 : /^p\d/.test(art) && b.dir < 0
      f.card.material = o.flash ? set[2] : set[flip ? 1 : 0]
      f.card.scale.set(full * (o.sx ?? 1) * (o.cart ? .8 : 1), full * (o.sy ?? 1) * (o.cart ? .8 : 1), 1)
      f.card.position.y = o.cart ? .3 : 0
      if (side) f.card.material.rotation = 0
    }
    if (f.kind === 'voxel' && f.mesh) {
      f.mesh.scale.set(full * (o.sx ?? 1), full * (o.sy ?? 1), full)
      f.mesh.position.y = side ? 0 : full / 2
      const goal = side ? b.dir < 0 ? Math.PI : 0 : o.spin !== undefined ? o.spin : eyes ? Math.atan2(this.eye.x - f.root.position.x, this.eye.z - f.root.position.z) : b.dir < 0 ? -.5 : .5
      f.mesh.rotation.y += wrapAngle(goal - f.mesh.rotation.y) * (o.spin !== undefined ? 1 : .25)
      f.mesh.rotation.z = o.roll ?? 0
      f.mesh.rotation.x = side || eyes ? 0 : -.78
    }
    if (f.kind === 'cart' && f.mesh) {
      f.mesh.rotation.y = -(o.angle ?? 0)
      f.mesh.rotation.x = o.roll ?? 0
      f.mesh.scale.setScalar(size)
      for (const wheel of f.wheels) wheel.rotation.z -= .3
    }
  }

  burst(m: Moment, world: World) {
    announce(this.popups, m)
    const base = this.at(m.x, m.y, this.doc.side ? 0 : .5, new T.Vector3()), spray = (n: number, colours: number[], speed: number, size = .12, life = .6) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, v = speed * (.4 + Math.random() * .7)
        this.chips.push({ x: base.x, y: base.y, z: base.z, vx: Math.cos(a) * v, vy: v * (.5 + Math.random() * .7), vz: Math.sin(a) * v * (this.doc.side ? .5 : 1), life, max: life, size: size * (.6 + Math.random() * .8), colour: new T.Color(colours[i % colours.length]) })
      }
    }
    switch (m.kind) {
      case 'jump': case 'step': spray(4, [0xffffff], 1.4, .09, .3); this.squash = m.kind === 'jump' ? 1.25 : .8; break
      case 'land': spray(6, [0xffffff], 1.8, .1, .35); this.squash = .72; break
      case 'collect': case 'key': case 'heal': case 'gate': case 'lap': spray(12, [0xffe27a, 0xffffff, 0xffca29], 3.4, .11); break
      case 'zap': spray(18, [0xffffff, 0xff8f5a, 0xffd35c, 0xff5f8f], 4.6, .14); this.shake = Math.max(this.shake, .15); break
      case 'hit': spray(6, [0xffffff, 0xffd35c], 3, .08, .35); break
      case 'break': spray(14, [0xc98f52, 0x8a5a34, 0xffd9a0], 4, .18); break
      case 'boom': spray(40, [0xffdf7a, 0xff8a3c, 0xff4d4d, 0x5a5468], 7, .28, .8); this.shake = .6; break
      case 'hurt': spray(14, [0xff4d6d, 0xffffff], 4, .13); this.shake = .5; break
      case 'shoot': this.kick = 1; break
      case 'slash': this.kick = 1.6; break
      case 'fast': spray(10, [0xffe27a, 0xff9f1c], 3.4, .12); break
      case 'portal': case 'turn': spray(18, [0xa58bff, 0x6fd6ff, 0xffffff], 4, .13); break
      case 'bounce': spray(5, [0xffffff], 2, .08, .3); break
      case 'shake': this.shake = .7; break
      case 'win': for (let i = 0; i < 110; i++) { const p = this.look; this.chips.push({ x: p.x + (Math.random() - .5) * 12, y: p.y + 4 + Math.random() * 5, z: p.z + (Math.random() - .5) * (this.doc.side ? 3 : 10), vx: (Math.random() - .5) * 2, vy: -1, vz: (Math.random() - .5) * 2, life: 2.8, max: 2.8, size: .16, colour: new T.Color(confetti[i % 5]) }) } break
    }
    if (this.chips.length > 240) this.chips.splice(0, this.chips.length - 240)
    void world
  }

  private film(world: World, dt: number) {
    const { doc, camera } = this, h = world.hero, { insets = { top: 0, bottom: 0 } } = this.options, tall = this.h > this.w, k = this.settled ? 1 - Math.exp(-dt * 6) : 1
    const fixed = doc.control === 'slide' || doc.control === 'tap' || (doc.control === 'aim' && doc.w * doc.h < 900)
    camera.fov = doc.view === 'eyes' ? tall ? 82 : 70 : doc.control === 'drive' ? tall ? 70 : 58 : 42
    if (doc.view === 'eyes') {
      const drive = doc.control === 'drive', step = Math.hypot(h.vx, h.vy) > .6 && !drive ? Math.sin(this.time * 11) * .035 : 0
      this.eye.set(h.x, (drive ? .85 : .82) + step, h.y)
      this.look.set(h.x + Math.cos(h.angle), this.eye.y - (drive ? .12 : .03), h.y + Math.sin(h.angle))
      camera.position.copy(this.eye)
    } else if (doc.control === 'drive') {
      this.yaw = this.settled ? this.yaw + wrapAngle(h.angle - this.yaw) * (1 - Math.exp(-dt * 5)) : h.angle
      const back = tall ? 5.4 : 4.7, fast = Math.min(1, Math.hypot(h.vx, h.vy) / 16)
      camera.fov += fast * 12
      this.eye.set(h.x - Math.cos(this.yaw) * back, tall ? 3.3 : 2.5, h.y - Math.sin(this.yaw) * back)
      this.look.set(h.x + Math.cos(this.yaw) * 3.5, .5, h.y + Math.sin(this.yaw) * 3.5)
      camera.position.copy(this.eye)
    } else {
      const half = Math.tan(camera.fov * Math.PI / 360), pitch = doc.side ? .1 : doc.control === 'step' ? .92 : 1.02
      let far = (doc.side ? tall ? 21 : 14.5 : tall ? 19 : 15.5) * (this.options.still ? .74 : 1)
      const goal = new T.Vector3()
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
      this.eye.set(this.look.x + Math.sin(yaw) * Math.cos(pitch) * far, this.look.y + Math.sin(pitch) * far, this.look.z + Math.cos(yaw) * Math.cos(pitch) * far)
      camera.position.copy(this.eye)
    }
    if (doc.view !== 'eyes' && doc.control !== 'drive') {
      // Tall screens pull the camera back. Keep the haze behind the level, not on top of it.
      const fog = this.scene.fog as T.Fog, away = camera.position.distanceTo(this.look)
      fog.near = Math.max(26, away + 12)
      fog.far = fog.near + (world.dark ? 8 : 46)
    }
    this.settled = true
    if (this.shake > 0 && this.options.motion !== false) { camera.position.x += Math.sin(this.time * 71) * this.shake * .12; camera.position.y += Math.cos(this.time * 83) * this.shake * .1 }
    camera.lookAt(this.look)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.sun.target.position.copy(this.look)
    this.sun.position.copy(this.look).add(this.point.set(doc.side ? -5 : -8, 15, doc.side ? 12 : 5))
    this.torch.position.copy(this.at(h.x, h.y, 1.3)).z += doc.side ? 1.6 : 0
    this.torch.intensity = world.dark ? (doc.view === 'eyes' ? 6 : 15) + Math.sin(this.time * 13) : 0
    if (doc.side) { this.sky.position.x = this.look.x * .62; this.sky.position.y = this.look.y * .8; this.sky.children.forEach((m, i) => { ((m as T.Mesh).material as T.MeshBasicMaterial).map!.offset.x = this.look.x * (i ? .0042 : .0012) }) }
    else this.sky.position.set(camera.position.x, 0, camera.position.z)
  }

  frame(world: World, dt: number) {
    const { doc, camera } = this, h = world.hero, { side } = doc
    this.time += dt
    this.shake = Math.max(0, this.shake - dt * 1.7)
    this.kick = Math.max(0, this.kick - dt * 7)
    this.squash += (1 - this.squash) * Math.min(1, dt * 11)
    this.film(world, dt)
    this.stack(world)

    const alive = new Set<number>(), target = doc.goal.win === 'laps' && world.gates.length ? world.gates[world.gate % world.gates.length] : null
    for (const a of world.actors) {
      const t = world.thing(a)
      if (!t || a.dead) continue
      const prize = ['collect', 'key', 'heal', 'shield', 'fast', 'win'].includes(t.touch), clock = this.time * 3 + a.id
      alive.add(a.id)
      if (a.hidden || Math.abs(a.x - h.x) > 42 || Math.abs(a.y - h.y) > 42) { const f = this.figures.get(a.id); if (f) f.root.visible = false; continue }
      const wobble = a.vx || a.vy ? Math.sin(this.time * 12 + a.id) * .06 : 0
      this.pose(a, t.art, {
        prize: prize && t.touch !== 'win', lift: prize && t.touch !== 'win' ? .16 + Math.sin(clock) * .07 : t.float && !side ? .4 + Math.sin(clock) * .1 : 0, sx: t.art === 'coin' && doc.look.style !== 'pixel' && doc.look.style !== 'lcd' ? Math.max(.12, Math.abs(Math.cos(clock * .8))) : 1 - wobble, sy: 1 + wobble,
        spin: prize && t.touch !== 'win' ? this.time * 2 : t.art === 'portal' ? undefined : undefined, flash: a.hit > 0, cart: t.move === 'race' || (t.touch === 'carry' && !side) || (doc.control === 'step' && vehicles.has(t.art) && doc.view === '3d'), raft: t.touch === 'carry' && !side, angle: t.move === 'race' ? a.angle : a.dir > 0 ? 0 : Math.PI,
      })
    }
    this.beacon.visible = !!target
    if (target) {
      this.at(target.x, target.y, .12, this.beacon.position)
      this.beacon.children[0].scale.setScalar(1 + Math.sin(this.time * 6) * .07)
      this.beacon.children[1].position.y = 2.2 + Math.sin(this.time * 5) * .22
      this.beacon.children[1].rotation.y = this.time * 2
    }
    for (const s of world.shots) {
      alive.add(s.id)
      if (s.kind === FOESHOT) {
        let f = this.figures.get(s.id)
        if (!f) { const root = new T.Group(), mesh = new T.Mesh(this.orb, this.foePaint); root.add(mesh); f = { root, art: 'spark', kind: 'cart', shadow: mesh, wheels: [], angle: 0, flash: false }; this.figures.set(s.id, f); this.scene.add(root) }
        this.at(s.x, s.y, side ? 0 : .6, f.root.position)
      } else this.pose(s, s.kind === BOMB ? 'bomb' : doc.hero.shot, { hide: s.kind !== BOMB && doc.view === 'eyes' && Math.hypot(s.x - h.x, s.y - h.y) < 1.7, lift: s.kind === BOMB ? 0 : side ? 0 : .42, flash: s.kind === BOMB && s.age > 40 && s.age % 14 < 4, sx: s.kind === BOMB ? 1 + Math.sin(s.age * .3) * .08 : 1 })
    }
    if (!h.hidden && doc.view !== 'eyes') {
      alive.add(h.id)
      const moving = Math.hypot(h.vx, h.vy), run = moving > .7 && (doc.control === 'walk' || (doc.control === 'run' && h.ground)) ? Math.abs(Math.sin(this.time * 12)) * .12 : 0
      this.pose(h, doc.hero.art, {
        lift: run + (h.hop ? Math.sin(h.hop.t * Math.PI) * .75 : 0), sy: this.squash * world.flip, sx: 2 - Math.max(.65, Math.min(1.35, this.squash)), hide: h.inv > 0 && h.inv % 10 < 4,
        cart: doc.control === 'drive', angle: h.angle, roll: doc.control === 'drive' ? 0 : side && doc.control === 'fly' ? -h.angle : side && doc.control === 'aim' ? -h.angle : undefined, spin: doc.control === 'step' ? -h.angle + Math.PI : undefined,
      })
      const f = this.figures.get(h.id)
      if (f?.card && side) f.card.material.rotation = doc.control === 'fly' ? -h.angle : doc.control === 'aim' ? -h.angle : doc.control === 'dash' && !h.ground ? .16 : -h.vx * .012
      if (h.drift || h.fast > 0) this.chips.push({ x: h.x - Math.cos(h.angle) * .5 + (Math.random() - .5) * .5, y: .1, z: h.y - Math.sin(h.angle) * .5 + (Math.random() - .5) * .5, vx: 0, vy: .8, vz: 0, life: .4, max: .4, size: .2, colour: new T.Color(h.fast > 0 ? 0xffa53c : 0xffffff) })
    }
    for (const [id, f] of this.figures) if (!alive.has(id)) { this.scene.remove(f.root); if (f.kind === 'cart' && f.mesh) f.mesh.traverse(n => (n as T.Mesh).geometry?.dispose()); this.figures.delete(id) }
    if (this.gun.children.length) {
      const sway = Math.hypot(h.vx, h.vy) > .6 ? Math.sin(this.time * 11) : 0
      this.gun.position.set(Math.min(.27, .27 * camera.aspect * 1.15) + sway * .008, -.24 + Math.abs(sway) * .012 - this.kick * .02, -.56 + this.kick * .1)
      if (doc.hero.power === 'slash') this.gun.rotation.set(-.5 - this.kick * .9, this.kick * .5, -.35 + this.kick * .9)
      else this.gun.rotation.x = this.kick * .16
    }

    let n = 0
    const turn = new T.Quaternion(), axis = new T.Vector3(.5, .7, .3).normalize(), size = new T.Vector3()
    for (const p of this.chips) {
      p.life -= dt
      if (p.life <= 0 || n >= 240) continue
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      p.vy -= (p.max > 2 ? 2.2 : 11) * dt
      if (!side && p.y < .05) { p.y = .05; p.vy = Math.abs(p.vy) * .35 }
      this.chipMesh.setMatrixAt(n, this.matrix.compose(this.point.set(p.x, p.y, p.z), turn.setFromAxisAngle(axis, p.life * 9 + p.size * 90), size.setScalar(p.size * Math.min(1, p.life / p.max * 1.6))))
      this.chipMesh.setColorAt(n++, p.colour)
    }
    this.chips = this.chips.filter(p => p.life > 0)
    this.chipMesh.count = n
    this.chipMesh.instanceMatrix.needsUpdate = true
    if (this.chipMesh.instanceColor) this.chipMesh.instanceColor.needsUpdate = true

    this.renderer.render(this.scene, this.camera)
    const c = this.overlay.getContext('2d')!, r = this.overlay.width / this.w
    c.setTransform(r, 0, 0, r, 0, 0)
    c.clearRect(0, 0, this.w, this.h)
    this.popups.draw(c, dt, (x, y) => this.project(x, y, side ? 0 : 1), 44, this.w)
    if (dt > .026 && this.quality > .55 && ++this.slow > 50) { this.slow = 0; this.quality *= .82; this.resize() }
    else if (dt < .02) this.slow = Math.max(0, this.slow - 1)
  }

  private project(x: number, y: number, up: number): [number, number] | null {
    const p = this.at(x, y, up, new T.Vector3()).project(this.camera)
    return p.z > 1 ? null : [(p.x + 1) / 2 * this.w, (1 - p.y) / 2 * this.h]
  }
  aimLine(world: World, launch: [number, number]) {
    const c = this.overlay.getContext('2d')!, h = world.hero, power = Math.min(1, Math.hypot(...launch)), a = Math.atan2(launch[1], launch[0]), v = 5 + this.doc.hero.jump * 1.9
    for (let i = 1; i <= 9; i++) {
      const t = i * .05 * (this.doc.side ? 1.5 : 1), p = this.project(h.x + Math.cos(a) * v * power * t, h.y + Math.sin(a) * v * power * t + (this.doc.side ? .5 * (12 + this.doc.hero.gravity * 6) * t * t : 0), .2)
      if (!p) continue
      c.globalAlpha = 1 - i / 11
      c.fillStyle = power > .75 ? '#ff7a5a' : '#ffffff'
      c.beginPath(); c.arc(p[0], p[1], Math.max(2, 8 - i * .6), 0, 7); c.fill()
    }
    c.globalAlpha = 1
  }
  toWorld(px: number, py: number): [number, number] {
    const ray = new T.Raycaster()
    ray.setFromCamera(new T.Vector2(px / this.w * 2 - 1, 1 - py / this.h * 2), this.camera)
    const hit = ray.ray.intersectPlane(new T.Plane(this.doc.side ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0), 0), new T.Vector3())
    return hit ? this.doc.side ? [hit.x, -hit.y] : [hit.x, hit.z] : [0, 0]
  }
}
