import { games, type GameId } from './catalog.ts'

export const HZ = 60
export const TICKET_SCORE = 1500
export type Input = [tick: number, action: number]

interface Simulation {
  kind: GameId
  tick: number
  over: boolean
  step: (action?: number) => void
  accepts: (action: number) => boolean
}

// One integer command per simulation tick. Validate before advancing time so a
// malformed input cannot extend the run beyond its game's fixed duration.
export function replayTape<T extends Simulation>(game: T, tape: unknown, sample?: (state:T)=>void): T {
  function step(action?:number) {
    game.step(action)
    if(sample && (game.tick%HZ===0 || game.over)) sample(game)
  }
  const limit = games[game.kind].seconds * HZ
  if (!Array.isArray(tape) || tape.length > limit) throw new Error('Invalid input tape')
  for (const input of tape) {
    if (!Array.isArray(input) || input.length !== 2) throw new Error('Invalid input')
    const [tick, action] = input
    if (!Number.isInteger(tick) || tick < game.tick || tick >= limit ||
        !Number.isInteger(action) || !game.accepts(action)) throw new Error('Invalid controls')
    while (!game.over && game.tick < tick) step()
    if (game.over) throw new Error('Input after finish')
    step(action)
  }
  while (!game.over && game.tick < limit) step()
  if (!game.over) throw new Error('Unfinished game')
  return game
}
