import { games, type GameId } from './catalog.ts'
import { newThing, newThen, readCreation, type Creation, type Scene, type Thing } from './maker/doc.ts'
import { starters } from './maker/starters.ts'

// The three newer games run entirely in the browser, so they live beside the original replay-verified five.
export const arcade = {
  strike: { name: 'Rift Strike', genre: 'First-person shooter', about: 'Hold the rift. Keep moving, keep shooting.' },
  powder: { name: 'Powder Rush', genre: 'Snowboarding', about: 'Outrun the avalanche. Style is score.' },
  slice: { name: 'Blade Frenzy', genre: 'Slicing', about: 'Sixty seconds. Slice everything except the bombs.' },
} as const
const classics: Record<GameId, string> = {
  nova: 'Weave through meteors and break into overdrive.', stack: 'Drop each floor dead centre. How high can you build?', reef: 'Pop matching sea creatures before the moves run out.',
  beat: 'Hit every note as it lands.', hoops: 'Read the rim, bend the arc, beat the clock.',
}
export type ArcadeId = keyof typeof arcade
export interface Official { name: string; genre: string; about: string }
export const official: Record<ArcadeId | GameId, Official> = {
  ...arcade, ...Object.fromEntries(Object.entries(games).map(([id, g]) => [id, { name: g.name, genre: g.genre, about: classics[id as GameId] }])) as Record<GameId, Official>,
}
// Every maker template is also a finished game, so the feed is never empty and anyone can remix it.
export const samples = Object.fromEntries(starters.filter(s => !s.id.startsWith('blank')).map(s => [`made-${s.id}`, s]))
export const SAMPLE_SEED = 3

// A template is one level, so it stays easy to change. The version in the feed is a full game: more levels, a boss to finish on, combos.
interface Tour { worlds?: Scene[]; seeds?: number[]; combo?: boolean; boss?: Partial<Thing> & Pick<Thing, 'name' | 'art'>; at?: number }
const tours: Record<string, Tour> = {
  jump: { worlds: ['cave', 'sky'], seeds: [5, 8] }, space: { worlds: ['sea', 'lava'], combo: true, boss: { name: 'Mothership', art: 'ufo', move: 'hover', speed: 3, hp: 24, shoots: 4, size: 2.8, points: 600 } },
  doom: { worlds: ['lava'], boss: { name: 'Crypt King', art: 'ogre', move: 'chase', speed: 2, hp: 22, shoots: 2, size: 1.9, points: 800 } }, hopper: { worlds: ['snow', 'city'] }, maze: { worlds: ['spooky', 'space'], seeds: [14, 13] }, golf: { worlds: ['candy', 'snow', 'space', 'desert'], seeds: [6, 7, 4, 12] },
  sling: { worlds: ['snow', 'spooky'], seeds: [2, 4] }, brick: { worlds: ['sky', 'sky'], combo: true }, bomber: { worlds: ['cave'], seeds: [16], combo: true }, survivor: { combo: true }, skate: { combo: true }, whack: { combo: true }, catch: { combo: true },
}
const full = new Map<string, Creation>()
export function sampleOf(id: string): Creation {
  const known = full.get(id)
  if (known) return known
  const { make, id: kind } = samples[id], base = make(SAMPLE_SEED), { worlds = [], seeds = [], combo = base.combo, boss } = tours[kind] ?? {}
  const more = worlds.map((scene, i) => { const { w, h, map, start, places } = make(seeds[i] ?? SAMPLE_SEED + (i + 1) * 11); return { w, h, map, start, places, scene } }), things = [...base.things]
  if (boss) {
    const last = more.at(-1)!, at = things.length, away = last.places.filter(([i]) => things[i].touch === 'hurt').sort((a, b) => Math.hypot(b[1] - last.start[0], b[2] - last.start[1]) - Math.hypot(a[1] - last.start[0], a[2] - last.start[1]))[0]
    things.push(newThing({ touch: 'hurt', float: true, ...boss }))
    last.places = [...last.places.filter(p => p !== away), [at, away[1], away[2]]]
  }
  const doc = readCreation({ ...base, combo, things, more, rules: boss ? [...base.rules, { when: 'zap', thing: things.length - 1, n: 0, then: [{ ...newThen('say'), text: 'Boss down!' }, newThen('shake')] }] : base.rules })
  full.set(id, doc)
  return doc
}
export const originals = [
  'strike', 'made-jump', 'powder', 'made-rush', 'slice', 'made-boss', 'made-kart', 'made-doom', 'nova', 'made-hopper', 'stack', 'made-survivor', 'reef', 'made-skate',
  'made-golf', 'beat', 'made-space', 'made-maze', 'hoops', 'made-flap', 'made-bomber', 'made-brick', 'made-sling', 'made-whack', 'made-catch', 'made-flip',
]
export const isArcade = (id: unknown): id is ArcadeId => typeof id === 'string' && Object.hasOwn(arcade, id)
export const isSample = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(samples, id)
export const isOfficial = (id: unknown): id is string => typeof id === 'string' && (Object.hasOwn(official, id) || isSample(id))
