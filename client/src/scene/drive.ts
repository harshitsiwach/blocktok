import * as T from 'three'

export function flareTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const c = canvas.getContext('2d')!
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [r, a] of [[0, 1], [.12, .84], [.29, .43], [.5, .16], [.76, .05], [1, 0]]) {
    g.addColorStop(r, `rgba(255,255,255,${a})`)
  }
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(canvas)
}

export function flare(map: T.Texture, color: number, width: number, height = width) {
  const sprite = new T.Sprite(new T.SpriteMaterial({
    map, color, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }))
  sprite.scale.set(width, height, 1)
  return sprite
}

// Camera-facing ribbons keep the engine plume continuous even when viewed edge-on.
export function drive(group: T.Group, glow: T.Texture, color: number) {
  const uniforms = {
    time: { value: 0 },
    power: { value: 1 },
    lengthZ: { value: 14 },
    tint: { value: new T.Color(color).convertLinearToSRGB() },
  }
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, uniforms,
    blending: T.NormalBlending,
    vertexShader: `
      varying vec2 at;
      uniform float lengthZ;
      void main() {
        at = uv;
        vec4 p = modelViewMatrix * vec4(0., 0., uv.y * lengthZ, 1.);
        vec3 normal = normalize(cross(modelViewMatrix[2].xyz, vec3(0.,0.,1.)));
        p.xyz += normal * position.x * length(modelViewMatrix[0].xyz);
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      varying vec2 at;
      uniform vec3 tint;
      uniform float time, power;
      void main() {
        float t = at.y;
        float u = abs(at.x - .5) * 2.;
        float r = u / (.30 + .055 * power - t * .21);
        float flow = sin(t * 97. - time * 27. + 40. * u) * .06;
        float ray = exp(-r*r) * 1.46;
        float streak = (.43 + flow) * exp(-abs(r - .83) * 19.);
        vec3 col = mix(tint, vec3(.15,.16,1.), min(1., 1.8*t + .35*r));
        col += vec3(.94,1.,1.) * exp(-r*r*3.3-t*9.) * 1.7;
        col += tint * streak;
        float fade = (1. - smoothstep(.45, 1., u)) * pow(1.-t, 1.65);
        gl_FragColor = vec4(col, min(1., (ray + streak + .31*exp(-u*2.)) * fade * power));
      }
    `,
  })
  const nozzle = (x: number, y: number, z: number, size: number) => {
    const ring = flare(glow, color, 3.55 * size)
    const core = flare(glow, 0xcdffff, 1.79 * size)
    const ray = flare(glow, color, 5.7 * size, .15 * size)
    const trail = new T.Mesh(new T.PlaneGeometry(2.5, 1), material)
    trail.scale.x = size
    trail.frustumCulled = false
    for (const mesh of [trail, core, ring, ray]) {
      mesh.position.set(x, y, z)
      group.add(mesh)
    }
  }
  nozzle(0, .015, 3.49, .74)
  for (const side of [-1, 1]) {
    nozzle(1.68 * side, .04, 3.98, 1)
    nozzle(4.55 * side, -.29, 3.94, .135)
  }
  return (time: number, racing: boolean, boost: number) => {
    uniforms.time.value = time
    uniforms.lengthZ.value = racing ? 5.5 + boost * 4 : 18
    uniforms.power.value = 1.18 + Math.sin(time * 39) * .045 + boost * .68
  }
}
