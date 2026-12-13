import type { Layout } from '../layout.ts'
import { Round, type Feedback } from './round.ts'

export const FLIGHT_TIME = 45
export const RIM_HEIGHT = 592
export const SHOT_RANGE = 460

// Use the same parabola for the guide, the ball and the fixed rim crossing.
export function shotAt(aim: number, age: number) {
  const t = age / FLIGHT_TIME
  return { x: aim*t, y: RIM_HEIGHT*t + 1560*t*(1-t), radius: Math.max(52, 105-53*t) }
}

export class HoopHeat extends Round {
  readonly kind = 'hoops'
  shots = 0
  baskets = 0
  released = -100
  aim = 0
  made = false
  private direction: number
  private readonly layout?: Layout
  rim = 0

  constructor(seed: number, cue?: Feedback, layout?: Layout) {
    super(seed, cue)
    this.layout = layout
    this.direction = this.rand() < .5 ? -1 : 1
    if (layout) this.rim = (layout.pattern[0]-2)*135
  }
  get age() { return this.tick-this.released }
  get ready() { return this.age >= 69 }
  get over() { return this.timedOut || (this.shots >= 18 && this.ready) }
  get cleared() { return this.over && this.baskets >= 10 }
  accepts(action: number) { return action >= 1 && action <= 2*SHOT_RANGE+1 }
  step(action = 0) {
    if (this.over) return
    this.tick++
    if ((this.layout || this.baskets >= 2) && !(this.made && this.age <= 62)) {
      this.rim += this.direction * (this.layout?.setting ?? Math.min(6, 2 + Math.floor(this.baskets/3)))
      if (Math.abs(this.rim) >= 285) this.direction *= -1
    }
    if (action && this.ready) {
      this.aim = action - SHOT_RANGE - 1
      this.released = this.tick
      this.made = false
      this.shots++
      this.cue('shoot', 0)
    }
    if (this.age === FLIGHT_TIME) {
      const error = Math.abs(this.aim - this.rim)
      if (error <= 82) {
        this.made = true
        this.baskets++
        this.award(error <= 32 ? 'swish' : 'basket', error <= 32 ? 340 : 235, error <= 32 ? 5 : 3)
      } else {
        this.miss()
      }
    }
    if (this.age === 63) {
      if (this.layout) this.rim = (this.layout.pattern[this.shots % this.layout.pattern.length]-2)*135
      else if (this.made && this.baskets === 1) this.rim = this.direction * (165+Math.floor(this.rand()*85))
    }
  }
}
