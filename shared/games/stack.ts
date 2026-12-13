import type { Layout } from '../layout.ts'
import { Round, type Feedback } from './round.ts'

export interface Floor {
  x: number
  z: number
  width: number
  depth: number
}

export class SkyStack extends Round {
  readonly kind = 'stack'
  readonly floors: Floor[] = [{ x: 0, z: 0, width: 1000, depth: 1000 }]
  readonly target: number
  private readonly speeds?: number[]
  cut?: { part: Floor; tick: number; spin: number; axis: 'x' | 'z' }
  lastDrop = -20
  perfect = false
  failed = false
  private side: number
  private offset = 1200
  private velocity = -1

  constructor(seed: number, cue?: Feedback, layout?: Layout) {
    super(seed, cue)
    this.target = layout?.setting ?? 30
    this.speeds = layout?.pattern.map(pace => [14, 21, 29, 38][pace])
    this.side = this.rand() < .5 ? 1 : -1
  }

  get height() { return this.floors.length - 1 }
  get top() { return this.floors[this.height] }
  get axis() { return this.height%2 ? 'z' : 'x' }
  get moving(): Floor { return { ...this.top, [this.axis]: this.top[this.axis] + this.side*this.offset } }
  get cleared() { return this.height >= this.target }
  get over() { return this.cleared || this.failed || this.timedOut }
  accepts(action: number) { return action === 1 }

  step(action = 0) {
    if (this.over) return
    this.tick++
    if (this.tick - this.lastDrop < 9) return
    if (!action) {
      const speed = this.speeds ? this.speeds[this.height % this.speeds.length] : 18 + Math.min(this.height, 22)
      this.offset += this.velocity * speed
      if (Math.abs(this.offset) >= 1200) this.velocity *= -1
      return
    }
    const axis = this.axis
    const length = axis === 'x' ? 'width' : 'depth'
    const next = { ...this.top }
    const delta = this.side * this.offset
    const loss = Math.abs(delta)
    this.lastDrop = this.tick
    this.perfect = loss <= 58
    if (loss >= next[length]) {
      this.failed = true
      this.cut = { part: this.moving, tick: this.tick, spin: Math.sign(delta), axis }
      this.miss()
      return
    }
    if (this.perfect) {
      this.award('perfect', 150, 4)
      if (this.streak % 3 === 0) {
        next.width = Math.min(1000, next.width + 100)
        next.depth = Math.min(1000, next.depth + 100)
      }
    } else {
      const part = this.moving
      // Retain just the intersection, then detach the slice beyond the ledge.
      part[length] = loss
      part[axis] = next[axis] + Math.sign(delta)*(next[length] + loss)/2
      this.cut = { part, tick: this.tick, spin: Math.sign(delta), axis }
      next[axis] += delta/2
      next[length] -= loss
      this.streak = 0
      this.score += 90
      this.shards++
      this.cue('land', 90)
    }
    this.floors.push(next)
    this.side = this.rand() < .5 ? 1 : -1
    this.velocity = -1
    this.offset = 1200
    if (this.cleared) this.score += 1000
  }
}
