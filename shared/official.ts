import { games, type GameId } from './catalog.ts'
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
export const originals = [
  'strike', 'made-jump', 'powder', 'made-kart', 'slice', 'made-doom', 'nova', 'made-hopper', 'stack', 'made-survivor', 'reef', 'made-skate',
  'made-golf', 'beat', 'made-space', 'made-maze', 'hoops', 'made-flap', 'made-bomber', 'made-brick', 'made-sling', 'made-whack', 'made-catch', 'made-flip',
]
export const isArcade = (id: unknown): id is ArcadeId => typeof id === 'string' && Object.hasOwn(arcade, id)
export const isSample = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(samples, id)
export const isOfficial = (id: unknown): id is string => typeof id === 'string' && (Object.hasOwn(official, id) || isSample(id))
