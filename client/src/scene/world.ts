import * as T from 'three'
import type { Flight } from '../../../shared/flight.ts'
import { Course } from './course.ts'
import { createCraft } from './craft.ts'
import { flareTexture } from './drive.ts'
import { LiteView } from './lite.ts'

const options: WebGLContextAttributes = { alpha: true, antialias: true, powerPreference: 'high-performance' }
export type View = Pick<World, 'motion' | 'changeShip' | 'menu' | 'race' | 'dispose'> & { course?: Course }

export function createView(canvas: HTMLCanvasElement): View {
  const context = canvas.getContext('webgl2', options)
  return context ? new World(canvas, context) : new LiteView(canvas)
}

export class World {
  readonly renderer: T.WebGLRenderer
  readonly scene = new T.Scene()
  readonly glow = flareTexture()
  readonly lobby = new T.OrthographicCamera(-10, 10, 6, -6, .1, 100)
  readonly course = new Course(this.glow)
  private crafts = new Map<number, ReturnType<typeof createCraft>>()
  private ship = this.getShip(0)
  private clock = 0
  private appear = 1
  private pointer = new T.Vector2()
  private cursor = new T.Vector2()
  motion = true

  constructor(canvas: HTMLCanvasElement, context?: WebGL2RenderingContext) {
    this.renderer = new T.WebGLRenderer({ canvas, context, ...options })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFShadowMap
    const sunlight = new T.DirectionalLight(0xffecdd, 2.55)
    sunlight.position.set(3, 8, -5)
    sunlight.shadow.mapSize.set(1024, 1024)
    Object.assign(sunlight.shadow.camera, { left: -7, right: 7, bottom: -7, top: 7, near: .5, far: 22 })
    sunlight.shadow.normalBias = .016
    sunlight.shadow.bias = -.00022
    sunlight.castShadow = true
    const rim = new T.DirectionalLight(0xff8475, 3.6)
    rim.position.set(-6, 2, -1)
    const bounce = new T.DirectionalLight(0x619cff, 2.5)
    bounce.position.set(1, 1, 5)
    this.scene.add(new T.HemisphereLight(0xd5e3ff, 0xa582e0, 1.46), sunlight, rim, bounce,
      this.ship.group, this.course.root)
    this.lobby.position.set(11, 7.9, 7.25)
    this.lobby.lookAt(0, 0, 0)
    this.lobby.rotateZ(-.156)
    window.addEventListener('resize', this.resize)
    window.addEventListener('pointermove', this.mouse)
    this.resize()
  }

  private getShip(index: number) {
    if (!this.crafts.has(index)) {
      const craft = createCraft(index, this.glow)
      craft.group.children[0].castShadow = craft.group.children[0].receiveShadow = true
      craft.group.children[1].castShadow = true
      this.crafts.set(index, craft)
    }
    return this.crafts.get(index)!
  }

  changeShip(index: number) {
    const next = this.getShip(index)
    if (next === this.ship) return
    this.scene.remove(this.ship.group)
    this.ship = next
    this.scene.add(next.group)
    this.appear = 0
  }

  private mouse = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    this.cursor.set(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5)
  }

  private resize = () => {
    const w = innerWidth, h = innerHeight, aspect = w/h
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio, Math.sqrt(3200000 / (w*h))))
    this.renderer.setSize(w, h, false)
    const portrait = aspect < 1.02
    const pixels = portrait ? Math.min(w * .87, h * .575) : Math.min(w * .476, h * .93)
    const width = 10.95 * w / pixels, height = width / aspect
    const left = width * (portrait ? .469 : .707)
    const top = height * (portrait ? .463 : .49)
    Object.assign(this.lobby, { left: -left, right: width - left, top, bottom: top - height })
    this.lobby.updateProjectionMatrix()
  }

  menu(dt: number) {
    this.course.root.visible = false
    this.clock += dt
    const t = this.motion ? this.clock : 0
    this.pointer.lerp(this.cursor, 1 - Math.exp(-dt*3))
    const { x, y } = this.pointer
    this.appear = Math.min(1, this.appear + dt * 2.6)
    const offset = this.motion ? (1 - this.appear) ** 3 : 0
    const ship = this.ship.group
    ship.visible = true
    ship.position.set(0, Math.sin(t*1.4) * .105, offset * 1.38)
    ship.rotation.set(-.045 + Math.cos(t*.8) * .02, (this.motion ? x * .19 : 0) - .13 * offset,
      .035 + Math.sin(t*.83) * .026 + (this.motion ? y * .1 : 0) - .2 * offset)
    ship.scale.setScalar(1)
    this.ship.update(t, false, 0)
    this.renderer.render(this.scene, this.lobby)
  }

  race(f: Flight, dt: number) {
    this.course.root.visible = true
    this.clock += dt
    const power = this.course.render(f, this.ship.group, dt, this.motion)
    this.ship.update(this.clock, true, power)
    this.renderer.render(this.scene, this.course.camera)
  }

  dispose() {
    window.removeEventListener('resize', this.resize)
    window.removeEventListener('pointermove', this.mouse)
    for (const craft of this.crafts.values()) this.scene.add(craft.group)
    this.scene.traverse(obj => {
      if (obj instanceof T.Mesh || obj instanceof T.Sprite) {
        obj.geometry.dispose()
        obj.material.map?.dispose()
        obj.material.dispose()
      }
      if (obj instanceof T.DirectionalLight) obj.dispose()
    })
    this.renderer.dispose()
  }
}
