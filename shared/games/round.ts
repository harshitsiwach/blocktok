import { games, type GameId } from '../catalog.ts'
import { randomSource } from '../flight.ts'
import { HZ } from '../tape.ts'

export type Cue = 'land' | 'perfect' | 'pop' | 'wave' | 'good' | 'miss' | 'basket' | 'swish' | 'shoot'
export type Feedback = (cue: Cue, points: number) => void

export abstract class Round {
  abstract readonly kind: Exclude<GameId, 'nova'>
  readonly rand: () => number
  protected readonly cue: Feedback
  tick = 0
  score = 0
  shards = 0
  streak = 0
  topCombo = 1

  constructor(seed: number, cue: Feedback = () => {}) {
    this.rand = randomSource(seed)
    this.cue = cue
  }

  get timedOut() { return this.tick >= games[this.kind].seconds * HZ }
  get combo() { return 1 + Math.min(4, Math.floor(this.streak/3)) }

  protected award(cue: Cue, points: number, shards: number) {
    this.streak++
    this.topCombo = Math.max(this.topCombo, this.combo)
    this.shards += shards
    this.score += points * this.combo
    this.cue(cue, points * this.combo)
  }

  protected miss() {
    this.streak = 0
    this.cue('miss', 0)
  }
}
