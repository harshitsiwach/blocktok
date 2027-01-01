import type { Draft, Remix } from '../../shared/api.ts'
import { newGame, type Simulation } from '../../shared/arcade.ts'
import { games, type GameId } from '../../shared/catalog.ts'
import { HZ, type EventKind, type Input } from '../../shared/flight.ts'
import type { Cue } from '../../shared/games/round.ts'
import type { AudioEngine } from './audio.ts'
import type { View } from './scene/world.ts'

type Phase = 'countdown' | 'playing' | 'paused' | 'ending' | 'results'
type Result = 'verifying' | 'verified' | 'practice' | 'failed'
export type Mode = { type: 'solo' } | { type: 'preview'; draft: Draft } | { type: 'remix'; remix: Remix }
  | { type: 'duel'; code: string; target: number | null }
  | { type: 'cup'; week: number }
export type Launch = (game: GameId, mode?: Mode) => void
const beat = .66

export class Session {
  readonly sim: Simulation
  readonly tape: Input[] = []
  readonly id: string | null
  readonly best: number
  readonly mode: Mode
  phase: Phase = 'countdown'
  result: Result = 'verifying'
  failure = ''
  counter = 3
  flash = ''
  damage = 0
  refresh = () => {}
  draw?: (dt: number) => void
  // Set while a scene is still being built, so nobody loses time to a loading screen.
  waiting = false
  cursor = -1
  aim = 0
  aiming = false
  private audio: AudioEngine
  private world: View | null
  private ended: (session: Session) => void
  private accumulator = 0
  private remaining = beat*3
  private sinceRefresh = 0
  private flashTime = 0
  private queue: number[] = []
  private held: 1 | -1 | 0 = 0
  private repeat = 0

  constructor(game: GameId, seed: number, id: string | null, best: number, audio: AudioEngine,
    world: View | null, end: (session: Session) => void, mode: Mode) {
    this.mode = mode
    const layout = mode.type === 'preview' ? mode.draft.layout : mode.type === 'remix' ? mode.remix.layout : undefined
    this.sim = newGame(game, seed, (kind, n) => this.effect(kind, n), layout)
    this.id = id
    this.best = best
    this.audio = audio
    this.world = world
    this.ended = end
    if (game === 'nova') {
      world?.course?.reset()
      audio.beep(false)
    } else {
      this.phase = 'playing'
    }
  }

  get seconds() { return games[this.sim.kind].seconds - Math.floor(this.sim.tick / HZ) }

  private announce(msg: string, seconds = 1) {
    this.flash = msg
    this.flashTime = seconds
  }

  private effect(kind: EventKind | Cue, n: number) {
    if (kind === 'miss' || kind === 'shoot' || kind === 'land' || kind === 'perfect' || kind === 'good' ||
        kind === 'pop' || kind === 'wave' || kind === 'swish' || kind === 'basket') {
      this.audio.arcade(kind, this.sim.streak)
      const label = { miss: 'Miss', shoot: '', land: '', perfect: 'Perfect!', good: 'Good', pop: '',
        wave: 'Color wave!', swish: 'Swish!', basket: 'Bucket!' }[kind]
      if (kind === 'miss') this.damage = .27
      if (kind !== 'shoot') this.announce(n ? `${label} +${n}`.trim() : label, .54)
      return
    }
    this.world?.course?.effect(kind)
    this.audio.event(kind)
    switch (kind) {
      case 'hit': this.damage = .47; this.announce(n ? 'Hull hit' : ''); break
      case 'boost': this.announce('Overdrive!'); break
      case 'smash': this.announce(`Smash +${n}`, .55); break
      case 'combo': this.announce(`${n}x combo`, .8); break
      case 'sector': this.announce(`Sector 0${n}`, 1.25); break
      case 'ready': this.announce('Boost ready', 1.1); break
      case 'repair': this.announce('Hull restored'); break
    }
  }

  action(action: number, hold = false) {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return
    if (!this.sim.accepts(action) || !Number.isInteger(action)) return
    if (this.sim.kind === 'nova' && action === 2 && this.sim.charge !== 100) return
    if (hold && (action === -1 || action === 1)) {
      this.held = action
      this.repeat = .29
    }
    if (this.queue.length < 4) this.queue.push(action)
  }

  release(direction?: number) {
    if (!direction || this.held === direction) this.held = 0
  }

  pause() {
    if (this.phase === 'playing' || this.phase === 'countdown') {
      this.phase = 'paused'
      this.aiming = false
      this.release()
      this.queue.length = 0
      this.refresh()
    }
  }

  resume() {
    if (this.phase !== 'paused') return
    this.audio.unlock()
    this.phase = this.sim.kind === 'nova' || this.sim.kind === 'beat' ? 'countdown' : 'playing'
    this.remaining = beat*2
    this.counter = 2
    this.audio.beep(false)
    this.refresh()
  }

  private step() {
    if (this.held && (this.repeat -= 1/HZ) <= 0) {
      this.queue.push(this.held)
      this.repeat = .173
    }
    const action = this.queue.shift() ?? 0
    if (action) this.tape.push([this.sim.tick, action])
    this.sim.step(action)
    if (this.sim.over) {
      this.phase = 'ending'
      this.remaining = .62
      this.ended(this)
    }
  }

  frame(dt: number) {
    if (this.waiting) return
    if (this.phase === 'results' || this.phase === 'paused') return
    this.damage = Math.max(0, this.damage - dt)
    if ((this.flashTime -= dt) <= 0) this.flash = ''
    if (this.phase === 'playing') {
      this.accumulator += dt
      while (this.accumulator >= 1/HZ && !this.sim.over) {
        this.accumulator -= 1/HZ
        this.step()
      }
      if (this.sim.kind === 'beat') this.audio.rhythm(this.sim.tick)
      else this.audio.soundtrack(this.sim.kind === 'nova' && !!this.sim.boost)
    } else if (this.phase === 'countdown') {
      this.remaining -= dt
      const counter = Math.ceil(this.remaining / beat)
      if (counter !== this.counter) {
        this.counter = counter
        this.audio.beep(counter === 0)
        if (counter <= 0) {
          this.phase = 'playing'
          this.announce('Go!', .55)
        }
      }
    } else if (this.phase === 'ending' && (this.remaining -= dt) <= 0) {
      this.phase = 'results'
      this.audio.finish(this.sim.cleared)
      this.refresh()
    }
    if (this.sim.kind === 'nova') this.world?.race(this.sim, dt)
    else this.draw?.(dt)
    this.sinceRefresh += dt
    if (this.sinceRefresh >= .044) {
      this.refresh()
      this.sinceRefresh = 0
    }
  }
}
