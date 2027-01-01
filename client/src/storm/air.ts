import * as T from 'three'

// How much of each layer shows. Everything is on in the app. art/looks.mjs holds layers back one by one to compare them.
export const look = { surfaces: 1, sky: 1, water: 1, lamp: 1, rain: 1, mist: 1, bloom: 1, grade: 1, ...(globalThis as { stormLook?: Record<string, number> }).stormLook }

// Looks must never change a round, so scenery has its own dice and leaves Math.random to the games.
export const dice = (seed: number) => () => { seed = seed + 0x6d2b79f5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

// What the sky, the surfaces, the sea and the rain all share.
export const newAir = () => ({
  uTime: { value: 0 }, uStuff: { value: null as T.Texture | null }, uRipple: { value: null as T.Texture | null }, uSky: { value: null as T.Texture | null }, uGlow: { value: null as T.Texture | null },
  uSkyPower: { value: 0 }, uWet: { value: 0 }, uMist: { value: new T.Vector4(0, .1, 0, 0) }, uWind: { value: new T.Vector2(.0098, .0037) },
  uLampAt: { value: new T.Vector3(0, -9999, 0) }, uLampTint: { value: new T.Color(0, 0, 0) }, uLampHaze: { value: 0 }, uKeyAt: { value: new T.Vector3(0, 1, 0) }, uKeyTint: { value: new T.Color(0, 0, 0) }, uTravel: { value: new T.Vector3() }, uFront: { value: 0 },
})
export type Air = ReturnType<typeof newAir>

// Noise that repeats without a seam, so it can be baked once and scrolled for ever.
export const noises = /* glsl */`
uniform float uSeed;
uvec2 pcg(uvec2 v){ v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
vec2 hash2(vec2 p, vec2 per){ return vec2(pcg(uvec2(ivec2(mod(p, per)) + 11) + uvec2(uint(uSeed) * 977u, uint(uSeed) * 131u))) / 4294967295.; }
float soft(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 a = hash2(i, per) * 2. - 1., b = hash2(i + vec2(1, 0), per) * 2. - 1., c = hash2(i + vec2(0, 1), per) * 2. - 1., d = hash2(i + 1., per) * 2. - 1.;
  return mix(mix(dot(a, f), dot(b, f - vec2(1, 0)), u.x), mix(dot(c, f - vec2(0, 1)), dot(d, f - 1.), u.x), u.y); }
float fbm(vec2 p, vec2 per, int octaves){ float s = 0., a = .5; for (int i = 0; i < octaves; i++) { s += a * soft(p + float(i) * 7., per); p *= 2.; per *= 2.; a *= .5; } return s * 1.25 + .5; }
// The nearest and second nearest of scattered points.
vec3 cells(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); vec3 o = vec3(9., 9., 0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), h = hash2(i + g, per); float d = length(g + h - f); if (d < o.x) o = vec3(d, o.x, h.x); else if (d < o.y) o.y = d; } return o; }
`
// Directions and places on a picture of the whole sky.
export const globe = /* glsl */`
vec2 toUV(vec3 d){ return vec2(atan(d.z, d.x) * .15915494 + .5, asin(clamp(d.y, -1., 1.)) * .31830989 + .5); }
vec3 fromUV(vec2 u){ float a = (u.x - .5) * 6.2831853, b = (u.y - .5) * 3.1415926; return vec3(cos(a) * cos(b), sin(b), sin(a) * cos(b)); }
`
export const airCode = /* glsl */`
uniform sampler2D uSky, uGlow, uStuff, uRipple; uniform float uTime, uSkyPower, uWet, uLampHaze; uniform vec4 uMist; uniform vec3 uLampAt, uLampTint, uKeyAt, uKeyTint, uTravel; uniform vec2 uWind;
${globe}
// A game without perspective is filmed from very far off through a long lens. \`uMist.w\` is that run-up, and it never counts as distance.
float reach(vec3 at){ return max(.2, distance(at, cameraPosition) - uMist.w); }
// Distance mist: thicker near the ground, drifting, the colour of the sky behind it, and glowing around the lamp.
vec3 haze(vec3 c, vec3 at){
  vec3 v = at - cameraPosition; float whole = length(v) + 1e-4, far = max(1e-3, whole - uMist.w); vec3 d = v / whole, from = cameraPosition + d * uMist.w;
  float k = d.y * uMist.y, thin = exp(-max(-4., (from.y - uMist.z) * uMist.y)), deep = uMist.x * thin * (abs(k) > 1e-4 ? (1. - exp(-min(far * k, 40.) )) / k : far);
  deep *= .62 + .76 * texture(uStuff, (at.xz + uTravel.xz) * .0061 + uTime * uWind * 3.).r;
  vec3 air = textureLod(uSky, toUV(normalize(vec3(d.x, max(d.y, 0.) + .07, d.z))), 3.5).rgb;
  c = mix(c, air, 1. - exp(-max(0., deep)));
  vec3 q = cameraPosition - uLampAt; float b = dot(d, q), s = 1. / sqrt(max(.02, dot(q, q) - b * b));
  return c + uLampTint * uLampHaze * s * exp(-.16 / s) * (atan((whole + b) * s) - atan(b * s));
}
// Rings spreading from every drop that lands in standing water.
vec2 ripples(vec2 p){
  vec2 n = vec2(0.);
  for (int k = 0; k < 2; k++) {
    vec2 g = floor(p), f = fract(p) - .5; vec4 h = fract(sin(vec4(dot(g, vec2(127.1, 311.7)), dot(g, vec2(269.5, 183.3)), dot(g, vec2(419.2, 371.9)), dot(g, vec2(83.1, 97.7)))) * 43758.5453);
    float life = fract(uTime * (.9 + h.z * .5) + h.w); vec2 d = f - (h.xy - .5) * .5; float r = length(d) + 1e-3, wave = r - life * .42;
    n += d / r * sin(wave * 62.) * smoothstep(.1, 0., abs(wave)) * (1. - life) * smoothstep(.5, .34, r);
    p = p * 1.31 + 4.7;
  }
  return n;
}
`
const wetCode = /* glsl */`
vec3 upAt = inverseTransformDirection(normal, viewMatrix);
if (uWet > 0.) {
  float level = smoothstep(.55, .96, upAt.y), near = smoothstep(42., 6., reach(vAt)); vec2 flat2 = vAt.xz + uTravel.xz;
  float pool = smoothstep(.54 - POOLS * .1, .62, texture(uStuff, flat2 * .037).r) * level * step(.01, POOLS);
  float run = .55 + .45 * texture(uStuff, vec2((vAt.x + vAt.z) * .31, vAt.y * .05 + uTime * .035)).a, damp = uWet * SOAK * mix(run * .8, 1., level);
  diffuseColor.rgb *= 1. - damp * .34 * (1. - metalnessFactor);
  roughnessFactor = mix(roughnessFactor, roughnessFactor * .34 + .05, damp);
  roughnessFactor = mix(roughnessFactor, .045, pool * uWet);
  vec2 rings = ripples(flat2 * 2.3) * near;
  upAt = normalize(mix(upAt, vec3(rings.x * .34, 1., rings.y * .34), max(pool, level * SOAK * .16) * uWet));
  normal = normalize((viewMatrix * vec4(upAt, 0.)).xyz);
}
`
// Standing water mirrors the sky sharply, but a lamp is never a point. Without this it would burn a hole in the picture.
const gloss = 'float skyGloss = roughnessFactor; roughnessFactor = max(roughnessFactor, .34);'
// The sky is the light: soft from every side for the colour, sharper in the direction a surface mirrors.
const skyLight = /* glsl */`
{
  vec3 mirror = reflect(-geometryViewDir, normal); mirror = inverseTransformDirection(normalize(mix(mirror, normal, skyGloss * skyGloss)), viewMatrix);
  iblIrradiance += PI * texture(uGlow, toUV(inverseTransformDirection(normal, viewMatrix))).rgb * uSkyPower;
  radiance += mix(textureLod(uSky, toUV(mirror), skyGloss * 6.).rgb, texture(uGlow, toUV(mirror)).rgb, smoothstep(.4, .9, skyGloss)) * uSkyPower;
  #ifdef USE_CLEARCOAT
  clearcoatRadiance += textureLod(uSky, toUV(inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix)), 1.).rgb * uSkyPower;
  #endif
}
`
// `box` measures a stretched box by its real size, so the same material fits every instance. With 'world' it runs on from one box into the next.
export interface Exposed { soak?: number; pools?: number; tile?: number; box?: boolean | 'world'; front?: boolean }
const boxed = (world: boolean) => `{ vec3 wide = vec3(1.); vec2 shift = vec2(0.);\n#ifdef USE_INSTANCING\nwide = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); shift = float(gl_InstanceID % 17) * vec2(.37, .61);\n#endif\nvec3 lp = ${world ? '(instanceMatrix * vec4(position, 1.)).xyz' : 'position * wide'}, an = abs(normal);${world ? ' shift = vec2(0.);' : ''} vec2 bu = (an.y > .5 ? lp.xz : an.x > .5 ? lp.zy : lp.xy) * uTile + shift;\n${['Map', 'NormalMap', 'RoughnessMap', 'MetalnessMap', 'AoMap', 'EmissiveMap'].map(name => `#ifdef USE_${name.toUpperCase()}\nv${name}Uv = bu;\n#endif`).join('\n')}\n}`
const tiled = ['Map', 'NormalMap', 'RoughnessMap', 'MetalnessMap', 'AoMap'].map(name => `#ifdef USE_${name.toUpperCase()}\nv${name}Uv *= uTile;\n#endif`).join('\n')
// Puts a standard material out in the weather: lit by the sky, wet in the rain, lost in the mist.
export function expose<M extends T.MeshStandardMaterial>(material: M, air: Air, { soak = 1, pools = 0, tile = 1, box = false, front = false }: Exposed = {}): M {
  const size = { value: 1 / tile }
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, air, { uTile: size })
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform float uTile, uFront;').replace('#include <uv_vertex>', `#include <uv_vertex>\n${box ? boxed(box === 'world') : tiled}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 at = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nat = instanceMatrix * at;\n#endif\nvAt = (modelMatrix * at).xyz; }' + (front ? '\ngl_Position.z -= uFront * gl_Position.w;' : ''))
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n#define SOAK ${soak.toFixed(3)}\n#define POOLS ${pools.toFixed(3)}\nvarying vec3 vAt;\n${airCode}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${look.rain ? wetCode : ''}\n${gloss}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${look.sky ? skyLight : ''}`)
    if (look.mist) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = haze(outgoingLight, vAt);\n#include <opaque_fragment>').replace('#include <fog_fragment>', '')
  }
  material.customProgramCacheKey = () => `storm ${soak} ${pools} ${box} ${front}`
  return material
}

// Draws one picture into another. Everything that is baked goes through here.
export class Brush {
  private readonly eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly room = new T.Scene()
  private readonly sheet: T.Mesh
  readonly renderer: T.WebGLRenderer
  constructor(renderer: T.WebGLRenderer) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
    this.renderer = renderer
    this.sheet = new T.Mesh(g)
    this.sheet.frustumCulled = false
    this.room.add(this.sheet)
  }
  draw(material: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    const { renderer } = this, before = renderer.getRenderTarget()
    this.sheet.material = material
    renderer.setRenderTarget(target)
    renderer.render(this.room, this.eye)
    renderer.setRenderTarget(before)
  }
  // A browser may take the graphics card away for a while, a phone most of all. Whatever was baked is gone then, so every recipe is kept to bake it again.
  private readonly recipes: (() => void)[] = []
  bake(run: () => void) { this.recipes.push(run); run() }
  again() { for (const run of this.recipes) run() }
  dispose() { this.sheet.geometry.dispose() }
}
export const pass = (fragmentShader: string, uniforms: Record<string, T.IUniform>, more: T.ShaderMaterialParameters = {}) => new T.ShaderMaterial({ uniforms, fragmentShader: `varying vec2 at;\n${fragmentShader}`, vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }', depthTest: false, depthWrite: false, blending: T.NoBlending, toneMapped: false, ...more })
export const canFloat = (renderer: T.WebGLRenderer) => renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')

// Two small pictures used by everything: clouds, billows, foam and grain in one, the small ripples of open water in the other.
export function grindStuff(brush: Brush, size = 512) {
  const target = (): T.WebGLRenderTarget => { const t = new T.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping }); t.texture.anisotropy = 4; return t }
  const stuff = target(), ripple = target()
  const mix = pass(`${noises}
    void main(){ vec2 p = at; float cloud = fbm(p * 5., vec2(5.), 6), lump = 0., a = .55; vec2 per = vec2(6.);
      for (int i = 0; i < 4; i++) { lump += a * (1. - min(1., cells(p * per, per).x)); per *= 2.; a *= .5; }
      float puffs = clamp((cloud - (1. - lump) * .42) / .72, 0., 1.);
      vec2 bend = vec2(fbm(p * 8., vec2(8.), 3), fbm(p * 8. + 31., vec2(8.), 3)) - .5; vec3 c = cells((p + bend * .07) * 11., vec2(11.)), e = cells((p - bend * .05) * 27., vec2(27.));
      float lace = smoothstep(.3, .02, c.y - c.x) * .75 + smoothstep(.34, .03, e.y - e.x) * .5;
      gl_FragColor = vec4(puffs, clamp(lump * 1.15 - .1, 0., 1.), clamp(lace, 0., 1.), fbm(p * 24., vec2(24.), 4)); }`, { uSeed: { value: 3 } })
  const waves = pass(`${noises}
    float rise(vec2 p){ vec2 w = vec2(fbm(p * 4., vec2(4.), 2), fbm(p * 4. + 9., vec2(4.), 2)) * .07; return (1. - abs(soft((p + w) * 9., vec2(9.)) * 2.)) * .5 + (1. - abs(soft((p - w) * 19., vec2(19.)) * 2.)) * .26 + soft(p * 41., vec2(41.)) * .2; }
    void main(){ float e = 1. / ${size}.; vec2 n = vec2(rise(at - vec2(e, 0.)) - rise(at + vec2(e, 0.)), rise(at - vec2(0., e)) - rise(at + vec2(0., e))) * 5.5; gl_FragColor = vec4(normalize(vec3(n, 1.)) * .5 + .5, 1.); }`, { uSeed: { value: 8 } })
  brush.bake(() => {
    brush.draw(mix, stuff)
    brush.draw(waves, ripple)
    mix.dispose()
    waves.dispose()
  })
  return { stuff, ripple }
}
