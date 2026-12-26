import type { Mood } from '../../../shared/maker/doc.ts'
import type { Happening } from '../../../shared/maker/engine.ts'

interface Tune { bpm: number; roots: number[]; scale: number[]; bass: string; lead: string; drums: string; hats: string; tone: OscillatorType; low: OscillatorType; soft?: boolean }
// Steps are sixteenths. Digits pick a note from the scale and dots rest.
const tunes: Record<Exclude<Mood, 'none'>, Tune> = {
  happy: { bpm: 122, roots: [48, 53, 45, 55], scale: [0, 2, 4, 7, 9, 12, 14, 16], bass: '0...0.3.0...4.3.', lead: '3.5.4.3.2...4...', drums: 'k...s...k.k.s...', hats: '..x...x...x...x.', tone: 'triangle', low: 'triangle' },
  hype: { bpm: 142, roots: [45, 45, 41, 43], scale: [0, 3, 5, 7, 10, 12, 15, 17], bass: '0.0.0.0.0.0.2.3.', lead: '5..5..4.3..3..2.', drums: 'k...k...k...k.s.', hats: 'x.xxx.xxx.xxx.xx', tone: 'square', low: 'sawtooth' },
  chill: { bpm: 82, roots: [48, 45, 50, 43], scale: [0, 4, 7, 11, 14, 16, 19, 23], bass: '0.......2.......', lead: '..4...3.....5...', drums: 'k.......s..k....', hats: '..x...x...x..x..', tone: 'sine', low: 'sine', soft: true },
  spooky: { bpm: 94, roots: [40, 41, 40, 39], scale: [0, 3, 6, 7, 11, 12, 15, 18], bass: '0.....1.0.......', lead: '5...6...4.......', drums: 'k...........k...', hats: '....x.......x...', tone: 'triangle', low: 'triangle', soft: true },
  retro: { bpm: 150, roots: [48, 44, 46, 43], scale: [0, 3, 7, 12, 15, 19, 24, 27], bass: '0.0.3.0.0.0.3.1.', lead: '4.3.4.5.4.3.1.2.', drums: 'k..ks..kk..ks...', hats: 'x...x...x...x...', tone: 'square', low: 'square' },
  epic: { bpm: 112, roots: [38, 34, 41, 36], scale: [0, 3, 7, 10, 12, 15, 19, 22], bass: '0..0..0.0..0..2.', lead: '4.......5...3...', drums: 'k..k..k.s..k..s.', hats: '................', tone: 'sawtooth', low: 'sawtooth' },
  funky: { bpm: 106, roots: [43, 43, 48, 46], scale: [0, 3, 5, 6, 7, 10, 12, 15], bass: '0..0.4..5.6..4.0', lead: '....6..5....4.3.', drums: 'k..k..s...kk.s..', hats: 'x.xxx.x.x.xxx.xx', tone: 'triangle', low: 'square' },
}
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)

export class Sound {
  private ctx?: AudioContext
  private out?: GainNode
  private music?: GainNode
  private noise?: AudioBuffer
  private timer = 0
  private at = 0
  private step = 0
  private chain = 0
  private readonly mood: Mood
  muted: boolean

  constructor(mood: Mood, muted = false) {
    this.mood = mood
    this.muted = muted
  }

  unlock() {
    if (!window.AudioContext) return
    if (!this.ctx) {
      const ctx = this.ctx = new AudioContext(), squash = ctx.createDynamicsCompressor()
      this.out = ctx.createGain()
      this.music = ctx.createGain()
      this.out.gain.value = this.muted ? 0 : .8
      this.music.gain.value = .34
      this.music.connect(this.out)
      this.out.connect(squash).connect(ctx.destination)
      this.noise = ctx.createBuffer(1, ctx.sampleRate * .5, ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }
  mute(on: boolean) {
    this.muted = on
    if (this.ctx) this.out!.gain.setTargetAtTime(on ? 0 : .8, this.ctx.currentTime, .02)
  }
  dispose() {
    this.stop()
    void this.ctx?.close()
    this.ctx = undefined
  }

  play() {
    if (this.mood === 'none' || this.timer) return
    this.unlock()
    this.at = 0
    this.timer = window.setInterval(() => this.schedule(), 50)
  }
  stop() {
    clearInterval(this.timer)
    this.timer = 0
  }

  private schedule() {
    const { ctx } = this
    if (!ctx || this.mood === 'none' || ctx.state !== 'running') return
    const tune = tunes[this.mood], length = 15 / tune.bpm
    if (this.at < ctx.currentTime) this.at = ctx.currentTime + .03
    while (this.at < ctx.currentTime + .16) {
      const i = this.step % 16, root = tune.roots[Math.floor(this.step / 16) % 4], calm = tune.soft ? .75 : 1, delay = this.at - ctx.currentTime
      if (tune.bass[i] !== '.') this.tone(hz(root - 12 + tune.scale[Number(tune.bass[i])]), length * 1.8, (tune.low === 'triangle' || tune.low === 'sine' ? .5 : .2) * calm, tune.low, undefined, delay, this.music)
      const phrase = Math.floor(this.step / 64) % 3
      if (phrase && tune.lead[i] !== '.') this.tone(hz(root + 12 + tune.scale[Number(tune.lead[(i + (phrase > 1 ? 4 : 0)) % 16]) || 0]), length * (tune.soft ? 4 : 1.6), (tune.tone === 'square' || tune.tone === 'sawtooth' ? .1 : .24) * calm, tune.tone, undefined, delay, this.music)
      if (i % 8 === 0 && tune.soft) for (const n of [0, 1, 2]) this.tone(hz(root + 12 + tune.scale[n]), length * 8, .07, 'sine', undefined, delay, this.music)
      if (tune.drums[i] === 'k') this.tone(130, .2, .62 * calm, 'sine', 38, delay, this.music)
      if (tune.drums[i] === 's') this.hiss(.13, .3 * calm, 1700, delay, this.music)
      if (tune.hats[i] === 'x') this.hiss(.035, .13 * calm, 7000, delay, this.music)
      this.step++
      this.at += length
    }
  }

  tone(from: number, seconds: number, level: number, wave: OscillatorType = 'sine', to = from, delay = 0, bus = this.out) {
    if (!this.ctx || !bus || this.muted) return
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), start = this.ctx.currentTime + Math.max(0, delay)
    o.type = wave
    o.frequency.setValueAtTime(from, start)
    if (to !== from) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + seconds * .9)
    g.gain.setValueAtTime(.0001, start)
    g.gain.linearRampToValueAtTime(level, start + .006)
    g.gain.exponentialRampToValueAtTime(.0001, start + seconds)
    o.connect(g).connect(bus)
    o.start(start)
    o.stop(start + seconds + .02)
  }
  hiss(seconds: number, level: number, cut = 1200, delay = 0, bus = this.out, type: BiquadFilterType = 'highpass') {
    if (!this.ctx || !bus || !this.noise || this.muted) return
    const n = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(), start = this.ctx.currentTime + Math.max(0, delay)
    n.buffer = this.noise
    f.type = type
    f.frequency.value = cut
    g.gain.setValueAtTime(level, start)
    g.gain.exponentialRampToValueAtTime(.0001, start + seconds)
    n.connect(f).connect(g).connect(bus)
    n.start(start, Math.random() * .3, seconds + .02)
  }

  effect(kind: Happening, n = 0) {
    switch (kind) {
      case 'jump': return this.tone(300, .16, .16, 'triangle', 640)
      case 'step': return this.tone(420, .07, .12, 'triangle', 300)
      case 'land': return this.hiss(.07, .16, 500, 0, this.out, 'lowpass')
      case 'collect': {
        const note = [72, 74, 76, 79, 81, 84][this.chain++ % 6]
        this.tone(hz(note), .18, .16, 'triangle')
        return this.tone(hz(note + 12), .22, .07, 'sine', undefined, .05)
      }
      case 'key': case 'heal': case 'open': case 'gate': case 'shield': [0, 4, 7].forEach((step, i) => this.tone(hz(72 + step), .2, .13, 'triangle', undefined, i * .06)); return
      case 'lap': case 'win': [0, 4, 7, 12, 16].forEach((step, i) => this.tone(hz(67 + step), .42, .16, 'triangle', undefined, i * .09)); return
      case 'lose': [0, -3, -7, -12].forEach((step, i) => this.tone(hz(60 + step), .4, .16, 'triangle', undefined, i * .13)); return
      case 'hurt': this.tone(240, .3, .24, 'sawtooth', 60); return this.hiss(.16, .22, 700)
      case 'hit': return this.tone(520, .06, .12, 'square', 260)
      case 'zap': this.tone(620, .18, .16, 'square', 110); return this.hiss(.12, .18, 1500)
      case 'stomp': case 'pop': return this.tone(180, .13, .2, 'sine', 520)
      case 'break': return this.hiss(.14, .28, 900)
      case 'boom': this.tone(120, .55, .5, 'sine', 28); return this.hiss(.45, .42, 700, 0, this.out, 'lowpass')
      case 'shoot': return this.tone(880, .09, .09, 'square', 240)
      case 'foe': return this.tone(340, .11, .06, 'sawtooth', 180)
      case 'slash': case 'dash': return this.hiss(.16, .26, 2600)
      case 'bounce': return this.tone(260 + n * 90, .1, .14, 'sine', 430)
      case 'launch': return this.tone(170, .24, .2, 'triangle', 520)
      case 'fast': return this.tone(260, .4, .13, 'sawtooth', 980)
      case 'portal': case 'turn': case 'flip': return this.tone(880, .3, .13, 'sine', 220)
      case 'miss': return this.tone(170, .13, .12, 'triangle', 90)
      case 'say': return this.tone(560, .06, .08, 'sine', 700)
    }
  }
}
