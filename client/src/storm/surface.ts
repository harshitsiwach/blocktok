import * as T from 'three'
import { expose, look, noises, pass, type Air, type Brush, type Exposed } from './air.ts'

// One description per material. `low` and `high` are its two tones, everything else is relief, wear and how it takes the light.
export interface Recipe {
  low: number; high: number; groove?: number; accent?: [colour: number, chance: number]
  // `seam` is how dark the gaps of a grid are, from 0 to 1.
  grid?: 'none' | 'panels' | 'planks' | 'bricks' | 'weave' | 'scales' | 'tiles' | 'ribs'; seam?: number
  cells?: [number, number]; gap?: number; deep?: number; vary?: number
  bumps?: [scale: number, amount: number]; ridges?: [scale: number, amount: number]; pits?: [scale: number, amount: number]; grain?: [x: number, y: number, amount: number]
  rivets?: number; scratches?: number; wear?: number; dirt?: number
  rough: [base: number, vary: number]; metal?: [base: number, worn: number]; relief?: number; seed?: number
}
const grids = ['none', 'panels', 'planks', 'bricks', 'weave', 'scales', 'tiles', 'ribs']

const code = /* glsl */`
${noises}
uniform int uOut, uGrid; uniform vec4 uCells, uBumps, uPits, uGrain, uMarks, uRough; uniform vec3 uLow, uHigh, uGroove, uAccent; uniform vec2 uTone; uniform float uRelief, uTexel, uSeam;
struct Skin { float h, groove, tone, wear, rough; vec2 id; };
Skin skin(vec2 p){
  Skin s; s.groove = 0.; s.wear = 0.; s.id = vec2(0.);
  float h = 0., edge = 1.; vec2 n = uCells.xy, q = p * n, f = vec2(.5), size = vec2(1.);
  if (uGrid == 1) { s.id = floor(q); f = fract(q); vec2 r = hash2(s.id, n); if (r.x > .62) { f.x = fract(f.x * 2.); size.x = .5; s.id.x += r.y * .37 + step(.5, fract(q.x)) * 3.1; } else if (r.y > .66) { f.y = fract(f.y * 2.); size.y = .5; s.id.y += r.x * .41 + step(.5, fract(q.y)) * 2.7; } }
  else if (uGrid == 2) { float c = floor(q.x), off = hash2(vec2(c, 3.), vec2(n.x, 99.)).x; q.y += off; s.id = vec2(c, mod(floor(q.y), n.y)); f = fract(q); }
  else if (uGrid == 3) { float r = floor(q.y); q.x += mod(r, 2.) * .5; s.id = vec2(mod(floor(q.x), n.x), r); f = fract(q); }
  else if (uGrid == 5) { float r = floor(q.y); q.x += mod(r, 2.) * .5; s.id = vec2(mod(floor(q.x), n.x), r); f = fract(q); }
  else if (uGrid == 6) { s.id = floor(q); f = fract(q); }
  vec2 asp = size / n; asp /= max(asp.x, asp.y);
  vec2 roll = hash2(s.id * 7. + 3., vec2(997.));
  if (uGrid > 0 && uGrid < 4 || uGrid == 6) { vec2 e = min(f, 1. - f) * asp; edge = min(e.x, e.y); s.groove = 1. - smoothstep(uCells.z * .45, uCells.z, edge); h += (roll.x - .5) * uCells.w * .5 - s.groove * uCells.w; h -= uCells.w * .35 * (1. - smoothstep(uCells.z, uCells.z * 2.6, edge)); }
  if (uGrid == 4) { vec2 w = abs(fract(q) - .5) * 2., t = sqrt(max(vec2(0.), 1. - w * w)); float over = step(.5, fract((floor(q.x) + floor(q.y)) * .5)); h += mix(t.x, t.y, over) * uCells.w; s.groove = 1. - max(t.x, t.y); }
  if (uGrid == 5) { vec2 c = (f - vec2(.5, 1.02)) * vec2(1.05, 1.); float r = length(c); h += uCells.w * smoothstep(1.04, .2, r) * (.5 + f.y * .5); s.groove = smoothstep(.86, 1., r); edge = 1. - r; }
  if (uGrid == 7) { float w = abs(fract(q.x) - .5) * 2.; h += uCells.w * smoothstep(.1, .8, w); s.groove = smoothstep(.34, .1, w); }
  if (uMarks.x > 0.) { vec2 c = (min(f, 1. - f) * asp) - uCells.z * 3.1; float r = length(c); h += uMarks.x * smoothstep(.034, .018, r) * .8 - uMarks.x * smoothstep(.048, .036, r) * smoothstep(.03, .04, r) * .5; }
  float large = fbm(p * 3., vec2(3.), 4), rough = fbm(p * uBumps.x, vec2(uBumps.x), 5); h += (rough - .5) * uBumps.y;
  if (uBumps.w > 0.) { float r = 0., a = .6; vec2 per = vec2(uBumps.z); for (int i = 0; i < 4; i++) { r += a * (1. - abs(soft(p * per, per)) * 2.6); per *= 2.; a *= .5; } h += (r - .6) * uBumps.w; }
  float dent = 0.; if (uPits.y != 0.) { vec3 c = cells(p * uPits.x, vec2(uPits.x)); dent = 1. - smoothstep(0., .62, c.x); h += dent * uPits.y; s.id.x += uGrid == 0 ? c.z * .5 : 0.; }
  float fibre = 0.; if (uGrain.z != 0.) { vec2 g = uGrain.xy; float sway = (fbm(p * vec2(3., 2.), vec2(3., 2.), 3) - .5) * uGrain.w; fibre = fbm(vec2(p.x + sway * .06, p.y) * g, g, 4) - .5; h += fibre * uGrain.z; }
  float cut = 0.; if (uMarks.y > 0.) for (int i = 0; i < 3; i++) { float a = float(i) * 1.13 + .4; vec2 d = vec2(floor(cos(a) * 3. + .5), floor(sin(a) * 3. + .5)), w = vec2(dot(p, d), dot(p, vec2(-d.y, d.x))); cut += smoothstep(.49, .5, abs(fract(w.x * 9. + float(i) * .3) - .5) + .012) * step(.62, soft(w * vec2(9., 2.), vec2(900.)) + .5); } h -= cut * uMarks.y * .3;
  s.wear = clamp(uMarks.z * ((1. - smoothstep(uCells.z, uCells.z * 3.2, edge)) * (1. - s.groove) * smoothstep(.42, .62, rough + large * .3 - .1) * 1.6 + cut * .8 + smoothstep(.66, .8, rough) * .35), 0., 1.);
  s.h = h; s.tone = clamp(large * .5 + rough * .3 + fibre * .9 + dent * .25 + .1, 0., 1.); s.rough = rough + fibre * .5;
  return s;
}
void main(){
  Skin s = skin(at); s.groove *= uSeam; vec2 roll = hash2(s.id * 7. + 5., vec2(997.));
  if (uOut == 0) {
    vec3 c = mix(uLow, uHigh, smoothstep(.15, .85, s.tone)); c *= 1. + (roll.x - .5) * uTone.x; if (roll.y < uTone.y) c = mix(c, uAccent, .9);
    c = mix(c, uGroove, clamp(s.groove, 0., 1.) * .9); c *= 1. - uMarks.w * smoothstep(.5, .78, fbm(at * 6. + 9., vec2(6.), 5)) * .7; c = mix(c, mix(uHigh, vec3(.62), .6), s.wear * .8); gl_FragColor = vec4(c, 1.);
  } else if (uOut == 1) {
    float e = uTexel; vec2 n = vec2(skin(at - vec2(e, 0.)).h - skin(at + vec2(e, 0.)).h, skin(at - vec2(0., e)).h - skin(at + vec2(0., e)).h) * uRelief; gl_FragColor = vec4(normalize(vec3(n, 1.)) * .5 + .5, 1.);
  } else gl_FragColor = vec4(1. - s.groove * .72, clamp(uRough.x + (s.rough - .5) * uRough.y * 2. + s.groove * .2 - s.wear * .22, .04, 1.), clamp(uRough.z + s.wear * uRough.w, 0., 1.), 1.);
}`

interface Relief { relief?: number; grain?: [scale: number, amount: number]; pits?: [scale: number, amount: number]; rough?: [base: number, vary: number]; metal?: number; size?: [number, number]; repeat?: boolean }
export interface Use extends Exposed { tint?: number; relief?: number; vertexColors?: boolean; side?: T.Side; emissive?: number; glow?: number; clear?: number; flatShading?: boolean; transparent?: boolean; opacity?: number; loose?: boolean }

// Bakes each material once on the graphics card, then hands it out to whoever wears it.
export class Surfaces {
  private readonly made = new Map<Recipe, [T.WebGLRenderTarget, T.WebGLRenderTarget, T.WebGLRenderTarget]>()
  private readonly worn: T.Material[] = []
  private readonly brush: Brush
  private readonly air: Air
  private readonly size: number
  private readonly press: T.ShaderMaterial
  private stamp?: T.ShaderMaterial
  private readonly pressed: T.WebGLRenderTarget[] = []
  constructor(brush: Brush, air: Air, size = 512) {
    this.brush = brush
    this.air = air
    this.size = size
    const v4 = () => ({ value: new T.Vector4() }), colour = () => ({ value: new T.Color() })
    this.press = pass(code, { uSeed: { value: 0 }, uOut: { value: 0 }, uGrid: { value: 0 }, uCells: v4(), uBumps: v4(), uPits: v4(), uGrain: v4(), uMarks: v4(), uRough: v4(), uLow: colour(), uHigh: colour(), uGroove: colour(), uAccent: colour(), uTone: { value: new T.Vector2() }, uRelief: { value: 1 }, uTexel: { value: 1 / size }, uSeam: { value: 1 } })
  }
  private bake(r: Recipe) {
    let set = this.made.get(r)
    if (set) return set
    const { size, press, brush } = this, u = press.uniforms, target = (colour: boolean) => { const t = new T.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, colorSpace: colour ? T.SRGBColorSpace : T.NoColorSpace }); t.texture.anisotropy = 8; return t }
    const fresh = set = [target(true), target(false), target(false)]
    brush.bake(() => {
      u.uSeed.value = r.seed ?? 1
      u.uSeam.value = r.seam ?? 1
      u.uGrid.value = grids.indexOf(r.grid ?? 'none')
      u.uCells.value.set(...(r.cells ?? [4, 4]), r.gap ?? .03, r.deep ?? .3)
      u.uBumps.value.set(...(r.bumps ?? [8, .1]), ...(r.ridges ?? [4, 0]))
      u.uPits.value.set(...(r.pits ?? [8, 0]), 0, 0)
      u.uGrain.value.set(...(r.grain ?? [8, 8, 0]), 1)
      u.uMarks.value.set(r.rivets ?? 0, r.scratches ?? 0, r.wear ?? 0, r.dirt ?? 0)
      u.uRough.value.set(...r.rough, ...(r.metal ?? [0, 0]))
      u.uLow.value.setHex(r.low); u.uHigh.value.setHex(r.high); u.uGroove.value.setHex(r.groove ?? r.low).multiplyScalar(r.groove === undefined ? .4 : 1); u.uAccent.value.setHex(r.accent?.[0] ?? 0)
      u.uTone.value.set(r.vary ?? .2, r.accent?.[1] ?? 0)
      u.uRelief.value = (r.relief ?? 1) * size / 64
      fresh.forEach((t, i) => { u.uOut.value = i; brush.draw(press, t) })
    })
    this.made.set(r, set)
    return set
  }
  // A standard material wearing this recipe. `tile` is how many metres one picture covers.
  wear(recipe: Recipe, { tile = 1, tint = 0xffffff, relief = 1, vertexColors = false, side = T.FrontSide, emissive, glow = 1, clear = 0, flatShading = false, transparent = false, opacity = 1, soak, pools, box, front, loose = false }: Use = {}) {
    const plain = !look.surfaces, Kind = clear && !plain ? T.MeshPhysicalMaterial : T.MeshStandardMaterial
    const m = new Kind({ color: tint, vertexColors, side, flatShading, transparent, opacity, ...(emissive === undefined ? {} : { emissive, emissiveIntensity: glow }), ...(clear && !plain ? { clearcoat: clear, clearcoatRoughness: .26 } : {}) })
    if (plain) { m.color.multiply(new T.Color(recipe.low).lerp(new T.Color(recipe.high), .5)); m.roughness = recipe.rough[0]; m.metalness = (recipe.metal?.[0] ?? 0) * .4 }
    else {
      const [map, bump, orm] = this.bake(recipe).map(t => t.texture)
      Object.assign(m, { map, normalMap: bump, roughnessMap: orm, metalnessMap: orm, aoMap: orm, roughness: 1, metalness: 1 })
      m.normalScale.setScalar(relief)
    }
    // Something short-lived, like an enemy, throws its own material away.
    if (!loose) this.worn.push(m)
    return expose(m as T.MeshStandardMaterial, this.air, { soak, pools, tile, box, front })
  }
  // Relief for something that already has its own picture: light parts stand up, dark parts sink, and a fine grain lies over all of it.
  emboss(picture: T.Texture, { relief = 1, grain = [60, .1], pits = [30, 0], rough = [.5, .15], metal = 0, size = [512, 256], repeat = true }: Relief = {}) {
    const [w, h] = size, target = () => { const t = new T.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping, wrapT: repeat ? T.RepeatWrapping : T.ClampToEdgeWrapping }); t.texture.anisotropy = 4; this.pressed.push(t); return t }, bump = target(), orm = target()
    this.stamp ??= pass(`${noises} uniform sampler2D uPic; uniform int uOut; uniform vec2 uPx; uniform vec4 uGrainy, uRough; uniform float uRelief;
      float rise(vec2 p){ vec3 k = vec3(.3, .6, .1); float l = dot(textureLod(uPic, p, .6).rgb, k) * .5 + dot(textureLod(uPic, p, 2.4).rgb, k) * .5, g = (fbm(p * uGrainy.x, vec2(uGrainy.x), 3) - .5) * uGrainy.y; if (uGrainy.w != 0.) g -= (1. - smoothstep(0., .5, cells(p * uGrainy.z, vec2(uGrainy.z)).x)) * uGrainy.w; return l * .5 + g; }
      void main(){ float e = rise(at); if (uOut == 0) { vec2 n = vec2(rise(at - vec2(uPx.x, 0.)) - rise(at + vec2(uPx.x, 0.)), rise(at - vec2(0., uPx.y)) - rise(at + vec2(0., uPx.y))) * uRelief; gl_FragColor = vec4(normalize(vec3(n, 1.)) * .5 + .5, 1.); }
        else gl_FragColor = vec4(1., clamp(uRough.x + (fbm(at * 7., vec2(7.), 4) - .5) * uRough.y * 2. - (e - .3) * uRough.y * .6, .04, 1.), uRough.z, 1.); }`, { uSeed: { value: 5 }, uPic: { value: null }, uOut: { value: 0 }, uPx: { value: new T.Vector2() }, uGrainy: { value: new T.Vector4() }, uRough: { value: new T.Vector4() }, uRelief: { value: 1 } })
    const { stamp, brush } = this, u = stamp.uniforms
    brush.bake(() => {
      u.uPic.value = picture; u.uPx.value.set(1 / w, 1 / h); u.uGrainy.value.set(...grain, ...pits); u.uRough.value.set(...rough, metal, 0); u.uRelief.value = relief * 5
      u.uOut.value = 0; brush.draw(stamp, bump)
      u.uOut.value = 1; brush.draw(stamp, orm)
    })
    return { bump: bump.texture, orm: orm.texture }
  }
  // A standard material that wears a picture, with relief taken from it.
  dress(picture: T.Texture, { tint = 0xffffff, side = T.FrontSide, clear = 0, lit = 0, normal = 1, transparent = false, opacity = 1, alphaTest = 0, soak, pools, front, ...relief }: Relief & Exposed & { tint?: number; side?: T.Side; clear?: number; lit?: number; normal?: number; transparent?: boolean; opacity?: number; alphaTest?: number } = {}) {
    const Kind = clear && look.surfaces ? T.MeshPhysicalMaterial : T.MeshStandardMaterial, m = new Kind({ map: picture, color: tint, side, transparent, opacity, alphaTest, roughness: relief.rough?.[0] ?? .5, metalness: look.surfaces ? relief.metal ?? 0 : 0, ...(lit ? { emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: lit } : {}), ...(clear && look.surfaces ? { clearcoat: clear, clearcoatRoughness: .2 } : {}) })
    if (look.surfaces) { const { bump, orm } = this.emboss(picture, relief); Object.assign(m, { normalMap: bump, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 }); m.normalScale.setScalar(normal) }
    this.worn.push(m)
    return expose(m as T.MeshStandardMaterial, this.air, { soak, pools, front })
  }
  // Glowing cracks on black, for lava and hot rock.
  veins(scale = 5, thin = .09, seed = 2) {
    const t = new T.WebGLRenderTarget(this.size, this.size, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping }), m = pass(`${noises} void main(){ vec2 p = at * ${scale.toFixed(1)}, per = vec2(${scale.toFixed(1)}), w = vec2(fbm(p, per, 3), fbm(p + 9., per, 3)) - .5; vec3 c = cells(p + w * .8, per), d = cells(p * 2. - w, per * 2.); float a = smoothstep(${thin.toFixed(3)}, 0., c.y - c.x), b = smoothstep(${(thin * 1.4).toFixed(3)}, 0., d.y - d.x) * .5; gl_FragColor = vec4(vec3(clamp(max(a, b) * (.35 + fbm(p, per, 4)), 0., 1.)), 1.); }`, { uSeed: { value: seed } })
    this.brush.bake(() => { this.brush.draw(m, t); m.dispose() })
    this.pressed.push(t)
    return t.texture
  }
  // A plain, even surface such as glass, rubber or a lamp, still standing in the same weather.
  plain(options: T.MeshStandardMaterialParameters, out: Exposed = {}) { const m = new T.MeshStandardMaterial(options); this.worn.push(m); return expose(m, this.air, out) }
  dispose() { this.press.dispose(); this.stamp?.dispose(); for (const t of this.pressed) t.dispose(); for (const set of this.made.values()) for (const t of set) t.dispose(); for (const m of this.worn) m.dispose() }
}
