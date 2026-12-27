import { levelsOf, type Creation } from './doc.ts'
import { RATE, rest, World, type Input } from './engine.ts'

// A round is its seed plus what the player did on every tick. The server plays that again to get the score, so a browser never gets to claim one.
export const LONGEST = 12 * 60 * RATE
export const HEAVIEST = 400_000
const FINE = 32, TURN = 4096, PULL = 64, TAPS = 3

const near = (n: number, step: number, max: number) => Number.isFinite(n) ? Math.round(Math.max(-max, Math.min(max, n)) * step) / step + 0 : 0
// The live game plays the rounded input too. Otherwise the recording would be of a slightly different round.
export const snap = (i: Input): Input => ({
  x: near(i.x, FINE, 1), y: near(i.y, FINE, 1), jump: !!i.jump, power: !!i.power, turn: near(i.turn, TURN, 3),
  point: i.point && [near(i.point[0], FINE, 200), near(i.point[1], FINE, 200)], taps: i.taps.slice(0, TAPS).map(([x, y]) => [near(x, FINE, 200), near(y, FINE, 200)]),
  launch: i.launch && [near(i.launch[0], PULL, 8), near(i.launch[1], PULL, 8)],
})

export class Recorder {
  ticks = 0
  private readonly bytes: number[] = []
  private frame: number[] = []
  private repeat = 0

  add(input: Input) {
    if (this.ticks >= LONGEST) return
    const next: number[] = [], put = (n: number) => { for (; n > 127; n >>>= 7) next.push(n & 127 | 128); next.push(n) }, signed = (n: number, step: number) => { const v = Math.round(n * step); put(v < 0 ? -v * 2 - 1 : v * 2) }
    const { x, y, jump, power, turn, point, taps, launch } = input
    next.push(Number(jump) | Number(power) << 1 | Number(!!(x || y)) << 2 | Number(!!turn) << 3 | Number(!!point) << 4 | Number(!!launch) << 5 | taps.length << 6)
    if (x || y) { signed(x, FINE); signed(y, FINE) }
    if (turn) signed(turn, TURN)
    for (const [px, py] of point ? [point, ...taps] : taps) { signed(px, FINE); signed(py, FINE) }
    if (launch) { signed(launch[0], PULL); signed(launch[1], PULL) }
    this.ticks++
    if (this.repeat && next.length === this.frame.length && next.every((n, i) => n === this.frame[i])) { this.repeat++; return }
    this.flush()
    this.frame = next
    this.repeat = 1
  }
  private flush() {
    let n = this.repeat
    if (!n) return
    for (; n > 127; n >>>= 7) this.bytes.push(n & 127 | 128)
    this.bytes.push(n, ...this.frame)
    this.repeat = 0
  }
  finish(): string {
    this.flush()
    let text = ''
    for (let i = 0; i < this.bytes.length; i += 4096) text += String.fromCharCode(...this.bytes.slice(i, i + 4096))
    return btoa(text)
  }
}

export class BadReplay extends Error {}
function* read(moves: string): Generator<Input> {
  if (moves.length > HEAVIEST || !/^[A-Za-z0-9+/]*={0,2}$/.test(moves)) throw new BadReplay('That round could not be read.')
  const text = atob(moves)
  let at = 0, ticks = 0
  const byte = () => at < text.length ? text.charCodeAt(at++) : (() => { throw new BadReplay('That round is cut short.') })()
  const take = () => { let n = 0, shift = 0; for (;;) { const b = byte(); n |= (b & 127) << shift; if (b < 128) return n; if ((shift += 7) > 21) throw new BadReplay('That round could not be read.') } }
  const signed = (step: number) => { const v = take(); return (v & 1 ? -(v + 1) / 2 : v / 2) / step + 0 }
  while (at < text.length) {
    const repeat = take(), flags = byte(), input = rest()
    input.jump = !!(flags & 1)
    input.power = !!(flags & 2)
    if (flags & 4) { input.x = signed(FINE); input.y = signed(FINE) }
    if (flags & 8) input.turn = signed(TURN)
    if (flags & 16) input.point = [signed(FINE), signed(FINE)]
    for (let i = flags >> 6; i > 0; i--) input.taps.push([signed(FINE), signed(FINE)])
    if (flags & 32) input.launch = [signed(PULL), signed(PULL)]
    if ((ticks += repeat) > LONGEST || !repeat) throw new BadReplay('That round is too long to check.')
    // Hand-made recordings get the same limits as real controls.
    const fair = snap(input)
    for (let i = 0; i < repeat; i++) yield fair
  }
}

// A whole game from first level to last. Score, lives and token gifts travel along, with one lost life given back per level.
export class Journey {
  world: World
  level = 0
  seconds = 0
  readonly levels: Creation[]
  private readonly seed: number
  constructor(doc: Creation, seed: number) {
    this.levels = levelsOf(doc)
    this.seed = seed
    this.world = new World(this.levels[0], seed)
  }
  get between() { return this.world.over === 'win' && this.level < this.levels.length - 1 }
  get over() { return this.between ? null : this.world.over }
  advance() {
    const { score, dist, lives, gifts, seconds } = this.world
    this.seconds += seconds
    this.level++
    this.world = new World(this.levels[this.level], (this.seed + this.level * 7919) >>> 0, { score: score + dist, lives: Math.max(lives, Math.min(this.levels[0].hero.lives, lives + 1)), gifts })
  }
  step(input: Input) {
    if (this.between) this.advance()
    this.world.step(input)
  }
  get result() { return { score: Math.max(0, Math.floor(this.world.total)), won: this.over === 'win', gifts: this.world.gifts } }
}

export interface Replayed { score: number; won: boolean; gifts: number; ticks: number }
export function replay(doc: Creation, seed: number, moves: string): Replayed {
  const game = new Journey(doc, seed)
  let ticks = 0
  for (const input of read(moves)) {
    ticks++
    if (game.over) break
    game.step(input)
    game.world.moments.length = 0
  }
  return { ...game.result, ticks }
}
