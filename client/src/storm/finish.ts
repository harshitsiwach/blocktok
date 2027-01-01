import * as T from 'three'
import { canFloat, look, pass, type Brush } from './air.ts'

// How the finished picture is developed. Shadows and lights are tints around 1, everything else is an amount.
export interface Grade { exposure?: number; contrast?: number; colour?: number; shadows?: [number, number, number]; lights?: [number, number, number]; edge?: number; grain?: number; bloom?: number; from?: number; was?: number }

// How an art style puts its picture on paper: big square pixels, four shades on a little screen, or ink with printed dots.
export interface Print { kind: 'pixel' | 'lcd' | 'ink'; shades?: number[] }
const prints = { none: 0, pixel: 1, lcd: 2, ink: 3 }

// Draws the scene with room to spare above white, lets the bright parts glow, then develops it like film.
export class Finish {
  private readonly renderer: T.WebGLRenderer
  private readonly brush: Brush
  private readonly stage: T.WebGLRenderTarget
  private readonly steps: T.WebGLRenderTarget[] = []
  private readonly first: T.ShaderMaterial
  private readonly down: T.ShaderMaterial
  private readonly up: T.ShaderMaterial
  private readonly last: T.ShaderMaterial
  // Without its own glow and grade a game is shown the way it was before, `was` being the glow it already had.
  constructor(brush: Brush, { exposure = 1, contrast = 1.06, colour = 1.05, shadows = [.94, .99, 1.1], lights = [1.05, 1, .95], edge = .32, grain = .022, bloom = .8, from = .85, was = 0 }: Grade = {}, film = false, print?: Print) {
    const { renderer } = this.brush = brush, type = canFloat(renderer) ? T.HalfFloatType : T.UnsignedByteType
    this.renderer = renderer
    this.stage = new T.WebGLRenderTarget(4, 4, { type, samples: 4, minFilter: T.LinearFilter, magFilter: T.LinearFilter })
    if (print?.kind === 'ink') this.stage.depthTexture = new T.DepthTexture(4, 4)
    for (let i = 0; i < 5; i++) this.steps.push(new T.WebGLRenderTarget(4, 4, { type, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }))
    const u = () => ({ uMap: { value: null as T.Texture | null }, uTexel: { value: new T.Vector2() } })
    // One pixel that went wrong in some shader must never spread over the picture. Anything that is not a sensible number becomes black.
    const sound = 'vec3 sound(vec3 c){ return vec3(c.r >= 0. && c.r < 6e4 ? c.r : 0., c.g >= 0. && c.g < 6e4 ? c.g : 0., c.b >= 0. && c.b < 6e4 ? c.b : 0.); }', box = `${sound} uniform sampler2D uMap; uniform vec2 uTexel; vec3 tap(vec2 o){ return sound(texture(uMap, at + o * uTexel).rgb); }`
    // A single very bright pixel must not blink, so each tap counts less the brighter it is.
    this.first = pass(`${box} uniform float uFrom; vec4 fair(vec3 c){ float l = max(c.r, max(c.g, c.b)); c = min(c, vec3(24.)) * (smoothstep(uFrom * .7, uFrom * 1.5, l) * .96 + .04); return vec4(c, 1.) / (1. + l); }
      void main(){ vec4 s = fair(tap(vec2(-1, -1))) + fair(tap(vec2(1, -1))) + fair(tap(vec2(-1, 1))) + fair(tap(vec2(1, 1))) + fair(tap(vec2(0))) * 1.5; gl_FragColor = vec4(s.rgb / s.a, 1.); }`, { ...u(), uFrom: { value: from } })
    this.down = pass(`${box} void main(){ vec3 c = tap(vec2(0)) * .2 + (tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1))) * .125 + (tap(vec2(-2, 0)) + tap(vec2(2, 0)) + tap(vec2(0, -2)) + tap(vec2(0, 2))) * .075; gl_FragColor = vec4(c, 1.); }`, u())
    this.up = pass(`${box} void main(){ vec3 c = tap(vec2(0)) * 4. + (tap(vec2(-1, 0)) + tap(vec2(1, 0)) + tap(vec2(0, -1)) + tap(vec2(0, 1))) * 2. + tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1)); gl_FragColor = vec4(c / 16. * .86, 1.); }`, u(), { blending: T.AdditiveBlending, transparent: true })
    this.last = pass(`${sound} uniform sampler2D uMap, uBloom; uniform float uGlow, uGrade, uExposure, uContrast, uColour, uEdge, uGrain, uTime, uDot; uniform sampler2D uDepth; uniform vec2 uLens, uSize; uniform int uPrint;
      // Ink is drawn where one thing stands in front of another.
      float away(vec2 p){ float z = texture(uDepth, p).r * 2. - 1.; return uLens.x > 0. ? 2. * uLens.x * uLens.y / (uLens.y + uLens.x - z * (uLens.y - uLens.x)) : 0.; }
      float outline(vec2 p){ vec2 e = vec2(max(1., uDot * .34)) / uSize; float m = away(p), a = away(p + vec2(e.x, 0.)), b = away(p - vec2(e.x, 0.)), c = away(p + vec2(0., e.y)), d = away(p - vec2(0., e.y)); return smoothstep(.1, .3, max(abs(a + b - 2. * m), abs(c + d - 2. * m))); } uniform vec3 uShade, uLight, uTones[4];
      // The last touch belongs to the art style and is there whatever else is switched off.
      vec3 printed(vec3 s){
        if (uPrint == 0) return s;
        vec2 cell = gl_FragCoord.xy / uDot, f = fract(cell), i = floor(cell); float l = dot(s, vec3(.299, .587, .114)), bayer = mod(i.x + i.y * 2., 4.) * .25 + mod(floor(i.x * .5) + floor(i.y * .5) * 2., 4.) * .0625;
        if (uPrint == 1) return floor(s * 22. + bayer * .8) / 22.;
        if (uPrint == 2) { vec3 c = uTones[int(clamp(floor(pow(l, .8) * 4.1 + bayer * .34 - .17), 0., 3.))]; return c * (1. - .1 * max(step(.86, f.x), step(.86, f.y))); }
        vec2 r = mat2(.707, -.707, .707, .707) * gl_FragCoord.xy / (uDot * .62); float d = length(fract(r) - .5); s *= mix(1., .7, smoothstep(.44, .1, l) * smoothstep(.36, .3, d)); return mix(s, vec3(.075, .06, .09), outline(at));
      }
      vec3 film(vec3 x){ x *= .6; return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      // Holds on to colour in the middle and lets the very brightest run to white, the way film does.
      vec3 rolled(vec3 x){ float top = max(x.r, max(x.g, x.b)); x = mix(x, vec3(top), .62 * smoothstep(1.2, 9., top)); x = x / (1. + max(0., top - .8) * .3); return 1. - exp(-x * 1.36); }
      vec3 screen(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
      float speck(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
      void main(){
        vec2 at2 = uPrint == 1 || uPrint == 2 ? (floor(gl_FragCoord.xy / uDot) + .5) * uDot / uSize : at;
        vec3 c = sound(texture(uMap, at2).rgb); if (uGlow > 0.) c += texture(uBloom, at2).rgb * uGlow;
        if (uGrade <= 0.) { gl_FragColor = vec4(printed(screen(${film ? 'film(c * 1.12)' : 'clamp(c, 0., 1.)'})), 1.); return; }
        vec2 p = at - .5; p.x *= mix(1., uSize.x / uSize.y, .35); c *= uExposure * (1. - uEdge * smoothstep(.18, .86, length(p)));
        c = rolled(c); float l = dot(c, vec3(.2126, .7152, .0722));
        c = mix(c * uShade, c * uLight, smoothstep(.06, .62, l)); c = max(vec3(0.), mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, uColour));
        vec3 s = screen(c); s = clamp((s - .46) * uContrast + .46, 0., 1.); s += (speck(gl_FragCoord.xy) - .5) * uGrain * (1. - .6 * l) + (speck(gl_FragCoord.xy + 7.) - .5) / 255.;
        gl_FragColor = vec4(printed(s), 1.);
      }`, { ...u(), uBloom: { value: this.steps[0].texture }, uGlow: { value: look.bloom ? bloom : was }, uGrade: { value: look.grade }, uExposure: { value: exposure }, uContrast: { value: contrast }, uColour: { value: colour }, uEdge: { value: edge }, uGrain: { value: grain }, uTime: { value: 0 }, uDot: { value: 4 }, uDepth: { value: this.stage.depthTexture }, uLens: { value: new T.Vector2() }, uPrint: { value: prints[print?.kind ?? 'none'] }, uTones: { value: (print?.shades ?? [0, 0, 0, 0]).map(hex => new T.Vector3().setFromColor(new T.Color().setHex(hex, T.LinearSRGBColorSpace))) }, uShade: { value: new T.Vector3(...shadows) }, uLight: { value: new T.Vector3(...lights) }, uSize: { value: new T.Vector2(1, 1) } })
  }
  get target() { return this.stage }
  // The size of one printed dot, in real pixels.
  set dot(n: number) { this.last.uniforms.uDot.value = Math.max(1, Math.round(n)) }
  get grade() { return this.last.uniforms as Record<'uExposure' | 'uGlow' | 'uContrast' | 'uColour', { value: number }> }
  resize(w: number, h: number, samples = 4) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h))
    if (this.stage.samples !== samples) { this.stage.dispose(); this.stage.samples = samples }
    this.stage.setSize(w, h)
    this.last.uniforms.uSize.value.set(w, h)
    for (const step of this.steps) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); step.setSize(w, h) }
  }
  // `front` is a second eye whose picture goes on top of the first, for games that are drawn without perspective.
  render(scene: T.Scene, camera: T.Camera, time: number, front?: () => T.Camera) {
    const { renderer, brush, stage, steps, first, down, up, last } = this, put = (m: T.ShaderMaterial, from: T.WebGLRenderTarget, to: T.WebGLRenderTarget | null) => { m.uniforms.uMap.value = from.texture; m.uniforms.uTexel.value.set(1 / from.width, 1 / from.height); brush.draw(m, to) }
    renderer.setRenderTarget(stage)
    renderer.render(scene, camera)
    if (front) {
      const clears = renderer.autoClear
      renderer.autoClear = false
      renderer.clearDepth()
      renderer.render(scene, front())
      renderer.autoClear = clears
    }
    if (last.uniforms.uGlow.value > 0) {
      put(first, stage, steps[0])
      for (let i = 1; i < steps.length; i++) put(down, steps[i - 1], steps[i])
      const clears = renderer.autoClear
      renderer.autoClear = false
      for (let i = steps.length - 1; i > 0; i--) put(up, steps[i], steps[i - 1])
      renderer.autoClear = clears
    }
    const lens = (front?.() ?? camera) as T.PerspectiveCamera
    last.uniforms.uLens.value.set(lens.near, lens.far)
    last.uniforms.uTime.value = time % 61
    put(last, stage, null)
    renderer.setRenderTarget(null)
  }
  dispose() { this.stage.dispose(); this.steps.forEach(s => s.dispose()); for (const m of [this.first, this.down, this.up, this.last]) m.dispose() }
}

// Each step down: how wide the picture is drawn, and roughly what that leaves of the time the full one takes.
const scales = [1, .86, .74, .64, .56, .5], costs = [1, .78, .58, .44, .32, .26], LAST = scales.length - 1, LATE = .0185
export const CHEAPEST = costs[LAST]
// Keeps a game at 60 frames a second. It starts with what the machine managed in a short test, sharpens while frames come on time,
// and draws less whenever they come late.
export class Pace {
  level = 0
  private seen = 0
  private late = 0
  private calm = 0
  private mean = 0
  private before = 0
  private from = 0
  private climbing = false
  private climbed = false
  private span = 0
  private misses = 0
  private readonly apply: (level: number) => void
  constructor(apply: (level: number) => void) { this.apply = apply }
  get scale() { return scales[this.level] }
  // Picks the best picture this machine can draw in time, from how many milliseconds a full one took.
  start(ms: number) {
    const level = costs.findIndex(cost => ms * cost < 12.5)
    this.set(level < 0 ? LAST : level)
    this.climbing = this.level > 0
  }
  private set(level: number) { if (level !== this.level) this.apply(this.level = level) }
  // Loading and switching tabs make single long frames. Only a run of them counts.
  sample(dt: number) {
    if (dt <= 0 || dt > .25 || ++this.seen < 40) return
    if (this.climbing) return this.climb(dt)
    this.mean += (dt - this.mean) * (this.mean ? .05 : 1)
    if (dt > LATE) { this.late += Math.min(3, dt / .0167 - .9); this.calm = 0 } else if (++this.calm > 20) this.late = Math.max(0, this.late - .25)
    if (this.late < 12) return
    this.late = 0
    this.seen = 10
    if (!this.before) { this.before = this.mean; this.from = this.level }
    if (this.level < LAST) return this.set(this.level + 1)
    // When even the cheapest picture is no faster, the screen itself is slow, as it is on battery saver. Then the quality comes back, and a minute passes before the next try.
    if (this.mean > this.before * .9) { this.set(this.from); this.seen = -3600 }
    this.before = 0
  }
  // A graphics card that was asleep a moment ago does badly in the test. So every second without late frames earns a sharper picture, until one turns out to be too much.
  private climb(dt: number) {
    this.span += dt
    if (dt > LATE && ++this.misses > 2) { this.climbing = false; if (this.climbed) this.set(this.level + 1); return }
    if (this.span < .9) return
    this.span = this.misses = 0
    this.climbed = true
    this.set(this.level - 1)
    this.climbing = this.level > 0
  }
}
