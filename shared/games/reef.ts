import type { Layout } from '../layout.ts'
import { Round, type Feedback } from './round.ts'

export const COLS = 6
export const ROWS = 7
const CELLS = COLS * ROWS

export class ReefPop extends Round {
  readonly kind = 'reef'
  readonly board: number[]
  readonly drops = new Array<number>(CELLS).fill(0)
  removed: number[] = []
  lastPop = -60
  lastMiss = -60
  wrong = -1
  moves: number

  constructor(seed: number, cue?: Feedback, layout?: Layout) {
    super(seed, cue)
    this.moves = layout?.setting ?? 24
    this.board = layout ? [...layout.pattern] : Array.from({ length: CELLS }, () => this.color())
    this.ensurePair()
  }

  private color() { return Math.floor(this.rand()*5) }
  get over() { return this.moves === 0 || this.timedOut }
  get cleared() { return this.over && this.score >= 5000 }
  accepts(action: number) { return action >= 1 && action <= CELLS }

  group(index: number) {
    const found = new Set([index])
    for (const cell of found) {
      const col = cell % COLS
      const next = [cell - COLS, cell + COLS]
      if (col > 0) next.push(cell-1)
      if (col < COLS-1) next.push(cell+1)
      for (const n of next) if (this.board[n] === this.board[index]) found.add(n)
    }
    return [...found]
  }

  private ensurePair() {
    if (!this.board.some((_, i) => this.group(i).length >= 2)) this.board[1] = this.board[0]
  }

  step(action = 0) {
    if (this.over) return
    this.tick++
    if (this.tick - this.lastPop > 155) this.streak = 0
    if (!action || this.tick - this.lastPop < 10) return
    this.moves--
    const group = this.group(action-1)
    if (group.length < 2) {
      this.lastMiss = this.tick
      this.wrong = action-1
      this.miss()
      return
    }
    const wave = group.length >= 6
    this.removed = wave ? this.board.flatMap((color, i) => color === this.board[action-1] ? [i] : []) : group
    this.lastPop = this.tick
    this.award(wave ? 'wave' : 'pop', group.length ** 2 * 8 + this.removed.length * 10, Math.ceil(this.removed.length/2))
    // Compact from the seabed upward; the view interpolates from the old rows.
    for (let col = 0; col < COLS; col++) {
      let empty = 0
      for (let i = CELLS - COLS + col; i >= 0; i -= COLS) {
        if (this.removed.includes(i)) empty++
        else {
          this.board[i+empty*COLS] = this.board[i]
          this.drops[i+empty*COLS] = empty
        }
      }
      for (let j = 0; j < empty; j++) {
        this.board[col+j*COLS] = this.color()
        this.drops[col+j*COLS] = empty
      }
    }
    this.ensurePair()
  }
}
