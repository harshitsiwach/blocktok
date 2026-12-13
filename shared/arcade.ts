import type { GameId } from './catalog.ts'
import { Flight, type EventKind } from './flight.ts'
import { BeatFlux } from './games/beat.ts'
import { HoopHeat } from './games/hoops.ts'
import { ReefPop } from './games/reef.ts'
import type { Cue } from './games/round.ts'
import { SkyStack } from './games/stack.ts'
import type { Layout } from './layout.ts'

export function newGame(id: GameId, seed: number, effect?: (event: EventKind | Cue, value: number) => void, layout?: Layout) {
  switch (id) {
    case 'nova': return new Flight(seed, effect, layout)
    case 'stack': return new SkyStack(seed, effect, layout)
    case 'reef': return new ReefPop(seed, effect, layout)
    case 'beat': return new BeatFlux(seed, effect, layout)
    case 'hoops': return new HoopHeat(seed, effect, layout)
  }
}

export type Simulation = ReturnType<typeof newGame>
