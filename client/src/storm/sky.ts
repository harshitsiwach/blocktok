import * as T from 'three'
import { canFloat, globe, pass, type Air, type Brush } from './air.ts'

// The colours of one storm. `low`, `mid` and `high` are the clear sky showing through, `dark` and `lit` the clouds.
export interface Palette {
  low: number; mid: number; high: number; sun: number; dark: number; lit: number; under: number; flash?: number
  // How closed the clouds are, how bright the whole sky is, and how much light breaks through low on the horizon.
  // `eye` is a break in the clouds: a direction and how wide it opens.
  cover?: number; power?: number; gap?: number; stars?: number
}
const plainSky = 'vec3 clearSky(vec3 d){ float y = d.y; vec3 c = mix(uLow, uMid, smoothstep(-.02, .3, y)); c = mix(c, uHigh, smoothstep(.25, .85, y)); float a = max(0., dot(d, uSunAt)); return c + uSunTint * (pow(a, 6.) * .22 + pow(a, 60.) * .5 + smoothstep(.9982, .9988, a) * 2.); }'

const skyCode = (clear: string) => /* glsl */`
uniform float uTime, uCover, uPower, uGap, uStars, uBoltSeed; uniform vec3 uLow, uMid, uHigh, uSunTint, uDark, uLit, uUnder, uFlashTint, uSunAt; uniform vec4 uBolt, uEye; uniform vec2 uWind; uniform sampler2D uStuff;
${globe}
${clear}
float speck(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 stormSky(vec3 d){
  vec3 open = clearSky(d);
  if (uCover <= 0.) return open;
  float y = max(d.y, 0.), toSun = max(0., dot(d, uSunAt)), hole = uEye.w > 0. ? smoothstep(uEye.w, uEye.w * .45, distance(d, uEye.xyz)) : 0., edge = 1. - uCover + hole * .3;
  vec2 drift = uWind * uTime, p = d.xz / (y * .8 + .24) * .17, warp = (texture(uStuff, p * .23 + drift * .4).rg - .5) * .1, l = normalize(uSunAt.xz + 1e-4) * .012;
  // A few slices through the cloud, from its flat dark base up to its lit heads, so towers lean and overlap as they pass.
  vec3 c = vec3(0.); float left = 1., n = 0.;
  for (int i = 0; i < 5; i++) {
    float h = float(i) * .25; vec2 q = p * (1. + h * .42) + warp * (1. - h * .35) + drift * (1. + h * .3);
    float big = texture(uStuff, q * .41).r * .3, k = big + texture(uStuff, q).r * .34 + texture(uStuff, q * 1.9 + drift * .5).g * .26 + texture(uStuff, q * 4.7 + drift).g * .13, k2 = big + texture(uStuff, q + l).r * .34 + texture(uStuff, (q + l) * 1.9 + drift * .5).g * .26 + texture(uStuff, (q + l) * 4.7 + drift).g * .13;
    float from = edge + .05 + abs(h - .3) * .15, a = smoothstep(from, from + .11, k) * .74, lit = clamp(.34 + (k - k2) * 5.2, 0., 1.);
    vec3 puff = mix(uDark, uLit, lit * (.22 + .78 * h)); puff += uSunTint * (1. - a) * lit * (.05 + .95 * pow(toSun, 4.)) * .5;
    c += left * a * puff; left *= 1. - a; n = max(n, k);
  }
  c += left * mix(open, uDark * .9 + uLit * .12, smoothstep(.1, .5, uCover) * .78 * (1. - hole));
  c *= mix(mix(.3, 1.28, smoothstep(.24, .7, texture(uStuff, p * .13 + drift * .5 + .3).r)), 1., hole);
  // Torn scud hurries past underneath.
  vec2 s = p * 1.3 + drift * 3.4 + warp; float scud = smoothstep(.6, .9, texture(uStuff, s).r * .62 + texture(uStuff, s * 2.3).g * .38) * smoothstep(.04, .3, y);
  c = mix(c, uDark * .5 + uLit * .1, scud * .55);
  // Light from under the edge of the storm, and curtains of rain falling in front of it.
  vec2 round2 = normalize(d.xz + 1e-5); round2 += vec2(-round2.y, round2.x) * y * .5; float curtain = smoothstep(.34, .78, texture(uStuff, round2 * .31 + drift * .8).r * .7 + texture(uStuff, round2 * .97 + drift * 1.1).r * .3), low = exp(-abs(y - .01) * 13.);
  c = mix(c, uLow * (.5 + .7 * pow(toSun, 3.)) * uGap + uSunTint * pow(toSun, 9.) * uGap * .5, low * (1. - curtain * .6) * .9);
  c *= 1. - curtain * exp(-y * 5.) * .3;
  // Lightning lights the cloud from inside.
  float near = max(0., dot(d, uBolt.xyz)); c += uFlashTint * uBolt.w * (pow(near, 9.) * (.1 + n * .8) + .06 * n);
  return c * uPower;
}
vec3 boltLine(vec3 d){
  if (uBolt.w < .04 || d.y > .5) return vec3(0.);
  float side = atan(d.z * uBolt.x - d.x * uBolt.z, d.x * uBolt.x + d.z * uBolt.z), y = d.y, sum = 0.;
  if (abs(side) > .6) return vec3(0.);
  for (int k = 0; k < 3; k++) {
    float f = float(k), from = .42 - f * .13, lean = (speck(vec2(uBoltSeed, f)) - .5) * (.3 + f * .9), walk = (textureLod(uStuff, vec2(y * .9 + uBoltSeed * .37, uBoltSeed * .71 + f * .3), 1.).r - .5) * .3 + (textureLod(uStuff, vec2(y * 5.1, uBoltSeed + f * .7), 0.).a - .5) * .055;
    float path = walk + lean * (from - y) * step(.5, f), off = abs(side - path), reach = smoothstep(from, from - .05, y) * (k == 0 ? 1. : smoothstep(from - .24, from - .1, y));
    sum += reach * (smoothstep(.0042, .0008, off) * 16. + .0026 / (off + .0025)) * (k == 0 ? 1. : .5);
  }
  return uFlashTint * sum * uBolt.w * uBolt.w * step(0., y);
}
vec3 starLight(vec3 d){ vec2 g = floor(vec2(atan(d.z, d.x) * 130., d.y * 150.)); return vec3(step(.9955, speck(g)) * smoothstep(.1, .4, d.y) * uStars * (.5 + .5 * speck(g + 3.))); }
`

export class Sky {
  readonly uniforms
  readonly dome: T.Mesh<T.SphereGeometry, T.ShaderMaterial>
  private readonly brush: Brush
  private readonly map: T.WebGLRenderTarget
  private readonly glow: T.WebGLRenderTarget
  private readonly bake: T.ShaderMaterial
  private readonly spread: T.ShaderMaterial
  private readonly calm: boolean
  private frames = 0
  private cover = .8
  // From 0 to 1, how bright the lightning is right now.
  flash = 0
  // Roughly the light that falls on something white, for sprites that have no surface to light.
  readonly soft = new T.Color(1, 1, 1)

  constructor(brush: Brush, air: Air, { clear = plainSky, radius = 300, calm = false, eye }: { clear?: string; radius?: number; calm?: boolean; eye?: [number, number, number, number] } = {}) {
    const colour = () => ({ value: new T.Color() })
    this.brush = brush
    this.calm = calm
    this.uniforms = { uTime: air.uTime, uWind: air.uWind, uStuff: air.uStuff, uCover: { value: 0 }, uPower: { value: 1 }, uGap: { value: 1 }, uStars: { value: 0 }, uLow: colour(), uMid: colour(), uHigh: colour(), uSunTint: colour(), uDark: colour(), uLit: colour(), uUnder: colour(), uFlashTint: { value: new T.Color(0x9fb8ff) }, uSunAt: { value: new T.Vector3(.35, .2, -1).normalize() }, uEye: { value: new T.Vector4() }, uBolt: { value: new T.Vector4(0, .3, -1, 0) }, uBoltSeed: { value: 0 } }
    if (eye) { const at = new T.Vector3(...eye.slice(0, 3)).normalize(); this.uniforms.uEye.value.set(at.x, at.y, at.z, eye[3]) }
    const code = skyCode(clear), type = canFloat(brush.renderer) ? T.HalfFloatType : T.UnsignedByteType
    this.dome = new T.Mesh(new T.SphereGeometry(radius, 40, 24), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: this.uniforms, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 p; ${code} void main(){ vec3 d = normalize(p); gl_FragColor = vec4(stormSky(d) + boltLine(d) + starLight(d), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`,
    }))
    this.dome.frustumCulled = false
    this.dome.renderOrder = -10
    this.map = new T.WebGLRenderTarget(256, 128, { type, depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping })
    this.glow = new T.WebGLRenderTarget(32, 16, { type, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping })
    air.uSky.value = this.map.texture
    air.uGlow.value = this.glow.texture
    this.bake = pass(`${code} void main(){ vec3 d = fromUV(at); vec3 c = stormSky(normalize(vec3(d.x, max(d.y, .004), d.z))); float n = length(c); c *= min(1., 14. / max(n, 1e-3)); gl_FragColor = vec4(mix(c, uUnder * uPower * (1. + uBolt.w * 1.4), smoothstep(0., .22, -d.y)), 1.); }`, this.uniforms)
    // Light gathered from half of the sky, for every way a surface can face.
    this.spread = pass(`uniform sampler2D uSky; ${globe} void main(){ vec3 n = fromUV(at), t = normalize(abs(n.y) < .98 ? cross(n, vec3(0, 1, 0)) : vec3(1, 0, 0)), b = cross(n, t), s = vec3(0.);
      for (int i = 0; i < 40; i++) { float u = (float(i) + .5) / 40., a = float(i) * 2.399963, r = sqrt(u); s += textureLod(uSky, toUV(normalize(t * cos(a) * r + b * sin(a) * r + n * sqrt(1. - u))), 3.).rgb; } gl_FragColor = vec4(s / 40., 1.); }`, { uSky: air.uSky })
  }

  // Changes the storm's colours, all at once or a little every frame.
  set(p: Palette, amount = 1) {
    const u = this.uniforms, mix = (c: T.Color, hex: number) => c.lerp(ink.setHex(hex), amount), slide = (v: { value: number }, to: number) => { v.value += (to - v.value) * amount }
    mix(u.uLow.value, p.low); mix(u.uMid.value, p.mid); mix(u.uHigh.value, p.high); mix(u.uSunTint.value, p.sun); mix(u.uDark.value, p.dark); mix(u.uLit.value, p.lit); mix(u.uUnder.value, p.under); mix(u.uFlashTint.value, p.flash ?? 0x9fb8ff)
    this.cover += ((p.cover ?? .8) - this.cover) * amount
    slide(u.uGap, p.gap ?? 1); slide(u.uPower, p.power ?? 1); slide(u.uStars, p.stars ?? 0)
  }

  // Strikes come from the clock alone. Never more than two pulses close together, and only a slow glow for anyone who asked for less motion.
  private strike(time: number) {
    const EVERY = 8.5, n = Math.floor(time / EVERY), roll = (k: number) => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x) }, t = time - n * EVERY - 1.2 - roll(1) * 4.6, u = this.uniforms
    const pulse = (from: number, rise: number, fall: number) => t < from ? 0 : t < from + rise ? (t - from) / rise : Math.exp(-(t - from - rise) / fall)
    this.flash = this.calm ? Math.max(0, pulse(0, .5, .8)) * .22 : Math.min(1, pulse(0, .035, .1) * .8 + pulse(.42, .05, .34) * (.55 + roll(3) * .45))
    if (this.flash < .002) this.flash = 0
    const a = u.uSunAt.value, turn = Math.atan2(a.z, a.x) + (roll(2) - .5) * 1.7
    u.uBolt.value.set(Math.cos(turn) * .96, .28, Math.sin(turn) * .96, this.calm ? 0 : this.flash)
    u.uBoltSeed.value = n % 61 + 1
  }

  frame(time: number, cover: number) {
    const u = this.uniforms
    u.uCover.value = cover * this.cover
    if (cover > 0) { this.strike(time); this.soft.copy(u.uLit.value).multiplyScalar(.62).add(ink.copy(u.uLow.value).multiplyScalar(.34)).multiplyScalar(u.uPower.value).addScalar(.04 + this.flash * .3) }
    // The clouds are slow. Every other frame is plenty, except while lightning is changing them.
    if (this.flash > 0 || this.frames++ % 2 === 0) { this.brush.draw(this.bake, this.map); this.brush.draw(this.spread, this.glow) }
  }
  dispose() { for (const m of [this.dome.material, this.bake, this.spread]) m.dispose(); this.dome.geometry.dispose(); this.map.dispose(); this.glow.dispose() }
}
const ink = new T.Color()
