import type { Sound } from '../maker/sound.ts'

export type Icon = 'heart' | 'bolt' | 'coin' | 'flag' | 'time' | 'shield' | 'skull' | 'speed'
export interface HudState {
  score: number
  chips: { icon: Icon; text: string; low?: boolean }[]
  combo: number
  bars: { label: string; value: number; tone: string }[]
  banner: { id: number; text: string; note?: string } | null
  hurt: number
  hit: number
  // The number of the last hit on a weak spot.
  crit: number
  // Where the last hit came from, as an angle from straight ahead.
  from: { id: number; angle: number } | null
  feed: { id: number; text: string; tone: string }[]
  cross: boolean
  weapon: string
  goals: { text: string; have: number; need: number }[]
  ticket: { text: string; have: number; need: number; time: number; tone: string } | null
}
export interface Thumb { x: number; y: number; dx: number; dy: number }
export interface Engine {
  readonly hud: HudState
  over: { won: boolean; reason: string } | null
  thumb: Thumb | null
  // Prepares the graphics card, so a round never starts with a stutter.
  ready?: () => Promise<unknown>
  frame: (dt: number, phase: 'demo' | 'live' | 'still') => void
  begin: () => void
  press: (id: string, down: boolean) => void
  release: () => void
  resize: () => void
  dispose: () => void
}
export interface Stagehand { root: HTMLElement; canvas: HTMLCanvasElement; sound: Sound; touch: boolean; calm: boolean }
export type Build = (hand: Stagehand) => Engine

export const newHud = (): HudState => ({ score: 0, chips: [], combo: 0, bars: [], banner: null, hurt: 0, hit: 0, crit: 0, from: null, feed: [], cross: false, weapon: '', goals: [], ticket: null })
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed)
export const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]

// Keys plus two thumbs: the left half of a touch screen is a stick, the right half reports drags.
export class Pad {
  readonly keys = new Set<string>()
  thumb: Thumb | null = null
  look = { x: 0, y: 0 }
  mouse = false
  live = false
  onKey: (code: string) => void = () => {}
  onSwipe: (dx: number, dy: number) => void = () => {}
  onWheel: (way: number) => void = () => {}
  private readonly root: HTMLElement
  private readonly off: (() => void)[] = []
  private readonly fingers = new Map<number, { side: 'stick' | 'look'; x: number; y: number; sx: number; sy: number; t: number }>()

  constructor(root: HTMLElement, { split = .5, lock = false }: { split?: number; lock?: boolean } = {}) {
    this.root = root
    const on = (target: EventTarget, kind: string, run: (e: never) => void, options?: AddEventListenerOptions) => { target.addEventListener(kind, run as EventListener, options); this.off.push(() => target.removeEventListener(kind, run as EventListener, options)) }
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (!this.live || e.ctrlKey || e.metaKey || e.altKey || (e.target as Element).closest?.('input,textarea')) return
      if (/^(Arrow|Space|Key[WASDQEF]|Shift|Digit[1-4])/.test(e.code)) e.preventDefault()
      if (!e.repeat) this.onKey(e.code)
      this.keys.add(e.code)
    })
    on(window, 'keyup', (e: KeyboardEvent) => { this.keys.delete(e.code) })
    on(root, 'contextmenu', (e: Event) => e.preventDefault())
    on(root, 'wheel', (e: WheelEvent) => { if (this.live) { e.preventDefault(); this.onWheel(Math.sign(e.deltaY)) } }, { passive: false })
    on(root, 'pointerdown', (e: PointerEvent) => {
      if (!this.live || (e.target as Element).closest('button')) return
      if (e.pointerType === 'mouse') {
        if (e.button === 0) this.mouse = true
        if (lock && document.pointerLockElement !== root) this.lock()
        return
      }
      try { root.setPointerCapture(e.pointerId) } catch { /* Synthetic pointer. */ }
      const box = root.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top
      const side = x < box.width * split && ![...this.fingers.values()].some(f => f.side === 'stick') ? 'stick' : 'look'
      this.fingers.set(e.pointerId, { side, x, y, sx: x, sy: y, t: performance.now() })
      if (side === 'stick') this.thumb = { x, y, dx: 0, dy: 0 }
    })
    on(root, 'pointermove', (e: PointerEvent) => {
      if (document.pointerLockElement === root && this.live) { this.look.x += e.movementX; this.look.y += e.movementY; return }
      const f = this.fingers.get(e.pointerId)
      if (!f) return
      const box = root.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top
      if (f.side === 'look') { this.look.x += (x - f.x) * 2.6; this.look.y += (y - f.y) * 2.6 }
      else if (this.thumb) {
        const size = Math.hypot(x - this.thumb.x, y - this.thumb.y) || 1, max = 52, over = Math.max(0, size - max * 1.4)
        const bx = this.thumb.x + (x - this.thumb.x) / size * over, by = this.thumb.y + (y - this.thumb.y) / size * over
        this.thumb = { x: bx, y: by, dx: clamp((x - bx) / max, -1, 1), dy: clamp((y - by) / max, -1, 1) }
      }
      f.x = x
      f.y = y
    })
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') { this.mouse = false; return }
      const f = this.fingers.get(e.pointerId)
      this.fingers.delete(e.pointerId)
      if (!f) return
      if (f.side === 'stick') this.thumb = null
      if (performance.now() - f.t < 420 && Math.hypot(f.x - f.sx, f.y - f.sy) > 34) this.onSwipe(f.x - f.sx, f.y - f.sy)
    }
    on(root, 'pointerup', up)
    on(root, 'pointercancel', up)
  }
  lock() { try { void Promise.resolve(this.root.requestPointerLock()).catch(() => {}) } catch { /* Not available here. */ } }
  held(...codes: string[]) { return codes.some(code => this.keys.has(code)) }
  release() { this.keys.clear(); this.fingers.clear(); this.thumb = null; this.mouse = false; this.look = { x: 0, y: 0 } }
  dispose() { this.off.forEach(run => run()); if (document.pointerLockElement === this.root) document.exitPointerLock() }
}
