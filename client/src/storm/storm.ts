import * as T from 'three'
import { Brush, grindStuff, look, newAir } from './air.ts'
import { CHEAPEST, Finish, Pace, type Grade, type Print } from './finish.ts'
import { catchesRain, Rain, type RainLook } from './rain.ts'
import { Sea, type SeaLook } from './sea.ts'
import { Sky, type Palette } from './sky.ts'
import { Surfaces } from './surface.ts'

export interface StormLook {
  palette: Palette
  clear?: string; radius?: number; sunAt?: [number, number, number]; eye?: [number, number, number, number]
  sea?: SeaLook & { level: number }
  rain?: RainLook
  // How thick the distance mist is, how fast it thins out with height, and the height it sits at.
  mist?: [thick: number, thin: number, base: number]
  grade?: Grade
  film?: boolean
  print?: Print
  calm?: boolean; touch?: boolean
}
interface Lamp { at: [number, number, number]; tint: number; power: number; reach?: number; haze?: number; shadow?: boolean }

// One storm over one scene: the sky and its light, the sea, the lamp, the rain, the mist and the finished picture.
export class Storm {
  readonly air = newAir()
  readonly brush: Brush
  readonly sky: Sky
  readonly surfaces: Surfaces
  readonly sea: Sea | null = null
  readonly rain: Rain | null = null
  readonly finish: Finish
  readonly pace: Pace
  // Lightning as a light of its own, from wherever it struck.
  readonly strike = new T.DirectionalLight(0xb9ccff, 0)
  readonly lamp = new T.PointLight(0xffa050, 0, 30, 1.7)
  private readonly renderer: T.WebGLRenderer
  private readonly scene: T.Scene
  private readonly stuff: { stuff: T.WebGLRenderTarget; ripple: T.WebGLRenderTarget }
  private readonly focus = new T.Vector3()
  private readonly options: StormLook
  // Stands in for the sea while that layer is held back.
  private flat?: T.Mesh<T.BufferGeometry, T.Material>
  private lampPower = 0
  private w = 1
  private h = 1
  private ratio = 1
  private rainy = 1
  private frames = 0
  private gone = false
  private readonly glow: number
  private readonly again = () => this.brush.again()
  time = 0
  // How far back a game filmed through a long lens stands, see `reach` in air.ts.
  runUp = 0
  // The height of the sea. A mountain keeps sinking towards it, so it may move.
  tide = -999

  constructor(renderer: T.WebGLRenderer, scene: T.Scene, options: StormLook) {
    const { palette, clear, radius, sunAt, eye, print, sea, rain, mist = [.012, .09, 0], grade, film, calm, touch } = this.options = options, { air } = this
    this.renderer = renderer
    this.scene = scene
    // Asking about errors makes the browser wait for every shader in turn. Players get one check at the end instead, in `ready`.
    renderer.debug.checkShaderErrors = !import.meta.env.PROD
    renderer.domElement.addEventListener('webglcontextrestored', this.again)
    this.brush = new Brush(renderer)
    this.stuff = grindStuff(this.brush)
    air.uStuff.value = this.stuff.stuff.texture
    air.uRipple.value = this.stuff.ripple.texture
    this.sky = new Sky(this.brush, air, { clear, radius, calm, eye })
    if (sunAt) this.sky.uniforms.uSunAt.value.set(...sunAt).normalize()
    this.sky.set(palette)
    this.surfaces = new Surfaces(this.brush, air, touch ? 256 : 512)
    this.finish = new Finish(this.brush, grade, film, print)
    this.glow = this.finish.grade.uGlow.value
    this.pace = new Pace(level => this.settle(level))
    air.uSkyPower.value = look.sky
    air.uWet.value = look.rain
    air.uMist.value.set(mist[0] * look.mist, mist[1], mist[2], 0)
    air.uKeyAt.value.copy(this.sky.uniforms.uSunAt.value)
    scene.add(this.sky.dome, this.strike, this.strike.target, this.lamp)
    this.tide = sea?.level ?? -999
    if (sea && look.water) { this.sea = new Sea(air, sea); scene.add(this.sea.mesh); this.sea.follow(0, 0, sea.level) }
    else if (sea) { this.flat = new T.Mesh(new T.CircleGeometry(900, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(sea.deep).lerp(new T.Color(sea.shallow), .45), fog: false })); this.flat.position.y = sea.level; scene.add(this.flat) }
    if (rain && look.rain) { this.rain = new Rain(renderer, air, { ...rain, level: sea?.level ?? -999, drops: Math.round((rain.drops ?? 2600) * (touch ? .5 : 1)), splashes: Math.round((rain.splashes ?? 900) * (touch ? .6 : 1)) }); scene.add(this.rain.group) }
  }
  // Anything given here is wet, and drops bounce off it.
  land<O extends T.Object3D>(thing: O) { return catchesRain(thing) }
  light({ at, tint, power, reach = 30, haze = .02 }: Lamp) {
    this.lamp.position.set(...at)
    this.lamp.color.setHex(tint)
    this.lamp.distance = reach
    this.lampPower = power * look.lamp
    this.air.uLampHaze.value = haze * look.lamp * look.mist
    return this.lamp
  }
  set lampLevel(n: number) { this.lampPower = n * look.lamp }
  resize(w: number, h: number, ratio: number) {
    this.w = w; this.h = h; this.ratio = ratio
    ratio *= this.pace.scale
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.finish.resize(w * ratio, h * ratio, this.pace.level > 2 ? 0 : this.pace.level > 1 || this.options.touch ? 2 : 4)
  }
  private settle(level: number) {
    this.rainy = [1, 1, .7, .5, .35, .25][level]
    this.finish.grade.uGlow.value = level > 3 ? 0 : this.glow
    // Shadows follow every third frame when time is short. Nobody sees that, and no shader has to change for it.
    this.renderer.shadowMap.autoUpdate = level < 3
    if (this.rain) this.rain.every = level > 1 ? 4 : 2
    this.resize(this.w, this.h, this.ratio)
  }
  // Moves the weather on and works out the light for this frame. `focus` is what the camera is about.
  // `middle` is given by games filmed through a long lens, see `reach` in air.ts.
  // `front` is the eye that films the rain, when that is not `camera`.
  frame(dt: number, focus: T.Vector3, camera: T.Camera, lean?: T.Vector3, middle?: T.Vector3, front = camera) {
    const { air, sky, strike, lamp } = this
    this.time += dt
    air.uTime.value = this.time
    if (!this.renderer.shadowMap.autoUpdate) this.renderer.shadowMap.needsUpdate = this.frames % 3 === 0
    this.frames++
    this.focus.copy(focus)
    sky.dome.position.copy(camera.position)
    sky.frame(this.time, look.sky)
    strike.position.set(sky.uniforms.uBolt.value.x, .55, sky.uniforms.uBolt.value.z).multiplyScalar(60).add(focus)
    strike.target.position.copy(focus)
    strike.intensity = sky.flash * 1.1 * look.sky
    // A flame breathes: three slow waves that never line up.
    const t = this.time, flicker = 1 + Math.sin(t * 7.3) * .035 + Math.sin(t * 11.9 + 1) * .03 + Math.sin(t * 3.1 + 2) * .045
    lamp.intensity = this.lampPower * flicker
    air.uLampAt.value.copy(lamp.position)
    air.uLampTint.value.copy(lamp.color).multiplyScalar(lamp.intensity * .2)
    if (this.sea) this.sea.follow(camera.position.x, camera.position.z, this.tide)
    if (this.flat) this.flat.position.set(camera.position.x, this.tide - (this.options.sea?.flood ? .7 : 0), camera.position.z)
    const tall = this.h * this.ratio * this.pace.scale, pixel = front instanceof T.OrthographicCamera ? (front.bottom - front.top) / front.zoom / tall : 2 * Math.tan((front as T.PerspectiveCamera).fov * Math.PI / 360) / tall
    if (this.rain) { this.rain.uniforms.uLevel.value = this.tide; this.rain.uniforms.uRain.value = this.rainy * (this.options.rain?.amount ?? 1); this.rain.frame(this.scene, this.focus, pixel, lean, camera.position, middle) }
  }
  render(camera: T.Camera, front?: T.Camera) {
    const { uMist, uLampHaze } = this.air, thick = uMist.value.x, glow = uLampHaze.value
    // With a second eye, the first one only films the background, from close by.
    uMist.value.w = front ? 0 : this.runUp
    this.finish.render(this.scene, camera, this.time, front && (() => { uMist.value.x = uLampHaze.value = 0; uMist.value.w = this.runUp; return front }))
    uMist.value.x = thick
    uLampHaze.value = glow
  }
  // Prepares every shader without holding up the page. Many graphics drivers only finish one when it first draws something,
  // so then everything is drawn once, too small to see. Nothing that turns up later in a round makes it stutter.
  // It ends with a short test of how fast this machine is, on whole frames as the game draws them with `draw`.
  // Answers how many milliseconds the cheapest picture would take.
  // A single still only needs its shaders, so it leaves `draw` out.
  async ready(camera: T.Camera, draw?: () => void, front?: T.Camera) {
    const { renderer, finish, scene } = this, undo: (() => void)[] = [], gl = renderer.getContext(), paints = new Set<T.Material>()
    renderer.setRenderTarget(finish.target)
    for (const eye of front ? [camera, front] : [camera]) for (const paint of renderer.compile(scene, eye)) paints.add(paint)
    renderer.setRenderTarget(null)
    const built = (paint: T.Material) => (renderer.properties.get(paint) as { currentProgram?: { isReady: () => boolean } }).currentProgram?.isReady() ?? true
    // Somebody may leave while this is still going on.
    while (!this.gone && ![...paints].every(built)) await new Promise(done => setTimeout(done, 8))
    if (this.gone) return 0
    if (renderer.info.programs?.some(p => !gl.getProgramParameter((p as unknown as { program: WebGLProgram }).program, gl.LINK_STATUS))) throw new Error('These graphics cannot draw this scene')
    if (!draw) return 0
    scene.traverse(o => {
      if ((o as T.Light).isLight) return
      if (!o.visible) { o.visible = true; undo.push(() => { o.visible = false }) }
      if (o.frustumCulled) { o.frustumCulled = false; undo.push(() => { o.frustumCulled = true }) }
      if (o instanceof T.InstancedMesh && !o.count) { o.count = 1; o.setMatrixAt(0, nowhere); o.instanceMatrix.needsUpdate = true; undo.push(() => { o.count = 0 }) }
    })
    this.frame(0, new T.Vector3(), camera)
    this.render(camera, front)
    undo.forEach(run => run())
    // Reading one pixel back waits until the whole picture is done. The quickest of a few counts, the others had company.
    const pixel = new Uint8Array(4), timed = () => { const from = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return performance.now() - from }
    timed()
    let best = Infinity
    // A slow card gets half a second to wake up before anything is decided about it.
    for (let i = 0, began = performance.now(); i < 3 || (best * CHEAPEST > 6 && performance.now() - began < 500); i++) best = Math.min(best, timed())
    this.pace.start(best)
    return best * CHEAPEST
  }
  dispose() {
    this.gone = true
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.again)
    this.sky.dispose()
    this.surfaces.dispose()
    this.sea?.dispose()
    this.flat?.geometry.dispose()
    this.flat?.material.dispose()
    this.rain?.dispose()
    this.finish.dispose()
    this.stuff.stuff.dispose()
    this.stuff.ripple.dispose()
    this.brush.dispose()
  }
}
const nowhere = new T.Matrix4().makeScale(0, 0, 0)
