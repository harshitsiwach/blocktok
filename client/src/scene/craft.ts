import * as T from 'three'
import { shipCosts } from '../../../shared/progress.ts'
import { measure } from '../storm/parts.ts'
import type { Storm } from '../storm/storm.ts'
import type { Recipe } from '../storm/surface.ts'
import { drive, flare } from './drive.ts'

export const ships = [
  { name: 'Vanguard', body: 0xeff6ff, trim: 0xff7805, edge: 0xffbf14, glow: 0x00baff, cost: shipCosts[0] },
  { name: 'Spectre', body: 0x313e61, trim: 0x08d7d5, edge: 0xacffed, glow: 0x00ffc8, cost: shipCosts[1] },
  { name: 'Daybreak', body: 0xffe9dc, trim: 0xf01654, edge: 0xff6d88, glow: 0xff3677, cost: shipCosts[2] },
  { name: 'Eclipse', body: 0x4e397b, trim: 0xfda913, edge: 0xffdf68, glow: 0x985eff, cost: shipCosts[3] },
]

type Point = [number, number, number]
type Section = [z: number, y: number, width: number, height: number]
const dark = 0x0c142c
const carbon = 0x242e48
const alloy = 0x617193
const silver = 0xa9bad5
const outline = [[-.62, 1], [.62, 1], [1, .44], [1, -.45], [.65, -1], [-.65, -1], [-1, -.45], [-1, .44]]

// Each ring describes a cross-section. Bake the panels into a single vertex-colored mesh.
class Panels {
  vertices: number[] = []
  colors: number[] = []

  face(color: number, ...points: Point[]) {
    const c = new T.Color(color)
    for (let i = 2; i < points.length; i++) {
      this.vertices.push(...points[0], ...points[i-1], ...points[i])
      for (let j = 0; j < 3; j++) this.colors.push(c.r, c.g, c.b)
    }
  }

  loft(rings: Point[][], color: number, ends = color) {
    this.face(ends, ...rings[0])
    this.face(ends, ...rings.at(-1)!)
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i]
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length
        this.face(color, a[j], a[k], b[k], b[j])
      }
    }
  }

  pod(x: number, color: number, ...sections: Section[]) {
    this.loft(sections.map(([z, y, w, h]) => outline.map(([a, b]) => [x + w*a, y + h*b, z])), color, carbon)
  }

  cylinder(x: number, y: number, color: number, z1: number, r1: number, z2: number, r2: number) {
    const ring = (z: number, r: number) => Array.from({ length: 20 }, (_, i): Point => {
      const theta = Math.PI * i / 10
      return [x + r * Math.cos(theta), y + r * Math.sin(theta), z]
    })
    this.loft([ring(z1, r1), ring(z2, r2)], color)
  }

  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    g.computeVertexNormals()
    return g
  }
}

function canopy(storm?: Storm) {
  const glass = new Panels()
  const sections = [[-3.72, .42, .08, .06], [-2.99, .54, .45, .32], [-1.44, .66, .68, .74],
    [-.76, .68, .72, .8], [.18, .69, .64, .62], [.53, .72, .53, .41]]
  const rings = sections.map(([z, y, w, h]) => Array.from({ length: 15 }, (_, i): Point => {
    const a = i * Math.PI / 14
    return [Math.cos(a) * w, y + h * Math.sin(a), z]
  }))
  glass.loft(rings, 0)
  if (storm) return new T.Mesh(measure(glass.geometry()), storm.surfaces.plain({ color: 0x0b1f3c, roughness: .04, metalness: .75, side: T.DoubleSide }))
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: `
      varying vec3 n, eye;
      void main() {
        n = normalMatrix * normal;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        eye = isOrthographic ? vec3(0.,0.,1.) : -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 n, eye;
      void main() {
        vec3 N = normalize(n);
        vec3 E = normalize(eye);
        vec3 r = reflect(-E, N);
        float rim = pow(1. - abs(dot(N, E)), 3.);
        float sky = r.y + .32 * r.x;
        vec3 col = mix(vec3(.012,.023,.087), vec3(.054,.29,.58), smoothstep(-.05, .8, sky));
        col += vec3(.32,.61,.84) * exp(-abs(sky-.75)*15.);
        col += vec3(.98,.32,.23) * exp(-abs(sky-.24)*36.) * smoothstep(-.6, .55, r.x);
        col += rim * vec3(.46,.71,.93);
        gl_FragColor = vec4(col, 1.);
      }`,
  })
  return new T.Mesh(glass.geometry(), material)
}

function graphics(index: number, group: T.Group, storm?: Storm) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = index % 2 ? '#fff' : '#0d1736'
  ctx.font = 'italic 1000 208px sans-serif'
  ctx.fillText(`0${index + 1}`, 14, 195)
  for (let i = 0; i < 3; i++) {
    const x = 288 + i * 60
    ctx.beginPath()
    ctx.moveTo(x + 48, 44)
    ctx.lineTo(x + 88, 44)
    ctx.lineTo(x + 40, 195)
    ctx.lineTo(x, 195)
    ctx.fill()
  }
  ctx.fillRect(13, 222, 470, 8)
  const map = new T.CanvasTexture(canvas)
  map.anisotropy = 8
  const material = storm ? storm.surfaces.plain({ map, transparent: true, depthWrite: false, roughness: .4 }) : new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  for (const s of [-1, 1]) {
    const mark = new T.Mesh(new T.PlaneGeometry(1.02, .51), material)
    mark.rotation.order = 'YXZ'
    mark.rotation.set(-Math.PI / 2 + .149, Math.PI / 2 * s, 0)
    mark.position.set(s * 2.94, .012, 1.61)
    group.add(mark)
  }
}

// Painted panels over metal. Nearly white, because every panel brings its own colour.
const hull: Recipe = { low: 0xc6c8cc, high: 0xfbfbfc, groove: 0x4c5058, grid: 'panels', cells: [4, 4], gap: .012, deep: .16, bumps: [22, .05], rivets: .22, scratches: .7, wear: .55, dirt: .4, rough: [.3, .16], metal: [.3, .5], seed: 61 }

export function createCraft(index: number, glow: T.Texture, storm?: Storm) {
  const group = new T.Group()
  const { body, trim, edge, glow: jet } = ships[index]
  const shell = new Panels(), lights = new Panels()
  const pod = shell.pod.bind(shell)
  // Keel, nose fairings, canopy gasket and the heat exchangers along the spine.
  pod(0, dark, [-6.38,-.15,.1,.075],[-3.4,-.12,.72,.47],[-1.35,-.1,1.04,.65],
    [1.46,-.05,1.13,.73],[2.88,.015,.58,.57])
  pod(0, body, [-6.41,-.105,.095,.066],[-5.77,-.04,.29,.18],[-5.59,-.026,.328,.209])
  pod(0, trim, [-5.575,-.026,.328,.21],[-5.02,.031,.447,.271])
  pod(0, body, [-5,.032,.448,.274],[-3.6,.106,.747,.425],[-2.66,.1,.866,.538])
  pod(0, body, [-2.63,.1,.876,.544],[-1.46,.1,1.004,.632],[.84,.1,1.137,.69],[1.78,.08,.989,.664])
  pod(0, dark, [-3.91,.419,.109,.058],[-2.48,.57,.63,.192],[-.7,.65,.85,.251],[.86,.66,.797,.246])
  pod(0, carbon, [.27,.8,.631,.48],[1.2,.8,.53,.261],[2.65,.477,.245,.12])
  pod(0, body, [.65,.874,.635,.362],[1.06,.835,.59,.328],[1.35,.791,.54,.279])
  pod(0, trim, [1.37,.785,.54,.28],[2.57,.565,.35,.13])
  for (let i = 0; i < 5; i++) {
    const z = 1.52 + i * .168, y = 1.017 - i * .051, w = .39 - i * .028
    pod(0, dark, [z,y,w,.038],[z+.096,y-.023,w,.03])
  }
  pod(0, alloy, [2.27,.05,.8,.657],[2.66,.03,.59,.59])
  for (const s of [-1, 1]) {
    const x = s * 1.68
    // Inset strips and vents along the cockpit.
    shell.face(trim, [s*.303,.18,-5.47], [s*.67,.492,-3.26], [s*.52,.566,-3.26], [s*.22,.19,-5.47])
    shell.face(dark, [s*.461,.13,-5], [s*.764,.232,-3.56], [s*.764,.065,-3.56], [s*.461,.018,-5])
    lights.face(jet, [s*.506,.092,-4.87], [s*.71,.178,-3.85], [s*.71,.14,-3.85], [s*.506,.056,-4.87])
    pod(s*.904, trim, [-2.63,.28,.046,.082],[-1.1,.512,.213,.18],[.53,.57,.265,.132],[1.99,.389,.187,.141])
    pod(s*.963, carbon, [-1,.545,.115,.119],[.58,.568,.171,.166],[1.37,.501,.16,.193])
    for (let i = 0; i < 5; i++) {
      const z = -.8 + i * .19
      pod(s*.95, silver, [z,.69,.115,.023],[z+.064,.711,.097,.022])
    }

    // The wing is a thin swept airfoil with layered stripes and a split trailing edge.
    const wing = (a: number, b: number, color: number, offset = 0, depth = 1) => {
      const section = (r: number): Point[] => {
        const f = (r - 1) / 3.6
        const y = .287 - f * .54 + offset
        const z = -2.95 + f * 5.62
        const back = 1.96 + f * 1.83
        const h = depth * (.36 - .26 * f)
        return [[s*r,y-h*.42,z], [s*r,y,z+.31], [s*r,y,back-.14],
          [s*r,y-h*.52,back], [s*r,y-h,back-.18], [s*r,y-h,z+.24]]
      }
      shell.loft([section(a), section(b)], color, dark)
    }
    wing(.8, 4.57, dark, -.077)
    for (const [a, b, color] of [[1,2.26,body],[2.27,2.38,carbon],[2.39,2.46,trim],[2.47,3.41,body],
      [3.42,3.54,carbon],[3.55,3.62,edge],[3.63,4.22,trim],[4.23,4.35,carbon],[4.36,4.53,body]]) {
      wing(a, b, color)
    }
    for (let i = 0; i < 5; i++) {
      const r = 2.405 + i * .192, y = .089 - i * .028
      pod(s*r, carbon, [2.31+i*.09,y,.074,.025],[2.716+i*.09,y-.02,.074,.02])
    }
    pod(4.55*s, carbon, [1.84,-.183,.052,.068],[2.65,-.215,.133,.172],[3.94,-.289,.112,.104])
    pod(4.55*s, trim, [2.21,-.127,.039,.042],[2.96,-.103,.119,.117],[3.84,-.18,.081,.082])
    lights.pod(4.66*s, jet, [2.85,-.197,.017,.046],[3.71,-.244,.014,.033])
    const glint = flare(glow, jet, .96)
    glint.position.set(4.68*s,-.196,3.48)
    group.add(glint)

    // Outboard engines: intake shutters, segmented cowls and canted stabilizers.
    pod(x, dark, [-2.55,.025,.2,.169],[-1.33,.035,.475,.393],[-.15,.05,.614,.53],[2.6,.04,.596,.596])
    pod(x, body, [-2.91,.036,.085,.098],[-1.88,.243,.289,.193],[-1.21,.277,.435,.22],[-.54,.269,.519,.242])
    pod(x, trim, [-.52,.276,.518,.242],[.36,.188,.598,.462])
    pod(x, body, [.38,.07,.67,.585],[1.29,.07,.69,.612],[1.85,.063,.688,.608])
    pod(x, trim, [1.872,.063,.684,.605],[2.339,.053,.665,.597])
    pod(x, body, [2.36,.05,.659,.586],[2.745,.04,.62,.573])
    pod(x+s*.576, carbon, [-.85,.077,.049,.13],[.145,.091,.133,.213],[1.656,.082,.113,.188])
    for (let i = 0; i < 6; i++) {
      const z = .197 + i*.192
      pod(x+s*.693, alloy, [z,.099,.033,.145],[z+.108,.099,.045,.157])
    }
    const fin = (a: number, b: number, color: number, back = 0) => {
      const section = (k: number): Point[] => {
        const fx = s * (1.67 + .69 * k)
        const y = .455 + k * (1.6 + .12 * index)
        const z = .24 + 2.67 * k + back
        const far = 2.71 + k * 1.23
        const w = .153 - k*.099
        return [[fx,y,z],[fx+w,y,z+.29],[fx+w*.63,y,far-.15],[fx,y,far],
          [fx-w*.63,y,far-.15],[fx-w,y,z+.29]]
      }
      shell.loft([section(a), section(b)], color, carbon)
    }
    fin(0,.25,carbon)
    fin(.26,.693,body)
    fin(.696,.752,dark)
    fin(.753,.956,trim)
    fin(.957,1,edge)
    pod(x+s*.09, body, [.09,.661,.117,.052],[1.66,.756,.365,.17],[2.9,.682,.188,.102])
  }
  for (const s of [-1, 0, 1]) {
    const x = 1.68 * s, y = s ? .04 : .015
    const size = s ? 1 : .793
    const z = s ? 3.94 : 3.45
    const ring = (color: number, from: number, a: number, to: number, b: number) =>
      shell.cylinder(x, y, color, z+from*size, a*size, z+to*size, b*size)
    ring(carbon, -1.41,.588,-.16,.544)
    for (let i = 0; i < 4; i++) ring(i === 3 ? alloy : dark,-1.145+i*.113,.625,-1.109+i*.113,.625)
    ring(silver,-.716,.631,-.613,.599)
    ring(dark,-.607,.59,-.51,.552)
    ring(alloy,-.5,.571,-.085,.499)
    ring(dark,-.084,.521,0,.507)
    lights.cylinder(x,y,jet,z,.419*size,z+.018,.433*size)
    lights.cylinder(x,y,0xe6ffff,z+.02,.335*size,z+.029,.328*size)
    for (let i = 0; i < 12; i++) {
      const a = i*Math.PI/6
      const p = (r: number, angle: number, d: number): Point =>
        [x+Math.cos(a+angle)*r*size, y+Math.sin(a+angle)*r*size, z+d*size]
      shell.face(carbon,p(.598,-.15,-.52),p(.598,.15,-.52),p(.528,.201,-.04),p(.528,-.201,-.04))
    }
  }
  const finish = storm ? storm.surfaces.wear(hull, { tile: 3.4, vertexColors: true, side: T.DoubleSide, clear: .5 }) : new T.MeshStandardMaterial({
    vertexColors: true, metalness: .32, roughness: .315, side: T.DoubleSide,
  })
  group.add(new T.Mesh(storm ? measure(shell.geometry()) : shell.geometry(), finish), canopy(storm),
    new T.Mesh(lights.geometry(), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })))
  graphics(index, group, storm)
  return { group, update: drive(group, glow, jet) }
}
