import { isSticker } from './stickers.ts'

export const controls = ['run', 'dash', 'fly', 'walk', 'step', 'drive', 'slide', 'aim', 'tap'] as const
export const views = ['flat', '3d', 'eyes'] as const
export const styles = ['toy', 'pixel', 'neon', 'paper', 'ink', 'lcd'] as const
export const scenes = ['meadow', 'desert', 'snow', 'city', 'space', 'sea', 'candy', 'cave', 'lava', 'spooky', 'sky', 'court'] as const
export const weathers = ['none', 'rain', 'snow', 'leaves', 'embers', 'stars', 'bubbles', 'petals'] as const
export const moods = ['none', 'happy', 'hype', 'chill', 'spooky', 'retro', 'epic', 'funky'] as const
export const moves = ['still', 'patrol', 'lift', 'chase', 'flee', 'wander', 'hover', 'hop', 'bounce', 'circle', 'fall', 'left', 'right', 'up', 'down', 'march', 'pop', 'ball', 'race'] as const
export const touches = ['none', 'collect', 'hurt', 'win', 'bounce', 'key', 'heal', 'shield', 'fast', 'gate', 'talk', 'portal', 'push', 'solid', 'carry', 'magnet', 'double', 'big'] as const
export const powers = ['none', 'shoot', 'spread', 'slash', 'dash', 'bomb', 'blink', 'boomerang'] as const
export const wins = ['reach', 'collect', 'defeat', 'score', 'survive', 'laps', 'endless'] as const
export const origins = ['top', 'right', 'left', 'bottom', 'edges', 'anywhere'] as const
export const whens = ['start', 'every', 'time', 'score', 'touch', 'zap', 'gone', 'hurt', 'press', 'combo', 'half'] as const
export const acts = ['score', 'life', 'say', 'spawn', 'clear', 'turn', 'open', 'flip', 'fast', 'freeze', 'shield', 'grow', 'shrink', 'dark', 'shake', 'home', 'win', 'lose', 'gift', 'double', 'magnet'] as const

export type Control = (typeof controls)[number]
export type View = (typeof views)[number]
export type Style = (typeof styles)[number]
export type Scene = (typeof scenes)[number]
export type Weather = (typeof weathers)[number]
export type Mood = (typeof moods)[number]
export type Move = (typeof moves)[number]
export type Touch = (typeof touches)[number]
export type Power = (typeof powers)[number]
export type Win = (typeof wins)[number]
export type Origin = (typeof origins)[number]
export type When = (typeof whens)[number]
export type Act = (typeof acts)[number]

export const tiles = { '.': 'Empty', '#': 'Ground', '=': 'Bricks', b: 'Crate', '-': 'Ledge', '^': 'Spikes', '~': 'Liquid', o: 'Spring', i: 'Ice', h: 'Ladder', l: 'Lock', '*': 'Decor' } as const
export type Tile = keyof typeof tiles

export interface Thing {
  name: string
  art: string
  size: number
  move: Move
  speed: number
  touch: Touch
  points: number
  hp: number
  shoots: number
  float: boolean
  stomp: boolean
  miss: boolean
  say: string
}
export interface Hero {
  art: string
  size: number
  speed: number
  jump: number
  gravity: number
  jumps: number
  hold: boolean
  lives: number
  power: Power
  shot: string
  rate: number
  auto: boolean
}
export interface Wave { thing: number; from: Origin; every: number; after: number; ramp: boolean }
export interface Then { do: Act; thing: number; n: number; text: string }
export interface Rule { when: When; thing: number; n: number; then: Then[] }
// Extra levels share the hero, characters, look and rules. Only the place changes.
export interface Level { w: number; h: number; map: string; start: [number, number]; places: [number, number, number][]; scene: Scene }
export interface Creation {
  v: 1
  title: string
  about: string
  control: Control
  view: View
  side: boolean
  look: { style: Style; scene: Scene; ground: string; block: string; dark: boolean; weather: Weather }
  music: Mood
  hero: Hero
  goal: { win: Win; n: number; time: number }
  loop: 0 | 1 | 2
  w: number
  h: number
  map: string
  start: [number, number]
  things: Thing[]
  places: [number, number, number][]
  waves: Wave[]
  rules: Rule[]
  pixels: string[]
  combo: boolean
  more: Level[]
}
// Ground and block colours that suit each world.
export const colours: Record<Scene, [ground: string, block: string]> = {
  meadow: ['#5cc154', '#d98a4e'], desert: ['#e8b96a', '#b5673c'], snow: ['#d7ebf7', '#6f8fb3'], city: ['#4a5bff', '#ff4fd8'], space: ['#3b3f8f', '#36e4ff'], sea: ['#2f8fb5', '#ffb55c'],
  candy: ['#ff9ccb', '#b46bff'], cave: ['#5a6388', '#8a6248'], lava: ['#4a2b3f', '#ff6b3d'], spooky: ['#54447c', '#86466a'], sky: ['#7cc46a', '#f08a5d'], court: ['#5fbf6a', '#c98a5a'],
}
export const dress = (look: Creation['look'], scene: Scene): Creation['look'] => scene === look.scene || look.style === 'lcd' ? { ...look, scene } : { ...look, scene, ground: colours[scene][0], block: colours[scene][1] }
// Games made before levels and combos existed simply have neither.
export const levelsOf = (doc: Creation): Creation[] => [doc, ...(doc.more ?? []).map(({ scene, ...level }) => ({ ...doc, ...level, look: dress(doc.look, scene), more: [] }))]

export const LIMITS = {
  title: 32, about: 120, name: 14, say: 60, things: 16, places: 260, waves: 8, rules: 12, then: 3, pixels: 10,
  minW: 8, maxW: 120, minH: 8, maxH: 48, cells: 2880, bytes: 120_000, levels: 8,
}
export const CHUNK = 12
export const PIX = 16
export const inks = ['#0b0d17', '#3a3f58', '#7d86a6', '#c4cce2', '#ffffff', '#5a2a1c', '#a3532b', '#e28743', '#f6c287', '#ffe9c9', '#7a1230', '#d6274c', '#ff6f7d',
  '#ff9a3c', '#ffd23f', '#fff48a', '#1d5c3a', '#2fa84f', '#8fe05a', '#134a6b', '#1f8fd6', '#6fd6ff', '#26247b', '#5b4be0', '#a58bff', '#6a1b7d', '#c93fd0', '#ff9bea'] as const
const inkKeys = 'abcdefghijklmnopqrstuvwxyzAB'
export const inkOf = (key: string) => inks[inkKeys.indexOf(key)]
export const inkKey = (index: number) => inkKeys[index]

export const sideOnly: Control[] = ['run', 'dash', 'fly']
export const topOnly: Control[] = ['walk', 'step', 'drive']
export const loops: Control[] = ['dash', 'fly']
export const canSeeThroughEyes = (control: Control) => control === 'walk' || control === 'drive'

export const newThing = (values: Partial<Thing> = {}): Thing => ({
  name: 'Thing', art: 'star', size: 1, move: 'still', speed: 4, touch: 'collect', points: 10, hp: 0, shoots: 0, float: false, stomp: false, miss: false, say: '', ...values,
})
export const newHero = (values: Partial<Hero> = {}): Hero => ({
  art: 'fox', size: 1, speed: 5, jump: 5, gravity: 5, jumps: 1, hold: false, lives: 3, power: 'none', shot: 'star', rate: 5, auto: false, ...values,
})
export const newThen = (act: Act): Then => ({ do: act, thing: 0, n: { score: 10, life: 1, gift: 10, double: 8, magnet: 8 }[act as string] ?? 3, text: '' })

export class BadCreation extends Error {}

type Raw = Record<string, unknown>
const bad = (what: string): never => { throw new BadCreation(what) }
const object = (value: unknown, what: string): Raw => value && typeof value === 'object' && !Array.isArray(value) ? value as Raw : bad(`${what} is missing.`)
const list = (value: unknown, max: number, what: string): unknown[] => Array.isArray(value) ? value.length <= max ? value : bad(`Use up to ${max} ${what}.`) : bad(`${what} is missing.`)
const one = <T extends string>(value: unknown, options: readonly T[], what: string): T => options.includes(value as T) ? value as T : bad(`Unknown ${what}.`)
const flag = (value: unknown) => value === true
const colour = (value: unknown) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : bad('Use a colour like #44cc66.')
function number(value: unknown, min: number, max: number, what: string, whole = true) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (whole && !Number.isInteger(value))) bad(`${what} must be ${min}-${max}.`)
  return value as number
}
function text(value: unknown, max: number, what: string, needed = false) {
  if (typeof value !== 'string') return bad(`${what} is missing.`)
  const clean = value.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim()
  if ((needed && !clean) || clean.length > max) return bad(`${what}: use ${needed ? 1 : 0}-${max} characters.`)
  return clean
}

export function readCreation(value: unknown): Creation {
  const raw = object(value, 'Game')
  if (raw.v !== 1) bad('This file was not made with the BlockTok maker.')
  const control = one(raw.control, controls, 'controls')
  const side = sideOnly.includes(control) || (!topOnly.includes(control) && flag(raw.side))
  const view = one(raw.view, views, 'view')
  const pixels = list(raw.pixels, LIMITS.pixels, 'drawings').map(p => typeof p === 'string' && p.length === PIX * PIX && [...p].every(c => c === '.' || inkKeys.includes(c)) ? p : bad('A drawing is damaged.'))
  const art = (id: unknown) => isSticker(id) || (typeof id === 'string' && /^p\d$/.test(id) && Number(id[1]) < pixels.length) ? id as string : bad('Unknown picture.')

  const things = list(raw.things, LIMITS.things, 'characters').map((item, i): Thing => {
    const t = object(item, `Character ${i + 1}`)
    return {
      name: text(t.name, LIMITS.name, 'Character name', true), art: art(t.art), size: number(t.size, .5, 4, 'Size', false), move: one(t.move, moves, 'movement'),
      speed: number(t.speed, 1, 10, 'Speed'), touch: one(t.touch, touches, 'touch effect'), points: number(t.points, 0, 1000, 'Points'), hp: number(t.hp, 0, 50, 'Hits'),
      shoots: number(t.shoots, 0, 5, 'Shooting'), float: flag(t.float), stomp: flag(t.stomp), miss: flag(t.miss), say: text(t.say, LIMITS.say, 'Speech'),
    }
  })
  const index = (n: unknown) => number(n, 0, Math.max(0, things.length - 1), 'Character')

  const h = object(raw.hero, 'Hero'), look = object(raw.look, 'Look'), goal = object(raw.goal, 'Goal')
  const loop = loops.includes(control) ? number(raw.loop, 0, 2, 'Repeat') as Creation['loop'] : 0
  const place = (from: Raw) => {
    const w = number(from.w, LIMITS.minW, LIMITS.maxW, 'Width'), h = number(from.h, LIMITS.minH, LIMITS.maxH, 'Height')
    if (w * h > LIMITS.cells) bad(`Levels can have up to ${LIMITS.cells} squares.`)
    if (loop && w % CHUNK) bad(`Repeating levels must be a multiple of ${CHUNK} wide.`)
    if (typeof from.map !== 'string' || from.map.length !== w * h || ![...from.map].every(c => Object.hasOwn(tiles, c))) bad('The level map is damaged.')
    const cell = (x: unknown, y: unknown): [number, number] => [number(x, 0, w - 1, 'Position'), number(y, 0, h - 1, 'Position')], start = list(from.start, 2, 'start')
    return {
      w, h, map: from.map as string, start: cell(start[0], start[1]), places: list(from.places, LIMITS.places, 'placed characters').map((item): [number, number, number] => {
        const [n, x, y] = list(item, 3, 'position')
        if (!things.length) bad('Unknown character.')
        return [index(n), ...cell(x, y)]
      }),
    }
  }
  const first = place(raw)
  const win = one(goal.win, wins, 'goal')

  return {
    v: 1, title: text(raw.title, LIMITS.title, 'Title', true), about: text(raw.about, LIMITS.about, 'Description'), control, side,
    view: view === 'eyes' && !canSeeThroughEyes(control) ? '3d' : view,
    look: { style: one(look.style, styles, 'style'), scene: one(look.scene, scenes, 'scene'), ground: colour(look.ground), block: colour(look.block), dark: flag(look.dark), weather: one(look.weather, weathers, 'weather') },
    music: one(raw.music, moods, 'music'),
    hero: {
      art: art(h.art), size: number(h.size, .5, 3, 'Size', false), speed: number(h.speed, 1, 10, 'Speed'), jump: number(h.jump, 1, 10, 'Jump'), gravity: number(h.gravity, 1, 10, 'Gravity'),
      jumps: number(h.jumps, 0, 3, 'Jumps'), hold: flag(h.hold), lives: number(h.lives, 1, 9, 'Lives'), power: one(h.power, powers, 'power'), shot: art(h.shot), rate: number(h.rate, 1, 10, 'Rate'), auto: flag(h.auto),
    },
    goal: { win, n: number(goal.n, 0, 100_000, 'Goal'), time: number(goal.time, 0, 600, 'Time limit') },
    loop, w: first.w, h: first.h, map: first.map, start: first.start, things, places: first.places,
    waves: list(raw.waves, LIMITS.waves, 'waves').map((item): Wave => {
      const wave = object(item, 'Wave')
      if (!things.length) bad('Unknown character.')
      return { thing: index(wave.thing), from: one(wave.from, origins, 'direction'), every: number(wave.every, .2, 30, 'Seconds', false), after: number(wave.after, 0, 300, 'Seconds', false), ramp: flag(wave.ramp) }
    }),
    rules: list(raw.rules, LIMITS.rules, 'rules').map((item): Rule => {
      const rule = object(item, 'Rule')
      return {
        when: one(rule.when, whens, 'event'), thing: index(rule.thing), n: number(rule.n, 0, 100_000, 'Rule number', false),
        then: list(rule.then, LIMITS.then, 'actions').map((entry): Then => {
          const act = object(entry, 'Action')
          return { do: one(act.do, acts, 'action'), thing: index(act.thing), n: number(act.n, -10_000, 10_000, 'Action number', false), text: text(act.text, LIMITS.say, 'Message') }
        }),
      }
    }),
    pixels, combo: flag(raw.combo),
    more: list(raw.more ?? [], LIMITS.levels - 1, 'extra levels').map(item => { const level = object(item, 'Level'); return { ...place(level), scene: one(level.scene, scenes, 'scene') } }),
  }
}

export function problems(doc: Creation): string[] {
  const [first, ...rest] = levelsOf(doc), found = missing(first)
  for (const [i, level] of rest.entries()) for (const text of missing(level)) found.push(`Level ${i + 2}: ${text[0].toLowerCase()}${text.slice(1)}`)
  return found
}
function missing(doc: Creation): string[] {
  const found: string[] = []
  const has = (test: (thing: Thing) => boolean) => doc.places.some(([i]) => test(doc.things[i])) || doc.waves.some(w => test(doc.things[w.thing]))
  const scripted = doc.rules.some(rule => rule.then.some(then => then.do === 'win' || then.do === 'spawn'))
  if (scripted) return found
  if (doc.goal.win === 'reach' && !has(t => t.touch === 'win')) found.push('Add a finish: a character that wins the game when touched.')
  if (doc.goal.win === 'collect' && !has(t => t.touch === 'collect')) found.push('Add something to collect.')
  // Brick breakers count the crates themselves as targets.
  if (doc.goal.win === 'defeat' && !has(t => t.hp > 0) && !(has(t => t.move === 'ball') && doc.map.includes('b'))) found.push('Add an enemy that can be defeated.')
  if (doc.goal.win === 'laps' && doc.places.filter(([i]) => doc.things[i].touch === 'gate').length < 2) found.push('Place at least two gates to make a lap.')
  if (doc.goal.win === 'survive' && !doc.goal.n) found.push('Set how many seconds players need to survive.')
  if (doc.goal.win === 'score' && !doc.goal.n) found.push('Set the score players need to win.')
  if (doc.control === 'tap' && !doc.places.length && !doc.waves.length) found.push('Add something to tap.')
  return found
}
