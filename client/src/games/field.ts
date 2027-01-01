import * as T from 'three'
import type { Simulation } from '../../../shared/arcade.ts'
import type { Session } from '../session.ts'
import { PATIENCE } from '../storm/able.ts'
import { dice } from '../storm/air.ts'
import { Eye } from '../storm/eye.ts'
import { crowd, join, put, rod, slab } from '../storm/parts.ts'
import { Storm, type StormLook } from '../storm/storm.ts'
import type { Recipe } from '../storm/surface.ts'

type Board = Exclude<Simulation, { kind: 'nova' }>
// What a game adds to its storm. Everything is given in screen pixels first, so each piece stands exactly where it has always been.
export interface Scenery { resize: (w: number, h: number) => void; frame: (dt: number) => void; front?: T.Camera }
export interface Field { draw: (dt: number) => void; resize: (w: number, h: number) => void; dispose: () => void }

const facade: Recipe = { low: 0x1a2036, high: 0x3c4870, groove: 0x0a0d18, grid: 'panels', cells: [4, 6], gap: .03, deep: .3, bumps: [12, .12], dirt: .5, rough: [.6, .2], metal: [.2, .3], seed: 71 }
// Lit windows on black, so only the glass gives light.
export function windows(tone: string[], lit = .3) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d')!, roll = dice(5)
  canvas.width = canvas.height = 512
  c.fillRect(0, 0, 512, 512)
  for (let y = 0; y < 24; y++) for (let x = 0; x < 20; x++) if (roll() < lit) { c.globalAlpha = .35 + roll() * .65; c.fillStyle = tone[Math.floor(roll() * tone.length)]; c.fillRect(x * 25.6 + 6, y * 21.3 + 5, 13, 11) }
  const t = new T.CanvasTexture(canvas)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
// A city of towers with setbacks, plant rooms and masts. `place` gives the spot, width and height of each.
export function skyline(storm: Storm, n: number, place: (i: number, roll: () => number) => [x: number, y: number, z: number, wide: number, high: number], tones = ['#ffd58a', '#ffb45e', '#9fd8ff'], glow = 1.3) {
  const roll = dice(23), skin = storm.surfaces.wear(facade, { tile: 34, box: true, emissive: 0xffffff, glow, soak: .4 }), m = new T.Matrix4(), q = new T.Quaternion(), v = new T.Vector3(), s = new T.Vector3(), map = windows(tones)
  skin.emissiveMap = map
  const block = crowd(new T.BoxGeometry(1, 1, 1), skin, n * 3, false), mast = crowd(join([put(rod(.5, 1, 6, .2), 0, .5, 0)]), skin, n, false)
  for (let i = 0; i < n; i++) {
    const [x, y, z, wide, high] = place(i, roll), deep = wide * (.8 + roll() * .4)
    for (const [k, w, h] of [[0, 1, .74], [1, .8, .9], [2, .5, 1]]) if (roll() < [1, .8, .6][k]) block.setMatrixAt(block.count++, m.compose(v.set(x + (roll() - .5) * wide * (1 - w) * .6, y + high * h / 2, z), q.identity(), s.set(wide * w, high * h, deep * w)))
    if (roll() < .5) mast.setMatrixAt(mast.count++, m.compose(v.set(x, y + high * .96, z), q.identity(), s.set(wide * .05, high * .22, wide * .05)))
  }
  const root = new T.Group()
  root.add(block, mast)
  return { root, map }
}
export const railing = (wide: number, high: number, step: number) => join([put(slab(wide, .06, .06, .02), 0, high, 0), put(slab(wide, .04, .04, .015), 0, high * .5, 0), ...Array.from({ length: Math.round(wide / step) + 1 }, (_, i) => put(slab(.05, high, .05, .015), i * step - wide / 2, high / 2, 0))])

export type Build<K extends Board['kind']> = (kit: { storm: Storm; scene: T.Scene; eye: Eye; game: Extract<Board, { kind: K }>; session: Session }) => Scenery
const scenes = {
  stack: () => import('./stack3d.ts'), reef: () => import('./reef3d.ts'), beat: () => import('./beat3d.ts'), hoops: () => import('./hoops3d.ts'),
} satisfies { [K in Board['kind']]: () => Promise<{ weather: StormLook; build: Build<K> }> }

export async function openField(canvas: HTMLCanvasElement, game: Board, session: Session): Promise<Field> {
  const { weather, build } = await scenes[game.kind](), touch = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const renderer = new T.WebGLRenderer({ canvas, alpha: false, powerPreference: 'high-performance' }), scene = new T.Scene(), eye = new Eye(), storm = new Storm(renderer, scene, { ...weather, touch, calm })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const view = (build as unknown as Build<Board['kind']>)({ storm, scene, eye, game: game as never, session }), focus = new T.Vector3()
  const resize = (w: number, h: number) => { view.resize(w, h); storm.resize(w, h, Math.min(devicePixelRatio, touch ? 1.5 : 2, Math.sqrt(3_200_000 / (w * h)))) }
  resize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight))
  view.frame(0)
  const draw = (dt: number) => {
    view.frame(dt)
    eye.camera.updateMatrixWorld()
    storm.frame(dt, focus.copy(scene.userData.focus ?? eye.camera.position), view.front ?? eye.camera)
    storm.render(eye.camera, view.front)
    storm.pace.sample(dt)
  }
  const field: Field = {
    resize, draw,
    dispose() {
      scene.traverse(node => { const mesh = node as T.Mesh; mesh.geometry?.dispose(); for (const m of [mesh.material].flat()) if (m) { (m as T.MeshBasicMaterial).map?.dispose(); (m as T.MeshStandardMaterial).emissiveMap?.dispose(); m.dispose() } })
      storm.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
  try { if (await storm.ready(eye.camera, () => draw(0), view.front) > PATIENCE) throw new Error('Too slow here') } catch (e) { field.dispose(); throw e }
  return field
}
