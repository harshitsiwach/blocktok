import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { dice } from './air.ts'

// Small building blocks for models: make pieces, put them in place, join them into one shape per material.
// A scene is thousands of pieces, so the steps used most work on the bare numbers.
type G = T.BufferGeometry
type Spin = [x?: number, y?: number, z?: number]
const m = new T.Matrix4(), turn = new T.Matrix3(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), s = new T.Vector3(), c = new T.Color()

export function put(g: G, x = 0, y = 0, z = 0, [rx = 0, ry = 0, rz = 0]: Spin = [], size: number | [number, number, number] = 1): G {
  const a = m.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), typeof size === 'number' ? s.setScalar(size) : s.set(...size)).elements, b = turn.getNormalMatrix(m).elements, p = g.attributes.position.array, n = g.attributes.normal?.array
  for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; p[i] = a[0] * x + a[4] * y + a[8] * z + a[12]; p[i + 1] = a[1] * x + a[5] * y + a[9] * z + a[13]; p[i + 2] = a[2] * x + a[6] * y + a[10] * z + a[14] }
  if (n) for (let i = 0; i < n.length; i += 3) { const x = n[i], y = n[i + 1], z = n[i + 2], X = b[0] * x + b[3] * y + b[6] * z, Y = b[1] * x + b[4] * y + b[7] * z, Z = b[2] * x + b[5] * y + b[8] * z, l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1); n[i] = X * l; n[i + 1] = Y * l; n[i + 2] = Z * l }
  g.boundingBox = g.boundingSphere = null
  return g
}
// A box with soft edges. All of them share the same corners, whatever their size, so those are worked out once.
const corners = new Map<number, { side: Float32Array; normal: Float32Array }>()
export function slab(w: number, h: number, d: number, round = .04, smooth = 2): G {
  let t = corners.get(smooth)
  if (!t) { const g = new RoundedBoxGeometry(2, 2, 2, smooth, .5); corners.set(smooth, t = { side: (g.attributes.position.array as Float32Array).map(Math.sign), normal: g.attributes.normal.array as Float32Array }) }
  const { side, normal } = t, r = Math.min(round, w * .49, h * .49, d * .49), x = w / 2 - r, y = h / 2 - r, z = d / 2 - r, pos = new Float32Array(side.length), uv = new Float32Array(side.length / 3 * 2)
  for (let i = 0, k = 0; i < pos.length; i += 3, k += 2) {
    pos[i] = side[i] * x + normal[i] * r; pos[i + 1] = side[i + 1] * y + normal[i + 1] * r; pos[i + 2] = side[i + 2] * z + normal[i + 2] * r
    uv[k] = Math.abs(normal[i]) > .7 ? pos[i + 2] : pos[i]; uv[k + 1] = Math.abs(normal[i + 1]) > .7 ? pos[i + 2] : pos[i + 1]
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.BufferAttribute(normal.slice(), 3))
  g.setAttribute('uv', new T.BufferAttribute(uv, 2))
  return g
}
export const rod = (r: number, long: number, around = 14, end = r): G => new T.CylinderGeometry(end, r, long, around, 1)
export const ball = (r: number, fine = 18): G => new T.SphereGeometry(r, fine, Math.max(6, fine * .7 | 0))
export const ring = (r: number, thick: number, around = 28, tube = 10, arc = Math.PI * 2): G => new T.TorusGeometry(r, thick, tube, around, arc)
// A shape turned on a lathe, from the bottom up.
export const turned = (points: [r: number, y: number][], around = 24): G => new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), around)
export const cable = (points: [number, number, number][], r: number, along = 24, around = 7): G => new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p))), along, r, around)
// Any flat outline given some thickness and a soft edge.
export const cut = (outline: [number, number][], deep: number, soft = .02): G => { const g = new T.ExtrudeGeometry(new T.Shape(outline.map(p => new T.Vector2(...p))), { depth: Math.max(.001, deep - soft * 2), bevelEnabled: soft > 0, bevelSize: soft, bevelThickness: soft, bevelSegments: 2, steps: 1 }); g.translate(0, 0, -(deep - soft * 2) / 2); return g }

// Weathered stone: a ball pushed in by flat cuts, then roughened. Scenes use the same few stones over and over at other sizes.
const stones = new Map<string, G>()
export function rock(seed: number, fine = 3, size: [number, number, number] = [1, 1, 1], cuts = 14, rough = .07): G {
  const key = `${seed} ${fine} ${cuts} ${rough}`
  let stone = stones.get(key)
  if (!stone) {
    const roll = dice(seed * 131 + 7), g = new T.IcosahedronGeometry(1, fine), p = g.attributes.position.array, planes = Array.from({ length: cuts }, () => { const a = roll() * 6.283, y = roll() * 2 - 1, f = Math.sqrt(1 - y * y); return [Math.cos(a) * f, y, Math.sin(a) * f, .66 + roll() * .26] }), k = roll() * 9
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2]
      let r = 1
      for (const [nx, ny, nz, far] of planes) { const along = x * nx + y * ny + z * nz; if (along * r > far) r = far / along }
      r *= 1 + rough * (Math.sin(x * 7 + k) * Math.cos(y * 9 + k) + .6 * Math.sin(z * 15 + y * 13 + k) + .35 * Math.sin(x * 31 - z * 27))
      p[i] = x * r; p[i + 1] = y * r; p[i + 2] = z * r
    }
    if (stones.size > 90) stones.clear()
    stones.set(key, stone = smooth(g, .62))
  }
  return put(stone.clone(), 0, 0, 0, [], size)
}
// Softens normals across corners that are nearly flat and keeps the sharp ones.
export function smooth(g: G, keep = .7): G {
  const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position.array, n = p.length / 3, face = new Float32Array(n), unit = new Float32Array(n), out = new Float32Array(n * 3), place = new Int32Array(n), next = new Int32Array(n), heads: number[] = [], known = new Map<number, number>()
  for (let i = 0; i < n; i += 3) {
    const o = i * 3, ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2], bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.sqrt(x * x + y * y + z * z) || 1
    face[i] = x; face[i + 1] = y; face[i + 2] = z
    unit[i] = x / l; unit[i + 1] = y / l; unit[i + 2] = z / l
  }
  // Corners that lie in the same place form a chain.
  let most = 1e-6
  for (let i = 0; i < p.length; i++) most = Math.max(most, Math.abs(p[i]))
  const grid = Math.min(2000, 16000 / most)
  for (let i = 0; i < n; i++) {
    const key = ((Math.round(p[i * 3] * grid) + 16384) * 32768 + Math.round(p[i * 3 + 1] * grid) + 16384) * 32768 + Math.round(p[i * 3 + 2] * grid) + 16384
    let at = known.get(key)
    if (at === undefined) { known.set(key, at = heads.length); heads.push(-1) }
    place[i] = at
    next[i] = heads[at]
    heads[at] = i
  }
  for (let i = 0; i < n; i++) {
    const f = i - i % 3
    let x = 0, y = 0, z = 0
    for (let j = heads[place[i]]; j >= 0; j = next[j]) { const k = j - j % 3; if (unit[k] * unit[f] + unit[k + 1] * unit[f + 1] + unit[k + 2] * unit[f + 2] > keep) { x += face[k]; y += face[k + 1]; z += face[k + 2] } }
    const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
    out[i * 3] = x * l; out[i * 3 + 1] = y * l; out[i * 3 + 2] = z * l
  }
  flat.setAttribute('normal', new T.BufferAttribute(out, 3))
  return flat
}

// One shape from many. Each piece may have its own colour, and every surface is measured in metres so a material is the same size everywhere.
export function join(pieces: (G | [G, number])[], { keepUV = false, scale = 1 } = {}): G {
  const list = pieces.map(p => Array.isArray(p) ? p : [p, 0xffffff] as const), total = list.reduce((sum, [g]) => sum + (g.index ?? g.attributes.position).count, 0)
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), col = new Float32Array(total * 3)
  let k = 0
  for (const [g, colour] of list) {
    if (!g.attributes.normal) g.computeVertexNormals()
    const p = g.attributes.position.array, n = g.attributes.normal.array, u = keepUV ? g.attributes.uv?.array : undefined, index = g.index?.array, { count } = g.index ?? g.attributes.position
    c.setHex(colour)
    for (let i = 0; i < count; i += 3) {
      const a = (index ? index[i] : i) * 3, b = (index ? index[i + 1] : i + 1) * 3, d = (index ? index[i + 2] : i + 2) * 3, nx = Math.abs(n[a] + n[b] + n[d]), ny = Math.abs(n[a + 1] + n[b + 1] + n[d + 1]), nz = Math.abs(n[a + 2] + n[b + 2] + n[d + 2])
      // Which way a face looks decides which two directions measure it.
      const up = ny > nx && ny >= nz, U = !up && nx > nz ? 2 : 0, V = up ? 2 : 1
      for (let j = 0; j < 3; j++, k++) {
        const o = j ? j > 1 ? d : b : a, t = k * 3
        pos[t] = p[o]; pos[t + 1] = p[o + 1]; pos[t + 2] = p[o + 2]
        nor[t] = n[o]; nor[t + 1] = n[o + 1]; nor[t + 2] = n[o + 2]
        col[t] = c.r; col[t + 1] = c.g; col[t + 2] = c.b
        if (u) { uv[k * 2] = u[o / 3 * 2]; uv[k * 2 + 1] = u[o / 3 * 2 + 1] } else { uv[k * 2] = p[o + U] * scale; uv[k * 2 + 1] = p[o + V] * scale }
      }
    }
    g.dispose()
  }
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.BufferAttribute(pos, 3))
  out.setAttribute('normal', new T.BufferAttribute(nor, 3))
  out.setAttribute('uv', new T.BufferAttribute(uv, 2))
  out.setAttribute('color', new T.BufferAttribute(col, 3))
  return out
}
export const model = (shape: G, paint: T.Material | T.Material[], shadows = true) => { const o = new T.Mesh(shape, paint); o.castShadow = o.receiveShadow = shadows; return o }
export const crowd = (shape: G, paint: T.Material, n: number, shadows = true) => { const o = new T.InstancedMesh(shape, paint, n); o.castShadow = o.receiveShadow = shadows; o.frustumCulled = false; o.count = 0; return o }

// One shape wearing several materials, so a whole crowd of detailed things still moves as one.
export function fuse(piles: [T.Material, (G | [G, number])[]][]): [G, T.Material[]] {
  const shapes = piles.map(([, list]) => join(list)), out = new T.BufferGeometry()
  let at = 0
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) { const all = new Float32Array(shapes.reduce((n, g) => n + g.attributes[name].array.length, 0)); let from = 0; for (const g of shapes) { all.set(g.attributes[name].array, from); from += g.attributes[name].array.length } out.setAttribute(name, new T.BufferAttribute(all, size)) }
  shapes.forEach((g, i) => { out.addGroup(at, g.attributes.position.count, i); at += g.attributes.position.count; g.dispose() })
  return [out, piles.map(([m]) => m)]
}
// What would settle on top of a shape: the faces that look up, lifted a little. Snow, moss, dust.
export function cover(g: G, up = .55, thick = .05): G {
  const flat = g.index ? g.toNonIndexed() : g.clone(), p = flat.attributes.position, n = flat.attributes.normal, pos: number[] = [], nor: number[] = []
  for (let i = 0; i < p.count; i += 3) { if (n.getY(i) + n.getY(i + 1) + n.getY(i + 2) < up * 3) continue; for (let k = i; k < i + 3; k++) { pos.push(p.getX(k) + n.getX(k) * thick, p.getY(k) + n.getY(k) * thick, p.getZ(k) + n.getZ(k) * thick); nor.push(n.getX(k), n.getY(k), n.getZ(k)) } }
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  return out
}
// A ragged skirt of branches. Stacked, they make a fir.
export function skirt(r: number, high: number, tips: number, ragged = .26, droop = .2): G {
  const g = new T.ConeGeometry(r, high, tips * 2, 3, true), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = .5 - y / high, out = Math.round(Math.atan2(z, x) / Math.PI * tips + tips * 2) % 2, k = out ? 1 : 1 - ragged * t; p.setXYZ(i, x * k, y + (out ? -droop : droop * .2) * r * t * t, z * k) }
  return smooth(g, .5)
}

// Gives a shape texture coordinates measured in metres, seen from whichever side each face looks at most.
export function measure(g: G): G {
  const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, n = flat.attributes.normal, uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) { const t = i - i % 3, sum = (get: (i: number) => number) => Math.abs(get(t) + get(t + 1) + get(t + 2)), nx = sum(i => n.getX(i)), ny = sum(i => n.getY(i)), nz = sum(i => n.getZ(i)); uv[i * 2] = ny > nx && ny >= nz ? p.getX(i) : nx > nz ? p.getZ(i) : p.getX(i); uv[i * 2 + 1] = ny > nx && ny >= nz ? p.getZ(i) : p.getY(i) }
  flat.setAttribute('uv', new T.BufferAttribute(uv, 2))
  return flat
}
