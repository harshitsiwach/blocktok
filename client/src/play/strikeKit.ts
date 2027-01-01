import * as T from 'three'
import type { Mission } from './career.ts'
import { cable, join, put, ring, rod, slab } from '../storm/parts.ts'
import type { Storm } from '../storm/storm.ts'
import type { Recipe } from '../storm/surface.ts'

const suits = [[0xe4e9ff, 0xff7a4a, 0x3a3f6e], [0xffd257, 0x23294a, 0x7a3fae], [0x7dffd0, 0xffffff, 0x1f4a5c], [0xff6f91, 0xffe066, 0x2b2f52], [0x1c2038, 0x5df0ff, 0xd8def5], [0xff9a3d, 0x7dffb0, 0x4a2036], [0xc9a6ff, 0xff4d6d, 0x202a55]]
export const missions: Mission[] = [
  { id: 'kills', text: n => `Destroy ${n} machines`, start: 20, step: 25, keep: true }, { id: 'weak', text: n => `Hit ${n} weak spots`, start: 15, step: 25, keep: true }, { id: 'wave', text: n => `Reach wave ${n}`, start: 3, step: 2, most: 25 },
  { id: 'boom', text: n => `Get ${n} with grenades`, start: 5, step: 6, keep: true }, { id: 'streak', text: n => `Chain ${n} without a break`, start: 8, step: 4, most: 40 }, { id: 'pads', text: n => `Use ${n} launch pads`, start: 4, step: 4, keep: true },
  { id: 'rail', text: n => `Get ${n} with the Rail`, start: 6, step: 6, keep: true }, { id: 'boss', text: n => n === 1 ? 'Beat the Warden' : `Beat ${n} Wardens`, start: 1, step: 1, keep: true }, { id: 'quick', text: n => `Destroy ${n} in a second`, start: 3, step: 1, most: 7 },
]

const gunmetal: Recipe = { low: 0x1c2030, high: 0x444b62, groove: 0x07080e, grid: 'panels', cells: [3, 2], gap: .016, deep: .2, bumps: [26, .07], scratches: .8, wear: .9, rough: [.38, .2], metal: [.85, .15], seed: 21 }
// These three are almost white: each rider's colours are painted over them.
const paintwork: Recipe = { low: 0xc4c4c8, high: 0xf6f6f8, groove: 0x55555c, grid: 'panels', cells: [2, 2], gap: .012, deep: .22, bumps: [24, .04], scratches: .9, wear: .6, dirt: .3, rough: [.34, .16], metal: [.06, .7], seed: 23 }
const fabric: Recipe = { low: 0xa8a8ae, high: 0xf2f2f4, groove: 0x6a6a70, grid: 'weave', cells: [46, 46], gap: .02, deep: .5, bumps: [6, .3], rough: [.86, .1], seed: 25 }
const rubber: Recipe = { low: 0xb8b8bc, high: 0xeaeaec, groove: 0x70707a, grid: 'ribs', cells: [12, 12], deep: .5, bumps: [30, .06], rough: [.7, .12], seed: 27 }

// Weapons, held in two gloved hands. Forward is -z.
export function armory({ surfaces }: Storm, colours: readonly number[]) {
  const dark = surfaces.wear(gunmetal, { tile: .5, soak: .7, relief: .5 }), shell = surfaces.wear(paintwork, { tile: .45, tint: suits[0][0], soak: .8, clear: .5, relief: .5 }), trim = surfaces.wear(gunmetal, { tile: .3, tint: 0xa9b4ff }), glove = surfaces.wear(fabric, { tile: .36, relief: .6, tint: suits[0][2], soak: .5 }), cuff = surfaces.wear(rubber, { tile: .3, relief: .6, tint: suits[0][1] }), glass = surfaces.plain({ color: 0x0a1626, roughness: .05, metalness: .2, transparent: true, opacity: .55 }), hands = new T.Group(), lits: T.MeshBasicMaterial[] = []
  type Pile = Map<T.Material, T.BufferGeometry[]>
  const lay = (pile: Pile, p: T.Material, g: T.BufferGeometry) => { const list = pile.get(p); if (list) list.push(g); else pile.set(p, [g]) }, build = (pile: Pile) => { const g = new T.Group(); pile.forEach((list, p) => g.add(new T.Mesh(join(list), p))); return g }
  const block = (pile: Pile, p: T.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => lay(pile, p, put(slab(w, h, d, Math.min(w, h, d) * .28, 3), x, y, z, [rx, ry, rz]))
  const tube = (pile: Pile, p: T.Material, r: number, long: number, x: number, y: number, z: number, end = r) => lay(pile, p, put(rod(r, long, 20, end), x, y, z, [Math.PI / 2]))
  const hoop = (pile: Pile, p: T.Material, r: number, thick: number, x: number, y: number, z: number) => lay(pile, p, put(ring(r, thick, 28, 9), x, y, z))
  const both = (run: (side: number) => void) => { run(-1); run(1) }
  const bolts = (pile: Pile, x: number, spots: [number, number][], r = .0055) => { for (const [y, z] of spots) both(s => lay(pile, trim, put(rod(r, .006, 6), s * x, y, z, [0, 0, Math.PI / 2]))) }

  const guns = colours.map((colour, i) => {
    const g: Pile = new Map(), lit = new T.MeshBasicMaterial({ color: new T.Color(colour).multiplyScalar(1.5), toneMapped: false })
    lits.push(lit)
    // Every one has a grip with finger grooves, a trigger and its guard.
    block(g, dark, .052, .15, .068, 0, -.12, .13, -.34); for (let k = 0; k < 4; k++) block(g, cuff, .056, .012, .07, 0, -.085 - k * .026, .118 + k * .009, -.34)
    lay(g, dark, put(ring(.034, .006, 20, 7), 0, -.07, .075, [0, Math.PI / 2])); block(g, trim, .012, .036, .01, 0, -.072, .08, .3)
    if (i === 0) {
      block(g, dark, .086, .11, .34, 0, 0, .02); block(g, shell, .07, .046, .3, 0, .068, -.03); block(g, shell, .064, .062, .27, 0, .012, -.27); tube(g, dark, .017, .2, 0, .012, -.46); hoop(g, lit, .028, .006, 0, .012, -.55)
      block(g, dark, .05, .15, .078, 0, -.115, -.06, .16); block(g, lit, .054, .05, .05, 0, -.088, -.063, .16); block(g, dark, .055, .08, .17, 0, -.012, .25); hoop(g, dark, .022, .0045, 0, .117, -.1); block(g, lit, .005, .005, .005, 0, .117, -.1); block(g, dark, .012, .04, .02, 0, .096, .1)
      both(s => { block(g, shell, .008, .052, .17, s * .045, .004, .03); for (let k = 0; k < 4; k++) block(g, lit, .006, .013, .028, s * .034, .018, -.19 - k * .045) })
      for (let k = 0; k < 11; k++) block(g, trim, .03, .008, .012, 0, .0935, .1 - k * .024); for (let k = 0; k < 5; k++) hoop(g, dark, .0195, .0035, 0, .012, -.4 - k * .027); tube(g, trim, .025, .05, 0, .012, -.535, .021); bolts(g, .0435, [[.036, .15], [-.036, .15], [.036, -.1], [-.036, -.1]])
      lay(g, dark, cable([[.045, -.03, .13], [.075, -.05, .02], [.06, -.045, -.12], [.03, -.012, -.2]], .0065)); block(g, glass, .034, .034, .003, 0, .117, -.097); block(g, cuff, .057, .084, .012, 0, -.012, .338)
    } else if (i === 1) {
      block(g, dark, .13, .12, .32, 0, 0, .02); block(g, shell, .115, .05, .28, 0, .074, .01); both(s => { tube(g, dark, .034, .34, s * .037, .022, -.3); tube(g, lit, .024, .02, s * .037, .022, -.474); tube(g, lit, .011, .24, s * .058, .083, -.12); block(g, trim, .01, .06, .2, s * .068, 0, .03); for (let k = 0; k < 4; k++) hoop(g, trim, .0355, .0035, s * .037, .022, -.39 - k * .022) })
      block(g, shell, .15, .068, .15, 0, -.024, -.25); for (let k = 0; k < 4; k++) block(g, dark, .154, .072, .008, 0, -.024, -.2 - k * .032); block(g, dark, .08, .1, .18, 0, -.016, .26); block(g, trim, .05, .024, .05, 0, .11, .06)
      for (let k = 0; k < 5; k++) { tube(g, cuff, .0105, .05, .078, .02 - k * .0005, .1 - k * .026); tube(g, trim, .0108, .012, .078, .02, .122 - k * .026) } bolts(g, .066, [[.045, .15], [-.045, .15], [.045, -.1]]); block(g, cuff, .083, .104, .012, 0, -.016, .353); lay(g, dark, cable([[-.06, .05, .14], [-.1, .02, .04], [-.085, -.01, -.1], [-.05, .0, -.19]], .008)); hoop(g, trim, .012, .003, 0, .118, -.16)
    } else {
      block(g, dark, .08, .112, .42, 0, 0, .04); block(g, shell, .066, .05, .34, 0, .07, .02); both(s => { block(g, shell, .02, .062, .6, s * .037, .016, -.44); block(g, trim, .008, .05, .22, s * .044, 0, .08) }); block(g, lit, .02, .02, .58, 0, .016, -.44)
      for (let k = 0; k < 5; k++) hoop(g, k % 2 ? dark : lit, .046, .007, 0, .016, -.22 - k * .115); block(g, dark, .046, .05, .15, 0, .128, 0); tube(g, lit, .017, .012, 0, .128, .078); block(g, dark, .06, .09, .18, 0, -.012, .3)
      tube(g, dark, .026, .2, 0, .136, -.01); tube(g, trim, .03, .03, 0, .136, .09); tube(g, trim, .031, .036, 0, .136, -.11); tube(g, glass, .027, .004, 0, .136, -.13); for (let k = 0; k < 6; k++) both(s => block(g, dark, .007, .05, .03, s * .05, .016, -.26 - k * .078)); bolts(g, .041, [[.036, .2], [-.036, .2], [.036, -.12], [-.036, -.12]]); block(g, cuff, .064, .094, .012, 0, -.012, .393); lay(g, dark, cable([[.04, .03, .2], [.07, .06, .1], [.065, .05, -.06], [.04, .03, -.2]], .007))
    }
    const made = build(g)
    hands.add(made)
    return made
  })
  const arm: Pile = new Map()
  block(arm, glove, .086, .088, .094, .004, -.122, .132, -.3); for (let k = 0; k < 3; k++) { block(arm, glove, .092, .022, .034, 0, -.094 - k * .026, .098 + k * .008, -.3); block(arm, cuff, .03, .012, .03, .036, -.088 - k * .026, .088 + k * .008, -.3) }
  block(arm, glove, .098, .1, .36, .034, -.232, .32, .5, .12); block(arm, cuff, .108, .11, .05, .016, -.172, .212, .5, .12); block(arm, shell, .07, .03, .2, .04, -.17, .34, .5, .12); block(arm, trim, .03, .012, .06, .04, -.152, .32, .5, .12)
  block(arm, glove, .092, .07, .11, -.012, -.058, -.24, .1, .2); for (let k = 0; k < 4; k++) block(arm, glove, .03, .05, .024, .046, -.028, -.2 - k * .027, .1, .2, .3); block(arm, glove, .094, .098, 1.7, -.58, -.34, .345, .45, -.72); block(arm, cuff, .106, .108, .055, -.092, -.1, -.158, .45, -.72); block(arm, shell, .07, .03, .26, -.2, -.1, -.02, .45, -.72)
  hands.add(build(arm))
  // A faint light of its own. It hangs on the eye, not on the hands: when those are hidden a light in them would vanish too, and every shader would have to be built again.
  const fill = new T.PointLight(0xb9c4ff, .22, 2.4, 1.2)
  fill.position.set(-.05, .05, -.11)
  // Shell, cuffs and sleeves change with every level.
  const painted = [shell, cuff, glove, dark, trim].map(paint => ({ paint, own: paint.color.clone() }))
  const suit = (level: number) => suits[level % suits.length].forEach((hex, i) => painted[i].own.setHex(hex))
  // The eye gets used to a bright light, so a gun held right under the lamp does not burn out. `bright` is how much of its light arrives.
  const adapt = (bright: number) => { for (const { paint, own } of painted) paint.color.copy(own).multiplyScalar(1 / (1 + bright * .13)) }
  return { hands, fill, guns, suit, adapt, muzzle: [-.58, -.5, -.76] }
}

export type Boon = 'rapid' | 'power' | 'crit' | 'leech' | 'chain' | 'jump' | 'dash' | 'comet' | 'plate' | 'blast' | 'pierce' | 'glass'
export const boons: Record<Boon, { name: string; note: string; most: number; tone: string; mark: string }> = {
  rapid: { name: 'Hot barrel', note: 'Fire 18% faster', most: 4, tone: '#5df0ff', mark: '»' }, power: { name: 'Hard light', note: '20% more damage', most: 4, tone: '#ff6b8f', mark: '✦' }, crit: { name: 'Sharp eye', note: 'Weak spots hurt more', most: 2, tone: '#ffd257', mark: '◎' },
  leech: { name: 'Leech', note: 'Kills heal twice as much', most: 2, tone: '#6dff9a', mark: '+' }, chain: { name: 'Arc', note: 'Kills shock whoever is near', most: 3, tone: '#a58bff', mark: 'ϟ' }, jump: { name: 'Third wind', note: 'One more jump in the air', most: 2, tone: '#7fd8ff', mark: '⇈' },
  dash: { name: 'Blink drive', note: 'Dash 35% more often', most: 2, tone: '#5df0ff', mark: '➤' }, comet: { name: 'Comet', note: 'Dash through enemies to burn them', most: 2, tone: '#ff914d', mark: '☄' }, plate: { name: 'Plating', note: 'A shield now and every wave', most: 3, tone: '#75e6ff', mark: '⬡' },
  blast: { name: 'Bigger boom', note: 'Wider, faster grenades', most: 2, tone: '#ffb04d', mark: '✹' }, pierce: { name: 'Through and through', note: 'Pulse shots go on to the next', most: 1, tone: '#5df0ff', mark: '⇥' }, glass: { name: 'Glass cannon', note: '60% more damage, less health', most: 1, tone: '#ff4d6d', mark: '◇' },
}

function sign(draw: (c: CanvasRenderingContext2D) => void, w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}
// A floating card you can read across the arena and choose by walking into it or shooting it.
export function boonCard(id: Boon, have: number) {
  const { name, note, tone, mark } = boons[id], map = sign(c => {
    c.beginPath(); c.roundRect(6, 6, 500, 308, 46); c.fillStyle = '#0a0c20e0'; c.fill(); c.lineWidth = 9; c.strokeStyle = tone; c.stroke()
    c.textAlign = 'center'; c.fillStyle = tone; c.font = '900 104px sans-serif'; c.fillText(mark, 256, 122)
    c.fillStyle = '#fff'; c.font = `italic 900 ${name.length > 14 ? 44 : 56}px Exo, sans-serif`; c.fillText(name, 256, 196); c.fillStyle = '#cdd4f2'; c.font = `600 ${note.length > 28 ? 27 : 31}px Space, sans-serif`; c.fillText(note, 256, 246)
    for (let i = 0; i < have; i++) { c.fillStyle = tone; c.beginPath(); c.arc(256 + (i - (have - 1) / 2) * 28, 282, 8, 0, 7); c.fill() }
  }, 512, 320)
  const card = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false }))
  card.scale.set(2.5, 1.56, 1)
  return card
}

// Damage you can see. Textures are shared, so a long fight does not fill the graphics card.
export function numbers(scene: T.Scene) {
  const blank = new T.DataTexture(new Uint8Array(4), 1, 1)
  blank.needsUpdate = true
  const pool = Array.from({ length: 28 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ map: blank, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); s.visible = false; scene.add(s); return { s, life: 0, vx: 0, vy: 0, big: false } }), maps = new Map<string, T.Texture>()
  let at = 0
  return {
    show(x: number, y: number, z: number, n: number, big: boolean) {
      const text = String(Math.max(1, Math.round(n > 60 ? Math.round(n / 5) * 5 : n))), key = `${text}${big}`
      let map = maps.get(key)
      if (!map) { map = sign(c => { c.textAlign = 'center'; c.font = 'italic 900 78px Exo, sans-serif'; c.lineWidth = 13; c.lineJoin = 'round'; c.strokeStyle = '#080a1ce6'; c.strokeText(text, 96, 86); c.fillStyle = big ? '#ffd23f' : '#ffffff'; c.fillText(text, 96, 86) }, 192, 112); maps.set(key, map) }
      const p = pool[at = (at + 1) % pool.length]
      p.s.material.map = map
      p.s.material.needsUpdate = true
      p.s.position.set(x + (Math.random() - .5) * .5, y + .4, z + (Math.random() - .5) * .5)
      Object.assign(p, { life: .7, vx: (Math.random() - .5) * 1.4, vy: 2.6, big })
      p.s.visible = true
    },
    frame(dt: number, eye: T.Vector3) {
      for (const p of pool) if (p.life > 0) {
        p.life -= dt
        p.vy -= 5 * dt
        p.s.position.x += p.vx * dt
        p.s.position.y += p.vy * dt
        // The same size on screen near and far.
        const far = Math.min(26, p.s.position.distanceTo(eye)), size = far * (p.big ? .072 : .05) * (1 + Math.max(0, p.life - .58) * 6)
        p.s.scale.set(size * 1.7, size, 1)
        p.s.material.opacity = Math.min(1, p.life * 3)
        if (p.life <= 0) p.s.visible = false
      }
    },
    dispose() { maps.forEach(m => m.dispose()) },
  }
}

// Every fifth wave opens a new part of the rift.
export interface Sector { name: string; low: number; mid: number; high: number; sunTop: number; sunLow: number; fog: number; light: number; floor: number }
export const sectors: Sector[] = [
  { name: 'Violet hour', low: 0x9e1a52, mid: 0x2b0f5c, high: 0x030312, sunTop: 0xe0174d, sunLow: 0xf29e29, fog: 0x1a1140, light: 0xb7a4ff, floor: 0x2a36b8 }, { name: 'Drowned city', low: 0x0f8f86, mid: 0x0b2f63, high: 0x02060f, sunTop: 0x1fd6c1, sunLow: 0xe9ffd1, fog: 0x0a2438, light: 0x9fe8ff, floor: 0x1596a8 },
  { name: 'Red shift', low: 0xc23a12, mid: 0x4a0d1e, high: 0x0b0206, sunTop: 0xffb01f, sunLow: 0xfff1a8, fog: 0x2e0c18, light: 0xffb9a0, floor: 0xc22f3a }, { name: 'Whiteout', low: 0xb9c7ea, mid: 0x4c5aa6, high: 0x0a0f2c, sunTop: 0xffffff, sunLow: 0xbfe6ff, fog: 0x3a4577, light: 0xe6ecff, floor: 0x6f86ff },
]
