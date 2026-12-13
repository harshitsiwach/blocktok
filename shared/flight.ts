import { games } from './catalog.ts'
import type { Layout } from './layout.ts'
import { HZ, replayTape } from './tape.ts'

export { HZ, TICKET_SCORE, type Input } from './tape.ts'
export const DURATION = games.nova.seconds
export const FINISH = DURATION * HZ
export const BOOST_TICKS = 210
export const LANES = [-2, -1, 0, 1, 2]

export type Action = -1 | 1 | 2
export type EventKind = 'shard' | 'repair' | 'hit' | 'smash' | 'boost' | 'ready' | 'combo' | 'sector'
export type Item = { kind: 'rock' | 'shard' | 'repair'; lane: number; at: number }
export type FlightEvent = (kind: EventKind, value: number) => void

export function randomSource(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
}

function course(seed: number, layout?: Layout) {
  const rand = randomSource(seed)
  const items: Item[] = []
  let trail = 0
  // The standard course never moves the safe trail more than one lane at a time.
  for (let i = 0, at = 5800; at < FINISH * 170; i++, at += 5400) {
    const previous = trail
    const direction = rand() < 0.5 ? -1 : 1
    if (layout) trail = layout.pattern[i % layout.pattern.length] - 2
    else if (i < 7) trail = [0, 0, 1, 0, -1, -1, -2][i]
    else if (rand() > 0.2) trail += Math.abs(trail + direction) > 2 ? -direction : direction

    const open = LANES.filter(lane => lane !== trail)
    const rocks = i === 0 ? 0 : layout?.setting ?? (i < 8 ? 2 : Math.min(4, 2 + Math.floor(rand() + i / 60)))
    for (let n = 0; n < rocks; n++) {
      const closeMiddle = !layout && (i === 2 || i === 4 || i === 6)
      const blocked = closeMiddle ? 0 : previous
      const index = !n && (closeMiddle || (previous !== trail && rand() > 0.2))
        ? open.indexOf(blocked)
        : Math.floor(rand() * open.length)
      items.push({ kind: 'rock', lane: open.splice(index, 1)[0], at })
    }
    for (let j = 0; j < 3; j++) {
      const repair = i % 12 === 10 && j === 1
      items.push({ kind: repair ? 'repair' : 'shard', lane: trail, at: at + j * 1070 })
    }
  }
  return items
}

// The client renders this simulation; the server runs it again from the input tape.
// Use integers for collisions, distances (cm) and time (ticks) on both runtimes.
export class Flight {
  readonly kind = 'nova'
  readonly items: Item[]
  cursor = 0
  tick = 0
  distance = 0
  x = 0
  lane = 0
  hull = 3
  shield = 0
  charge = 0
  boost = 0
  boosts = 0
  shards = 0
  streak = 0
  topCombo = 1
  private streakTime = 0
  private bonus = 0
  private readonly emit: FlightEvent

  constructor(seed: number, emit: FlightEvent = () => {}, layout?: Layout) {
    this.items = course(seed, layout)
    this.emit = emit
  }

  get combo() { return Math.min(5, 1 + Math.floor(this.streak / 6)) }
  get sector() { return Math.min(3, 1 + Math.floor(this.tick / (30*HZ))) }
  get score() { return Math.floor(this.distance / 225) + this.bonus }
  get speed() { return 76 + Math.floor(this.tick / 120) + (this.boost ? 46 : 0) }
  get cleared() { return this.tick >= FINISH && this.hull > 0 }
  get over() { return !this.hull || this.cleared }

  accepts(action: number) { return action === -1 || action === 1 || action === 2 }

  step(action = 0) {
    if (this.over) return
    if (action === 2 && this.charge >= 100 && !this.boost) {
      this.boost = BOOST_TICKS
      this.boosts++
      this.charge = 0
      this.emit('boost', this.boosts)
    } else if (action === -1 || action === 1) {
      this.lane = Math.max(-2, Math.min(2, this.lane + action))
    }
    if (this.boost && --this.boost === 0) this.shield = 38
    if (this.shield) this.shield--
    if (this.streakTime && --this.streakTime === 0) this.streak = 0
    this.x += Math.max(-11, Math.min(11, this.lane * 100 - this.x))
    this.distance += this.speed
    this.tick++
    while (this.items[this.cursor]?.at <= this.distance && this.hull) {
      const item = this.items[this.cursor++]
      const gap = Math.abs(this.x - item.lane * 100)
      if (item.kind === 'rock') {
        if (gap < 52 && this.boost) {
          this.bonus += 120
          this.emit('smash', 120)
        } else if (gap < 52 && !this.shield) {
          this.hull--
          this.shield = 90
          this.streak = 0
          this.emit('hit', this.hull)
        }
      } else if (gap <= (this.boost ? 155 : 54)) {
        if (item.kind === 'repair') {
          this.bonus += 150
          this.hull = Math.min(3, this.hull + 1)
          this.emit('repair', this.hull)
        } else {
          const lastCombo = this.combo
          this.shards++
          this.streak++
          this.streakTime = 145
          const points = 20 * this.combo * (this.boost ? 2 : 1)
          this.bonus += points
          this.emit('shard', points)
          if (this.combo !== lastCombo) {
            this.topCombo = Math.max(this.topCombo, this.combo)
            this.emit('combo', this.combo)
          }
          if (!this.boost && this.charge < 100) {
            this.charge += 10
            if (this.charge === 100) this.emit('ready', 1)
          }
        }
      }
    }
    if (this.cleared) this.bonus += 2000
    else if (this.tick % (30 * HZ) === 0) this.emit('sector', this.sector)
  }
}

export function replay(seed: number, tape: unknown) {
  return replayTape(new Flight(seed), tape)
}
