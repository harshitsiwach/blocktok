import * as T from 'three'
import { airCode, type Air } from './air.ts'

export interface SeaLook {
  deep: number; shallow: number; glow: number; foam?: number
  // Height of the biggest waves in metres, how pointed they are, how fast they run and how long they are.
  // `shine` is how much of the sky the water throws back.
  size?: number; chop?: number; speed?: number; length?: number; frothy?: number; dull?: number; shine?: number; hot?: boolean
  // A thin sheet over a floor: no shoreline, and dry wherever the bed stands higher than the water. Puddles seen from above also catch the lamp in a wide gleam.
  flood?: boolean | 'puddles'
  // GLSL that returns how sheltered a place is (0 flat, 1 open sea) and where the bed lies, measured from the still surface.
  shelter?: string; bed?: string
  // Anything else the two snippets above read: GLSL declarations, and the values behind them.
  extra?: string; values?: Record<string, { value: unknown }>
  // Distances of the mesh from its middle: how fine it starts, how far it goes.
  near?: number; far?: number; around?: number; rows?: number
}
// Six trains of waves, longest first: direction, length and share of the height.
const trains = [[.3, 46, 1], [-.5, 29, .62], [.95, 18, .42], [-1.15, 11, .27], [1.75, 6.6, .15], [-.1, 4.1, .1]]

const waveCode = ({ length = 1, chop = 1, speed = 1, shelter = 'return 1.;' }: SeaLook) => /* glsl */`
const int TRAINS = ${trains.length};
const vec4 train[TRAINS] = vec4[TRAINS](${trains.map(([a, l, h]) => `vec4(${[Math.cos(a), Math.sin(a), 6.28318 / (l * length), h].map(n => n.toFixed(5)).join(', ')})`).join(', ')});
uniform float uSize;
float shelter(vec2 p){ ${shelter} }
// Waves that lean and sharpen: where the water moves to, which way it faces, and how far its crest has folded over.
vec3 swell(vec2 p, float t, out vec3 n, out float fold){
  vec3 m = vec3(0.); n = vec3(0., 1., 0.); float size = uSize * shelter(p), jx = 1., jz = 1., jm = 0.;
  size *= .72 + .56 * texture(uStuff, p * .0017 + t * .0013).r;
  for (int i = 0; i < TRAINS; i++) {
    vec4 w = train[i]; float k = w.z, h = w.w * size * .5, a = k * dot(w.xy, p) - sqrt(9.8 * k) * t * ${speed.toFixed(3)} + float(i) * 1.7, c = cos(a), s = sin(a), q = ${(.92 * chop).toFixed(3)} * min(1., .34 / max(.001, k * h * 3.));
    m += vec3(w.x * c * h * q * 2.2, h * s, w.y * c * h * q * 2.2);
    n -= vec3(w.x * k * h * c, 0., w.y * k * h * c);
    float lean = k * h * s * q * 2.2; jx -= w.x * w.x * lean; jz -= w.y * w.y * lean; jm -= w.x * w.y * lean;
  }
  fold = jx * jz - jm * jm;
  return m;
}`

// The light catches the edge of a puddle first, so it reads as water even in the dark.
const rim = 'float edge = smoothstep(.0008, .004, depth) * smoothstep(.016, .007, depth); c += (up * 1.3 + .035 + uLampTint * warm * .3) * edge;'

export class Sea {
  readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>
  readonly uniforms
  constructor(air: Air, sea: SeaLook) {
    const { deep, shallow, glow, foam = 0xe9f3ff, size = 2.4, frothy = 1, dull = 0, shine = 1, hot = false, flood = false, extra = '', values = {}, bed = 'return -30.;', near = 1, far = 620, around = 150, rows = 110 } = sea, colour = (hex: number) => ({ value: new T.Color(hex) })
    this.uniforms = { ...air, uSize: { value: size }, uDeep: colour(deep), uShallow: colour(shallow), uScatter: colour(glow), uFoam: colour(foam), uLevel: { value: 0 }, uFrothy: { value: frothy }, uDull: { value: dull }, uShine: { value: shine }, uHot: { value: hot ? 1 : 0 }, ...values }
    // Rings that grow with distance, so the mesh is fine where you look and reaches the horizon.
    const g = new T.BufferGeometry(), spots: number[] = [], faces: number[] = []
    for (let r = 0; r <= rows; r++) { const k = r / rows, reach = r ? near * (Math.pow(far / near, k) - 1) * far / (far - near) + k * 12 : 0; for (let a = 0; a < around; a++) { const t = (a + (r % 2) * .5) / around * Math.PI * 2; spots.push(Math.cos(t) * reach, 0, Math.sin(t) * reach) } }
    for (let r = 0; r < rows; r++) for (let a = 0; a < around; a++) { const b = (a + 1) % around, i = r * around, j = i + around; if (r % 2) faces.push(i + a, i + b, j + b, i + a, j + b, j + a); else faces.push(i + a, i + b, j + a, i + b, j + b, j + a) }
    g.setAttribute('position', new T.Float32BufferAttribute(spots, 3))
    g.setIndex(faces)
    const waves = waveCode(sea)
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, side: T.DoubleSide,
      vertexShader: `varying vec3 vAt; varying vec2 vFlat; uniform vec3 uTravel; uniform vec4 uMist; uniform float uTime, uLevel; uniform sampler2D uStuff; ${extra} ${waves}
        void main(){ vec3 p = (modelMatrix * vec4(position, 1.)).xyz, n; float fold; vFlat = p.xz + uTravel.xz; float far = max(0., distance(p.xz, cameraPosition.xz) - uMist.w); vec3 m = swell(vFlat, uTime, n, fold) * (1. - smoothstep(${(far * .55).toFixed(1)}, ${(far * .95).toFixed(1)}, far)); p += m; vAt = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec3 vAt; varying vec2 vFlat; uniform vec3 uDeep, uShallow, uScatter, uFoam; uniform float uLevel, uFrothy, uDull, uShine, uHot; ${airCode} ${extra} ${waves}
        float bed(vec2 p){ ${bed} }
        void main(){
          vec3 n, old, eye = cameraPosition - vAt; float fold, before, far = reach(vAt); vec3 v = normalize(eye);
          swell(vFlat, uTime, n, fold); swell(vFlat, uTime - .7, old, before);
          float t = uTime, calm = 1. / (1. + far * .018);
          vec2 small = (texture(uRipple, vFlat * .093 + t * vec2(.019, .027)).xy + texture(uRipple, vFlat * .041 - t * vec2(.017, -.009)).xy + texture(uRipple, vFlat * .29 + t * vec2(-.05, .041)).xy * .7) - 1.35;
          n.xz += small * (.16 + .5 * calm) + ripples(vFlat * 1.5) * uWet * .22 * smoothstep(34., 5., far); n = normalize(n);
          if (dot(n, v) < .02) n = normalize(n + v * (.03 - dot(n, v)));
          float facing = max(dot(n, v), 0.), shine = mix(.02, .52, pow(1. - facing, 3.8)) * mix(1., .8, smoothstep(30., 260., far)) * uShine;
          // Rough water never mirrors the bright line of the horizon whole. It catches the sky above it.
          vec3 r = reflect(-v, n); r.y = abs(r.y) * .8 + .17; vec3 mirror = textureLod(uSky, toUV(normalize(r)), 1. + uDull * 3. + min(2.5, far * .012)).rgb; mirror *= mix(vec3(1.), uScatter / max(.001, max(uScatter.r, max(uScatter.g, uScatter.b))), .34);
          // Water is darker the deeper it is, and glows where light comes through the top of a wave.
          float lift = vAt.y - uLevel, depth = max(0., vAt.y - uLevel - bed(vFlat)), clear = exp(-depth * .28); vec3 up = texture(uGlow, vec2(.5, .97)).rgb;
          float through = pow(max(0., dot(-v, normalize(uKeyAt * vec3(1., .25, 1.)))), 3.) * .7 + .3, crest = smoothstep(.0, .5, lift / max(.1, uSize));
          vec3 body = mix(uDeep, uShallow, max(clear, .14 + .3 * crest + .2 * small.x)) * (up * 3.4 + .03) + uScatter * crest * crest * through * (up * 1.7 + uKeyTint * .16);
          // Foam breaks where a crest folds over, trails behind it, and lies in streaks along the wind.
          float lace = texture(uStuff, vFlat * .061 + small * .06).b * .62 + texture(uStuff, vFlat * .17 - small * .05).b * .5, break2 = smoothstep(.66, .12, fold) * smoothstep(.1, .5, lift / max(.1, uSize * .5)) * (.5 + .8 * texture(uStuff, vFlat * .021 + t * .004).r), trail = smoothstep(.7, .3, before) * .4, patches = smoothstep(.5, .78, texture(uStuff, vFlat * .0091 + t * .0016).r) * .3;
          float shore = ${flood ? '0.' : 'smoothstep(1.5, .0, depth) * step(.0, depth) * (.55 + .45 * sin(depth * 7. - t * 2.2))'}, froth = clamp((max(break2, trail) + patches + shore) * uFrothy, 0., 1.) * mix(1., .34, smoothstep(24., 110., far));
          // Always a web with holes in it. Only the very lip of a breaking wave closes up.
          float foam = smoothstep(.92 - froth * .72, 1.02 - froth * .5, lace) * smoothstep(0., .2, froth) * (.55 + .45 * froth);
          foam = max(foam, smoothstep(.72, 1.1, break2 * uFrothy * (.7 + lace * .6)) * mix(1., .4, smoothstep(24., 120., far)));
          vec3 lamp = uLampAt - vAt; float q = dot(lamp, lamp); vec3 L = lamp / sqrt(q); float warm = 1. / (1. + q * .55);
          vec3 c = mix(body, mirror * uSkyPower, shine * (1. - foam * .8));
          float gleam = pow(max(dot(n, normalize(normalize(uKeyAt) + v)), 0.), 190.); c += uKeyTint * gleam * 1.6 * (1. - foam) * (1. - uHot);
          vec3 h = normalize(L + v); c += uLampTint * warm * (pow(max(dot(n, h), 0.), ${flood === 'puddles' ? '24.) * 1.7' : '70.) * 7.'} * (1. - foam) + max(dot(n, L), 0.) * mix(.05, .5, foam));
          c = mix(c, uFoam * (up * 2.1 + .01 + uKeyTint * max(dot(n, normalize(uKeyAt)), 0.) * .24 + uLampTint * warm * max(dot(n, L), 0.) * .5), foam * .94);
          // Lava: a dark crust that drifts, splitting along bright seams.
          if (uHot > 0.) { float seam = texture(uStuff, vFlat * .11 + small * .03 + t * vec2(.008, .003)).b * .7 + texture(uStuff, vFlat * .27 - t * vec2(.004, .01)).b * .5, heat = smoothstep(.34, 1.05, seam + crest * .2 + shore * .4) * mix(1., .42, smoothstep(14., 90., far)); c = mix(uDeep * .5 + mirror * .05, mix(uShallow * .9, vec3(1., .66, .2) * 1.7, smoothstep(.5, 1., heat)) * (.45 + heat), heat); }
          ${flood === 'puddles' ? rim : ''}
          float solid = clamp(${flood === 'puddles' ? '1.16' : '1.'} - clear * .86 + shine + foam + uHot, 0., 1.)${flood ? ' * smoothstep(0., .02, depth)' : ''};
          gl_FragColor = vec4(haze(c, vAt), solid);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    this.mesh.frustumCulled = false
    // Before everything else you can see through, or it would be painted over sparks and smoke in front of it.
    this.mesh.renderOrder = -1
  }
  // Keeps the fine part of the mesh under whoever is looking.
  follow(x: number, z: number, level: number) { this.mesh.position.set(x, level, z); this.uniforms.uLevel.value = level }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose() }
}
