import * as T from 'three'
import { airCode, canFloat, type Air } from './air.ts'

// Rain falls from above, so a picture taken straight down tells every drop where it lands.
const LAND = 9
export const catchesRain = <O extends T.Object3D>(thing: O) => { thing.traverse(o => o.layers.enable(LAND)); return thing }

// `bold` draws streaks wider than a pixel, for pictures seen from so far away that real ones would vanish.
export interface RainLook { bold?: boolean; amount?: number; drops?: number; splashes?: number; box?: [number, number, number]; area?: number | [x: number, z: number]; fall?: [number, number, number]; sea?: boolean; level?: number; size?: number; icy?: number }
export class Rain {
  readonly group = new T.Group()
  readonly uniforms
  private readonly map: T.WebGLRenderTarget
  private readonly above: T.OrthographicCamera
  private readonly height = new T.ShaderMaterial({ side: T.DoubleSide, toneMapped: false, vertexShader: 'varying float y;\n#include <common>\nvoid main(){ vec4 p = vec4(position, 1.);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\np = modelMatrix * p; y = p.y; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: 'varying float y; void main(){ gl_FragColor = vec4(y, 1., 0., 1.); }' })
  private readonly renderer: T.WebGLRenderer
  private readonly pieces: T.Mesh[] = []
  private frames = 0
  // How many frames one picture from above lasts. Scenes that never move only need one.
  every = 2

  constructor(renderer: T.WebGLRenderer, air: Air, { drops = 2600, splashes = 900, box = [34, 20, 34], area = 30, fall = [1.4, -19, .8], sea = true, level = -999, size = 1, icy = 0, bold = false }: RainLook = {}) {
    this.renderer = renderer
    this.map = new T.WebGLRenderTarget(256, 256, { type: canFloat(renderer) ? T.HalfFloatType : T.UnsignedByteType, minFilter: T.NearestFilter, magFilter: T.NearestFilter })
    const [wide, deep] = typeof area === 'number' ? [area, area] : area, half = Math.max(wide, deep) * .62
    this.above = new T.OrthographicCamera(-half, half, half, -half, 1, 160)
    this.above.up.set(0, 0, -1)
    this.above.layers.set(LAND)
    this.uniforms = { ...air, uRain: { value: 1 }, uHeights: { value: this.map.texture }, uMid: { value: new T.Vector3() }, uHalf: { value: half }, uBox: { value: new T.Vector3(...box) }, uFall: { value: new T.Vector3(...fall) }, uArea: { value: new T.Vector2(wide, deep) }, uLevel: { value: level }, uEyeAt: { value: new T.Vector4() }, uPixel: { value: 1 / 800 }, uLean: { value: new T.Vector3() } }
    const shared = `uniform vec2 uArea; uniform float uRain, uHalf, uLevel, uPixel; uniform vec3 uMid, uBox, uFall, uLean; uniform vec4 uEyeAt; uniform sampler2D uHeights;
      // How wide one pixel is at this distance. Without perspective it is the same everywhere, which a negative \`uPixel\` says.
      float grain(float far){ return uPixel < 0. ? -uPixel : far * uPixel; }
      vec3 roll(float n){ return fract(sin(vec3(n, n + 71.7, n + 193.1) * vec3(12.9898, 78.233, 37.719)) * 43758.5453); }
      float landing(vec2 p){ vec2 u = (p - uMid.xz) / uHalf * .5 + .5; u.y = 1. - u.y; if (any(lessThan(u, vec2(0.))) || any(greaterThan(u, vec2(1.)))) return -998.; vec4 h = texture(uHeights, u); return h.y > .5 ? h.x : -998.; }`
    const card = (corners: number[]) => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(corners, 3)); g.setIndex([0, 1, 2, 2, 1, 3]); return g }
    const lit = `vec3 shade(vec3 at, float n){ vec3 l = uLampAt - at; return texture(uGlow, vec2(.5, .8)).rgb * (2.6 + n * 1.4) * max(uSkyPower, .25) + .012 + uLampTint * .7 / (1. + dot(l, l) * .3); }`

    // Streaks fill a box around the eye and wrap round as it moves, so they never run out and never cost a thing on the processor.
    const streaks = card([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0])
    streaks.instanceCount = drops
    this.pieces.push(new T.Mesh(streaks, new T.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, toneMapped: false,
      vertexShader: `varying vec4 vTint; varying vec2 vU; ${airCode} ${shared} ${lit}
        void main(){ float n = float(gl_InstanceID); vec3 r = roll(n * 1.37 + 3.1), v = uFall * (.82 + r.x * .36); vec3 p = mod(r * uBox + v * uTime - uTravel - uEyeAt.xyz + uBox * .5, uBox) - uBox * .5 + uEyeAt.xyz;
          float ice = step(r.y, ${icy.toFixed(2)}), ground = landing(p.xz), low = max(ground, uLevel); vec3 lean = v - uLean; vec3 tail = normalize(lean) * mix(.62, .05, ice) * (.7 + r.z * .7) * (1. + min(3., length(uLean) * .03));
          vec3 q = p - tail * position.y; vec3 eye = cameraPosition - q; float whole = length(eye), far = distance(q, uEyeAt.xyz) + uEyeAt.w; vec3 side = normalize(cross(tail, eye)); float wide = max(mix(.0066, .021, ice) * ${size.toFixed(2)}, grain(whole) * ${bold ? '1.7' : '.9'}); q += side * position.x * wide;
          float show = step(low, p.y) * smoothstep(.5, 2.4, far) * smoothstep(uBox.x * .52, uBox.x * .3, far) * step(r.z, uRain); vU = vec2(position.x, position.y); vTint = vec4(shade(p, r.x), show * mix(.5, .8, ice) * min(1., mix(.0066, .021, ice) * ${size.toFixed(2)} / (grain(whole) * .9) + ${bold ? '.7' : '.35'}));
          gl_Position = show > 0. ? projectionMatrix * viewMatrix * vec4(q, 1.) : vec4(2., 2., 2., 1.); }`,
      fragmentShader: 'varying vec4 vTint; varying vec2 vU; void main(){ float a = vTint.a * max(0., 1. - abs(vU.x)) * smoothstep(0., .25, vU.y) * smoothstep(1., .3, vU.y); gl_FragColor = vec4(vTint.rgb * a, a * .5); }',
    })))

    // Every drop that lands throws up a crown and leaves a ring. Two cards each: one lying on the surface, one standing.
    for (const standing of [false, true]) {
      const g = card(standing ? [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0] : [-1, 0, 1, 1, 0, 1, -1, 0, -1, 1, 0, -1])
      g.instanceCount = splashes
      this.pieces.push(new T.Mesh(g, new T.ShaderMaterial({
        uniforms: this.uniforms, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, toneMapped: false, polygonOffset: !standing, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        vertexShader: `varying vec3 vTint; varying vec3 vU; ${airCode} ${shared} ${lit}
          void main(){ float n = float(gl_InstanceID); vec3 r = roll(n * 2.13 + 9.7); float beat = uTime * (2.1 + r.x * 1.3) + r.y * 7., age = fract(beat); vec3 s = roll(n * 3.7 + floor(beat) * 1.618);
            vec2 p = uMid.xz + uTravel.xz + (fract(s.xy - (uMid.xz + uTravel.xz) / uArea) - .5) * uArea - uTravel.xz; float y = landing(p), wet = 0.; if (y < uLevel) { y = uLevel + .03; wet = ${sea ? '0.' : '1.'}; }
            vec3 at = vec3(p.x, y + .012, p.y), eye = cameraPosition - at; float far = distance(at, uEyeAt.xyz) * (1. - uEyeAt.w / 3.), big = (.04 + s.z * .06) * ${size.toFixed(2)}; vec3 q = at;
            ${standing ? 'vec3 side = normalize(vec3(eye.z, 0., -eye.x)); q += side * position.x * big * 1.25 + vec3(0., position.y * big * 2.6, 0.);' : 'q += position * big * (.35 + age * 1.5);'}
            float show = step(-900., y) * (1. - wet) * step(at.y, cameraPosition.y) * smoothstep(uArea.x * .5, uArea.x * .3, abs(p.x - uMid.x)) * smoothstep(uArea.y * .5, uArea.y * ${deep < 8 ? '.49' : '.3'}, abs(p.y - uMid.z)) * step(s.z, uRain) * step(far, 60.); vU = vec3(position.x, ${standing ? 'position.y' : 'position.z'}, age); vTint = shade(at, s.x) * show;
            gl_Position = show > 0. ? projectionMatrix * viewMatrix * vec4(q, 1.) : vec4(2., 2., 2., 1.); }`,
        fragmentShader: standing
          ? 'varying vec3 vTint; varying vec3 vU; void main(){ float t = vU.z, x = vU.x, y = vU.y, a = 0.; for (int i = 0; i < 5; i++) { float k = float(i) / 2. - 1., px = k * (.18 + t * .62), py = (1. - k * k * .35) * 1.5 * t * (1.25 - t) ; vec2 d = vec2(x - px, (y - py) * 1.5); a += smoothstep(.15 - t * .07, .0, length(d)); } a += smoothstep(.1, .0, abs(y - .34 * (1. - abs(x) * .6) * sin(min(1., t * 2.) * 3.14))) * smoothstep(.55, .1, abs(x)) * step(t, .5) * .7; a = min(1., a) * (1. - t) * .6; gl_FragColor = vec4(vTint * a, a * .4); }'
          : 'varying vec3 vTint; varying vec3 vU; void main(){ float r = length(vU.xy), t = vU.z, a = smoothstep(.17, .0, abs(r - .8)) * (1. - t) * (1. - t) * .42; gl_FragColor = vec4(vTint * a, a * .3); }',
      })))
    }
    for (const m of this.pieces) { m.frustumCulled = false; m.renderOrder = 6; this.group.add(m) }
  }
  // `middle` is where the rain is thickest: the eye, or what it looks at when it stands far away.
  frame(scene: T.Scene, focus: T.Vector3, pixel: number, lean?: T.Vector3, eye?: T.Vector3, middle?: T.Vector3) {
    this.uniforms.uPixel.value = pixel
    if (middle) this.uniforms.uEyeAt.value.set(middle.x, middle.y, middle.z, 3)
    else if (eye) this.uniforms.uEyeAt.value.set(eye.x, eye.y, eye.z, 0)
    if (lean) this.uniforms.uLean.value.copy(lean)
    if (this.frames++ % this.every) return
    const { renderer, above, map } = this, before = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, back = scene.background
    // Keeps to whole texels, so an edge never shimmers as the picture follows the eye.
    const step = (above.right - above.left) / map.width
    above.position.set(Math.round(focus.x / step) * step, focus.y + 80, Math.round(focus.z / step) * step)
    above.lookAt(above.position.x, focus.y, above.position.z)
    above.updateMatrixWorld()
    this.uniforms.uMid.value.copy(above.position)
    renderer.shadowMap.autoUpdate = false
    scene.background = null
    scene.overrideMaterial = this.height
    renderer.setRenderTarget(map)
    renderer.setClearColor(0, 0)
    renderer.clear()
    renderer.render(scene, above)
    scene.overrideMaterial = null
    scene.background = back
    renderer.shadowMap.autoUpdate = shadows
    renderer.setRenderTarget(before)
  }
  dispose() { this.map.dispose(); this.height.dispose(); for (const m of this.pieces) { m.geometry.dispose(); (m.material as T.Material).dispose() } }
}
