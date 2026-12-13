import type { EventKind } from '../../shared/flight.ts'
import { BEAT } from '../../shared/games/beat.ts'
import type { Cue } from '../../shared/games/round.ts'

// All effects and the race loop are synthesized locally after a user gesture.
export class AudioEngine {
  private ctx?: AudioContext
  private output?: GainNode
  private nextBeat = 0
  private beat = 0
  private pulse = -1
  private chime = 0
  private enabled = true
  private music = true

  unlock() {
    if (!window.AudioContext || !this.enabled) return
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.output = this.ctx.createGain()
      this.output.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  settings(enabled: boolean, music: boolean) {
    this.enabled = enabled
    this.music = music
    if (this.output && this.ctx) this.output.gain.setTargetAtTime(enabled ? .78 : 0, this.ctx.currentTime, .02)
  }

  dispose() {
    void this.ctx?.close()
  }

  private tone(hz: number, seconds: number, level: number, wave: OscillatorType = 'sine', end = hz, delay = 0) {
    if (!this.ctx || !this.enabled || !this.output) return
    const o = this.ctx.createOscillator(), g = this.ctx.createGain()
    const start = this.ctx.currentTime + delay
    o.type = wave
    o.frequency.setValueAtTime(hz, start)
    o.frequency.exponentialRampToValueAtTime(end, start + seconds * .85)
    g.gain.setValueAtTime(.0001, start)
    g.gain.linearRampToValueAtTime(level, start+.008)
    g.gain.exponentialRampToValueAtTime(.0001, start+seconds)
    o.connect(g).connect(this.output)
    o.start(start)
    o.stop(start+seconds+.01)
  }

  click() { this.tone(450, .115, .045, 'sine', 830) }
  beep(go: boolean) { this.tone(go ? 880 : 440, go ? .59 : .24, .1, 'triangle') }
  finish(cleared: boolean) {
    const notes = cleared ? [392, 494, 587, 784, 988] : [330, 262, 220, 165]
    notes.forEach((n,i) => this.tone(n, .67, .087, 'triangle', n, i*.096))
  }

  event(kind: EventKind) {
    if (kind === 'shard') {
      const n = [659, 784, 988, 1174, 988, 784][this.chime++ % 6]
      this.tone(n,.3,.08)
      this.tone(n*2,.21,.02,'sine',n*2,.03)
    } else if (kind === 'hit' || kind === 'smash') {
      this.tone(190,.43,.17,'triangle',25)
      this.tone(91,.28,.045,'sawtooth',24)
    } else if (kind === 'boost') {
      this.tone(95,1,.09,'sawtooth',755)
      this.tone(170,1.4,.19,'triangle',1500)
    } else {
      this.tone(740,.28,.055)
      this.tone(1109,.38,.055,'sine',1109,.08)
    }
  }

  arcade(event: Cue, streak: number) {
    if (event === 'miss') return this.tone(155, .23, .09, 'triangle', 48)
    if (event === 'shoot') return this.tone(110, .24, .046, 'triangle', 388)
    const hz = [330,392,494,587,659,784,988,1175][streak%8]
    this.tone(hz, .22, .075, 'sine', event === 'pop' ? hz*1.7 : hz)
    if (['perfect','wave','swish'].includes(event)) this.tone(hz*1.5, .36, .05, 'triangle', hz*1.5, .045)
  }

  // Keep the kick, bass line and the chart on the same simulation clock,
  // including after an interruption or a slow frame on a phone.
  rhythm(tick: number) {
    if (!this.music || !this.enabled) return
    const pulse = Math.floor(tick*2 / BEAT)
    if (pulse === this.pulse) return
    this.pulse = pulse
    const bass = [55,55,65.406,73.416,43.654,43.654,48.999,61.735][Math.floor(pulse/8)%8]
    if (pulse%2 === 0) {
      this.tone(160,.33,.25,'sine',32)
      this.tone(bass,.43,.13,'triangle')
    } else this.tone(8500,.065,.017,'square',4300)
    if (pulse%4 === 2) this.tone(322,.155,.045,'triangle',140)
    this.tone(bass * [8, 6, 9, 12, 6, 8, 12, 16][pulse%8], .25, .043, 'triangle')
  }

  soundtrack(boosted: boolean) {
    if (!this.ctx || !this.enabled || !this.music) return
    const now = this.ctx.currentTime
    if (now > this.nextBeat) this.nextBeat = now
    while (this.nextBeat < now+.12) {
      const delay = this.nextBeat-now
      const bass = [55, 65.406, 43.654, 48.999][Math.floor(this.beat / 16) % 4]
      if (this.beat % 4 === 0) this.tone(135,.26,.15,'sine',33,delay)
      if (this.beat % 2 === 0) this.tone(bass,.28,.079,'triangle',bass,delay+.008)
      const melody = bass * [8,12,16,12,6,8,12,9.5][this.beat%8]
      this.tone(melody, .21, boosted ? .032 : .018, 'triangle', melody, delay)
      this.nextBeat += 60/(boosted ? 156 : 132)/4
      this.beat++
    }
  }
}
