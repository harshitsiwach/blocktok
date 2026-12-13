import * as T from 'three'
import { randomSource, type Flight, type EventKind } from '../../../shared/flight.ts'

const LANE = 4.8
const D = new T.Object3D()
const light = new T.Color()
const sunset = new T.Color(0xe081a7)

function pool(parent: T.Group, geometry: T.BufferGeometry, material: T.Material, capacity: number) {
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count = 0
  parent.add(mesh)
  return mesh
}

function stamp(mesh: T.InstancedMesh, color?: number) {
  D.updateMatrix()
  mesh.setMatrixAt(mesh.count, D.matrix)
  if (color !== undefined) mesh.setColorAt(mesh.count, light.setHex(color))
  mesh.count++
}

function surface() {
  const uniforms = {
    travel: { value: 0 }, boost: { value: 0 }, shipX: { value: 0 }, zone: { value: 0 },
  }
  const mesh = new T.Mesh(new T.PlaneGeometry(540, 290), new T.ShaderMaterial({
    uniforms, transparent: true,
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
      }`,
    fragmentShader: `
      varying vec3 world;
      uniform float travel, boost, shipX, zone;
      float line(float d, float size) {return 1. - smoothstep(size, size+fwidth(d), abs(d));}
      float hash(vec2 p) {return fract(sin(dot(p, vec2(127.1,311.7))) * 43124.13);}
      void main() {
        float x = world.x, z = travel-world.z;
        float distanceZ = max(0., -world.z);
        float fog = smoothstep(36., 196., distanceZ);
        float side = abs(x) - 12.;
        vec3 blue = mix(vec3(.025,.72,1.),vec3(.1,1.,.78), zone*.46);
        vec3 pink = mix(vec3(.93,.16,.58),vec3(.71,.31,1.),zone*.5);
        vec3 accent = mix(pink, blue, step(x, 0.));
        vec3 sunset = vec3(.98,.45,.62);
        float band = sin(z*4.25 + sin(x*2.-z*2.44))*.5 + .5;
        float wave = hash(floor(vec2(x*.86+band, z*4.)));
        vec3 c = vec3(.057,.085,.215) + vec3(.11,.08,.22)*(.54*band+.4*wave);
        c += sunset * (.23 + .37*band) * exp(-abs(x-5.)*.075);
        if (side < 0.) {
          float lane = mod(x+12.,4.8);
          float edge = min(lane,4.8-lane);
          c = mix(vec3(.031,.061,.145),vec3(.16,.17,.35),distanceZ*.008);
          c += blue * .13*boost;
          c += vec3(.046,.03,.062) * hash(floor(vec2(x*28., z*.37)));
          c += vec3(.034,.055,.085)*line(mod(z+.07,8.)-.07,.028);
          c += vec3(.18,.29,.44)*line(edge,.045);
          c += vec3(.26,.54,.71) * line(edge,.085) * smoothstep(.45,.5,fract(z*.084));
          c += blue * .16 * exp(-edge*2.6);
          c += blue * .23 * exp(-abs(x-shipX)*.85 - abs(world.z-2.)*.13);
          c += sunset * .19 * smoothstep(0.,68.,distanceZ) * exp(-abs(x)*.13);
        }
        float border = line(side,.16) + .72 * line(abs(side)-.51,.073);
        c += accent * (border + .45 * exp(-abs(side)*1.14));
        c += vec3(.74) * line(side,.07);
        c += accent * line(side-1.14,.22) * step(.45,fract((z-abs(x)*.8)*.23));
        c += vec3(.14,.29,.53) * exp(-abs(side)*.33) * wave*.42;
        c = mix(c, vec3(.94,.5,.67), fog*.72);
        gl_FragColor = vec4(c, 1.-smoothstep(110.,215.,distanceZ));
      }`,
  }))
  mesh.rotateX(-Math.PI / 2)
  mesh.position.z = -115
  mesh.renderOrder = -5
  return mesh
}

function rockGeometry() {
  const g = new T.IcosahedronGeometry(1, 2)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const r = 1 + .13 * Math.sin(x*9+y*21) * Math.cos(z*13+x*5) + .1 * Math.cos(y*8-z)
    p.setXYZ(i, x*r, y*r, z*r)
  }
  g.computeVertexNormals()
  return g
}

function meteorMaterial() {
  return new T.ShaderMaterial({
    vertexShader: `
      varying vec3 n, local, eye;
      void main() {
        local = position;
        n = normalMatrix * mat3(instanceMatrix) * normal;
        vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        eye = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 n, local, eye;
      void main() {
        vec3 N = normalize(n);
        vec3 p = local * 4.3;
        float crack = abs(sin(p.x+sin(p.y*1.82)) + cos(p.z*1.53+p.y) + sin(p.z+p.y));
        float rim = pow(1.-abs(dot(N, normalize(eye))), 2.);
        float light = max(0., dot(N, normalize(vec3(-.5,1.,.5))));
        vec3 rock = mix(vec3(.095,.034,.122),vec3(.57,.14,.24), light);
        rock += vec3(1.,.15,.018) * (exp(-crack*6.) + rim * 1.67);
        rock += vec3(1.,.67,.13) * exp(-crack*21.);
        gl_FragColor = vec4(rock,1.);
      }`,
  })
}

function crystalGeometry() {
  const g = new T.OctahedronGeometry(1, 0)
  const p = g.getAttribute('position')
  const c = []
  for (let i = 0; i < p.count; i++) {
    const side = [0xffdd24, 0xff8a00, 0xffff8c, 0xffaf09][Math.floor(i/3) % 4]
    light.setHex(p.getY(i) > 0 ? 0xfffff3 : p.getY(i) < 0 ? 0xff7803 : side)
    c.push(light.r, light.g, light.b)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  return g
}

function buildPools(root: T.Group, glow: T.Texture) {
  const general = new T.MeshBasicMaterial()
  const rock = rockGeometry()
  return {
    rocks: pool(root, rock, meteorMaterial(), 32),
    shards: pool(root, crystalGeometry(), new T.MeshBasicMaterial({ vertexColors: true }), 24),
    cross: pool(root, new T.BoxGeometry(), general, 6),
    halo: pool(root, new T.PlaneGeometry(), new T.MeshBasicMaterial({
      transparent: true, blending: T.AdditiveBlending, depthWrite: false, map: glow,
    }), 48),
    rings: pool(root, new T.RingGeometry(.82, 1, 36), new T.MeshBasicMaterial({
      transparent: true, opacity: .85, side: T.DoubleSide, depthWrite: false,
    }), 48),
    spires: pool(root, rock, new T.MeshStandardMaterial({ flatShading: true }), 60),
    beacons: pool(root, new T.BoxGeometry(), general, 70),
    sparks: pool(root, new T.OctahedronGeometry(1, 0), general, 150),
    lines: pool(root, new T.BoxGeometry(), new T.MeshBasicMaterial({
      transparent: true, opacity: .58, depthWrite: false, blending: T.AdditiveBlending,
    }), 84),
  }
}

export class Course {
  readonly root = new T.Group()
  readonly camera = new T.PerspectiveCamera(60, 1, .1, 360)
  private ground = surface()
  private meshes: ReturnType<typeof buildPools>
  private rand = randomSource(242)
  private rocks = Array.from({length: 52}, () => ({
    x: 20 + this.rand()*61, y: this.rand()*19 - 10, z: this.rand()*256, w: 2 + this.rand()*9,
  }))
  private dust = Array.from({length: 84}, () => ({
    x: (this.rand()-.5)*60, y: this.rand()*32, z: this.rand()*90,
  }))
  private particles: { pos: T.Vector3; v: T.Vector3; life: number; tint: number }[] = []
  private roll = 0
  private shake = 0
  private power = 0
  private follow = 0
  private elapsed = 0
  private pilotX = 0

  constructor(glow: T.Texture) {
    this.meshes = buildPools(this.root, glow)
    this.root.add(this.ground)
  }

  reset() {
    this.shake = this.power = this.roll = this.follow = this.pilotX = this.elapsed = 0
    this.particles.length = 0
  }

  effect(kind: EventKind) {
    if (kind === 'hit') this.shake = .32
    if (!['shard', 'repair', 'smash', 'hit', 'boost'].includes(kind)) return
    const tint = kind === 'shard' ? 0xffde20 : kind === 'hit' || kind === 'smash' ? 0xff4e15 : 0x20eaff
    for (let i = 0; i < (kind === 'shard' ? 13 : 38); i++) {
      const angle = this.rand() * Math.PI*2, velocity = 3+this.rand()*8
      this.particles.push({
        pos: new T.Vector3(this.pilotX, 1.8, -1.15),
        v: new T.Vector3(Math.cos(angle)*velocity, Math.sin(angle)*velocity, this.rand()*17+1),
        life: .26+this.rand()*.42, tint: i % 4 ? tint : 0xffffff,
      })
    }
    if (this.particles.length > 150) this.particles.splice(0, this.particles.length - 150)
  }

  private obstacles(f: Flight) {
    const { rocks, shards, cross, rings, halo } = this.meshes
    for (let i = f.cursor; i < f.items.length; i++) {
      const item = f.items[i], z = (f.distance - item.at) / 100
      if (z < -186) break
      const x = item.lane * LANE
      const t = this.elapsed + i * 37
      const y = 1.88 + Math.sin(3*t) * .085
      const rock = item.kind === 'rock', repair = item.kind === 'repair'
      const color = rock ? 0xff301a : repair ? 0x05ffc7 : 0xffba00
      D.position.set(x, y, z)
      D.rotation.set(0, 0, 0)
      D.scale.setScalar(rock ? 8.7 : 4.9)
      stamp(halo, color)
      if (rock) {
        D.scale.set(2.04, 2.19, 1.72)
        D.rotation.set(.31*t, .48*t, .35*t)
        stamp(rocks)
      } else if (repair) {
        D.scale.set(1.63, .45, .41)
        stamp(cross, 0x28ffca)
        D.scale.set(.45, 1.63,.41)
        stamp(cross, 0x28ffca)
        D.scale.setScalar(1.23)
        stamp(rings, 0x25ffca)
      } else {
        D.rotation.set(.02, this.elapsed*3 + i*.51, .17)
        D.scale.set(.94,1.31,.94)
        stamp(shards)
      }
      D.position.y = .065
      D.rotation.set(-Math.PI/2,0,0)
      D.scale.setScalar(rock ? 2.13 : .65)
      stamp(rings, color)
    }
  }

  private environment(dt: number, travel: number) {
    const { spires, beacons, lines, sparks } = this.meshes
    this.rocks.forEach(({ x, y, z, w }, i) => {
      const near = (z + travel*.78) % 256 - 221
      const rise = T.MathUtils.smoothstep(near,-221,-155)
      D.position.set(x * (i % 2 ? 1 : -1), y * (i%4 ? 1 : .38) - 14, near)
      D.rotation.set(.08, i*9.48, x*.006 * (i%2 ? 1 : -1))
      D.scale.set(w*.87, w*3*rise, w)
      const mist = T.MathUtils.smoothstep(-near, 20, 209)
      stamp(spires, light.setHex(0x201d43).lerpHSL(sunset, mist*.82).getHex())
    })
    for (const s of [-1, 1]) {
      for (let i = 0; i < 10; i++) {
        const z = (travel + 20 + i*19) % 190 - 162
        const h = i%3 ? .84 : 3.1
        D.rotation.set(0,0,-.24*s)
        D.position.set((12.9+h*.13)*s, h*.46, z)
        D.scale.set(.48, h, .7)
        stamp(beacons, 0x22264c)
        D.position.z += .375
        D.scale.set(.194,h*.83,.07)
        stamp(beacons, s < 0 ? 0x77eeff : 0xff699f)
        D.position.y = h
        D.position.x += .12*s*h
        D.scale.set(.54,.13,.8)
        stamp(beacons, 0xcfeeff)
      }
    }
    D.rotation.set(0,0,0)
    this.dust.forEach(({ x, y, z }, i) => {
      if (Math.abs(x) < 7 && y < 6) return
      D.position.set(x, y, (z+travel*1.12)%90-70)
      D.scale.set(.02,.02,.46 + this.power*5)
      stamp(lines, i % 2 ? 0xf2ffff : 0x77baff)
    })
    this.particles = this.particles.filter(p => (p.life -= dt) > 0)
    for (const p of this.particles) {
      p.pos.addScaledVector(p.v, dt)
      D.position.copy(p.pos)
      D.scale.set(p.life*.176, p.life*.176, p.life*.61)
      stamp(sparks, p.tint)
    }
  }

  render(f: Flight, ship: T.Group, dt: number, motion: boolean) {
    const camera = this.camera
    this.elapsed += dt
    const aspect = innerWidth/innerHeight
    const narrow = T.MathUtils.clamp((1.45 - aspect), 0, 1)
    const ease = 1-Math.exp(-dt*9)
    this.power += ((f.boost ? 1 : 0) - this.power)*ease
    this.shake = Math.max(0, this.shake-dt)
    this.pilotX = f.x / 100 * LANE
    this.follow += (this.pilotX - this.follow) * (1-Math.exp(-dt*(10+7*narrow)))
    const steering = T.MathUtils.clamp((this.pilotX-this.follow)*.24,-.51,.51)
    this.roll += (steering - this.roll)*ease
    ship.position.set(this.pilotX,1.71 + .079*Math.sin(this.elapsed*5),0)
    ship.rotation.set(.015, -.27 * this.roll, -this.roll)
    ship.scale.setScalar(.352)
    ship.visible = f.hull > 0 && (!f.shield || f.shield % 10 < 7 || !!f.boost)
    const kick = motion ? this.shake : 0
    camera.aspect = aspect
    camera.fov = 61 + narrow*9 + this.power*(motion ? 9 : 2)
    camera.position.set(this.follow * (.54+narrow*.41)+kick*Math.sin(this.elapsed*138),
      8.45+narrow*6+kick*Math.cos(this.elapsed*83), 12.1+narrow*7.5)
    camera.rotation.set(-.184, 0, motion ? -.061*this.roll : 0)
    camera.updateProjectionMatrix()
    const u = this.ground.material.uniforms
    u.travel.value = f.distance / 100
    u.boost.value = this.power
    u.zone.value = f.sector - 1
    u.shipX.value = this.pilotX
    const pools = Object.values(this.meshes)
    for (const mesh of pools) mesh.count = 0
    this.obstacles(f)
    this.environment(dt, u.travel.value)
    for (const mesh of pools) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
    return this.power
  }
}
