import type { Layout } from '../layout.ts'
import { Round, type Feedback } from './round.ts'

export const BEAT = 30 // 120 BPM at 60 ticks per second
export const LEAD = BEAT*3
export const beatKeys = ['D','F','J','K']

export class BeatFlux extends Round {
  readonly kind = 'beat'
  readonly notes: { at: number; lane: number }[] = []
  readonly pressed = [-100,-100,-100,-100]
  cursor = 0
  lives = 6
  lastHit = -60
  lastLane = -1
  hits = 0

  constructor(seed: number, cue?: Feedback, layout?: Layout) {
    super(seed, cue)
    if (layout) {
      for (let i = 0; i * layout.setting < 96 * BEAT; i++) {
        const lane = layout.pattern[i % layout.pattern.length]
        if (lane < 4) this.notes.push({ at: LEAD + layout.setting*i, lane })
      }
      return
    }
    let lane = Math.floor(this.rand()*4)
    for (let i = 0; i < 96; i++) {
      const at = LEAD + BEAT*i
      lane = (lane+1+Math.floor(this.rand()*3))%4
      this.notes.push({ at, lane })
      if ((i >= 20 && i%4 === 3) || (i >= 48 && i%2 === 1) || i >= 80) {
        lane = (lane+2)%4
        this.notes.push({ at: at+BEAT/2, lane })
      }
    }
  }

  get cleared() { return this.timedOut && this.lives > 0 }
  get over() { return !this.lives || this.timedOut }
  accepts(action: number) { return action >= 1 && action <= 4 }
  step(action = 0) {
    if (this.over) return
    this.tick++
    const note = this.notes[this.cursor]
    if (action) this.pressed[action-1] = this.tick
    if (!note) return
    const difference = this.tick - note.at
    if (difference > 9) {
      this.cursor++
      this.lives--
      this.miss()
    } else if (action && this.tick >= LEAD-16) {
      if (action-1 === note.lane && Math.abs(difference) <= 9) {
        this.cursor++
        this.hits++
        this.lastHit = this.tick
        this.lastLane = note.lane
        const perfect = Math.abs(difference) <= 4
        this.award(perfect ? 'perfect' : 'good', perfect ? 90 : 50, perfect ? 1 : 0)
        if (this.streak%12 === 0) this.lives = Math.min(6, this.lives + 1)
      } else {
        this.lives--
        this.miss()
        if (difference >= -9) this.cursor++
      }
    }
  }
}
