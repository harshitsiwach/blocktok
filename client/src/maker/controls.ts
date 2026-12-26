import type { Creation } from '../../../shared/maker/doc.ts'
import { rest, wrapAngle, type Input, type World } from '../../../shared/maker/engine.ts'
import type { View } from './flat.ts'

const left = new Set(['ArrowLeft', 'KeyA']), right = new Set(['ArrowRight', 'KeyD']), up = new Set(['ArrowUp', 'KeyW']), down = new Set(['ArrowDown', 'KeyS'])
const actions = new Set(['KeyX', 'KeyJ', 'ShiftLeft', 'ShiftRight', 'KeyE'])
const hops = new Set(['Space', 'KeyZ', 'KeyK'])
const DRAG = 125

export interface Stick { x: number; y: number; dx: number; dy: number }
export const needsStick = ({ control }: Creation) => control === 'run' || control === 'walk' || control === 'drive'
export const hasJump = ({ control, hero }: Creation) => control === 'run' && hero.jumps > 0
export const hasAction = ({ control, hero }: Creation) => hero.power !== 'none' && control !== 'aim' && control !== 'tap' && !hero.auto

export function howToPlay(doc: Creation, touch: boolean): string {
  const act = hasAction(doc) ? touch ? ' Use the action button too.' : ' X or Shift for the action.' : ''
  switch (doc.control) {
    case 'run': return (touch ? 'Left thumb runs, right thumb jumps.' : 'Arrow keys to run, Space to jump.') + act
    case 'dash': case 'fly': return (touch ? 'Tap anywhere' : 'Space or click') + (doc.hero.hold ? ' and hold to rise.' : doc.hero.jumps === 0 ? ' to flip.' : ' to jump.') + act
    case 'walk': return doc.view === 'eyes' ? touch ? 'Left thumb moves, right thumb looks.' : 'WASD to move, mouse to look and fire.' : (touch ? 'Drag to move.' : 'Arrow keys or WASD to move.') + (hasAction(doc) ? touch ? ' Tap the button to act.' : ' Space to act.' : '')
    case 'step': return touch ? 'Swipe to hop. Tap to hop forward.' : 'Arrow keys to hop.'
    case 'drive': return touch ? 'Steer with your left thumb. You accelerate automatically.' : 'Left and right to steer. Down to brake.'
    case 'slide': return touch ? 'Drag to move.' : 'Move the mouse or use the arrow keys.'
    case 'aim': return 'Drag back from the hero and let go.'
    case 'tap': return touch ? 'Tap them before they escape.' : 'Click them before they escape.'
  }
}

// Turns keys, mouse and touches into the engine's per-tick input.
export class Controls {
  readonly touch = matchMedia('(pointer: coarse)').matches
  stick: Stick | null = null
  pull: { x: number; y: number; dx: number; dy: number } | null = null
  jump = false
  action = false
  live = false
  private readonly el: HTMLElement
  private readonly doc: Creation
  private readonly view: () => View | null
  private readonly keys = new Set<string>()
  private taps: [number, number][] = []
  private launch: [number, number] | null = null
  private hop: [number, number] | null = null
  private point: [number, number] | null = null
  private turn = 0
  private pressed = false
  private readonly pointers = new Map<number, 'stick' | 'look' | 'press' | 'pull' | 'swipe' | 'slide'>()
  private from = { x: 0, y: 0, moved: false }
  private readonly ladders: boolean
  private readonly off: (() => void)[] = []

  constructor(el: HTMLElement, doc: Creation, view: () => View | null) {
    this.el = el
    this.doc = doc
    this.view = view
    this.ladders = doc.map.includes('h')
    const on = <K extends keyof WindowEventMap>(target: Window | HTMLElement | Document, kind: K, run: (e: WindowEventMap[K]) => void, options?: AddEventListenerOptions) => {
      target.addEventListener(kind, run as EventListener, options)
      this.off.push(() => target.removeEventListener(kind, run as EventListener, options))
    }
    on(window, 'keydown', e => this.key(e, true))
    on(window, 'keyup', e => this.key(e, false))
    on(window, 'blur', () => this.release())
    on(el, 'pointerdown', e => this.down(e))
    on(el, 'pointermove', e => this.move(e))
    for (const kind of ['pointerup', 'pointercancel'] as const) on(el, kind, e => this.up(e))
    on(el, 'contextmenu', e => e.preventDefault())
  }
  dispose() {
    this.off.forEach(run => run())
    if (document.pointerLockElement === this.el) document.exitPointerLock()
  }
  release() {
    this.keys.clear()
    this.pointers.clear()
    this.stick = this.pull = this.point = null
    this.jump = this.action = this.pressed = false
  }
  lock() {
    if (this.doc.view !== 'eyes' || this.touch || document.pointerLockElement === this.el) return
    try { void Promise.resolve(this.el.requestPointerLock()).catch(() => {}) } catch { /* Dragging still turns the view. */ }
  }

  private key(e: KeyboardEvent, on: boolean) {
    if ((e.target as Element).closest?.('input,textarea,select')) return
    if (!on) return void this.keys.delete(e.code)
    if (!this.live || e.ctrlKey || e.metaKey || e.altKey) return
    const known = left.has(e.code) || right.has(e.code) || up.has(e.code) || down.has(e.code) || actions.has(e.code) || hops.has(e.code)
    if (!known) return
    e.preventDefault()
    if (!e.repeat && this.doc.control === 'step') this.hop = left.has(e.code) ? [-1, 0] : right.has(e.code) ? [1, 0] : down.has(e.code) ? [0, 1] : up.has(e.code) || e.code === 'Space' ? [0, -1] : this.hop
    this.keys.add(e.code)
  }
  private at(e: PointerEvent): [number, number] {
    const box = this.el.getBoundingClientRect()
    return [e.clientX - box.left, e.clientY - box.top]
  }

  private down(e: PointerEvent) {
    if (!this.live || e.button > 0 || (e.target as Element).closest('button')) return
    const { control, view } = this.doc, [x, y] = this.at(e), touch = e.pointerType !== 'mouse'
    try { this.el.setPointerCapture(e.pointerId) } catch { /* Synthetic pointers cannot be captured. */ }
    this.from = { x, y, moved: false }
    if (control === 'tap') {
      const spot = this.view()?.toWorld(x, y)
      if (spot) this.taps.push(spot)
    } else if (control === 'aim') { this.pointers.set(e.pointerId, 'pull'); this.pull = { x, y, dx: 0, dy: 0 } }
    else if (control === 'step') this.pointers.set(e.pointerId, 'swipe')
    else if (control === 'slide') { this.pointers.set(e.pointerId, 'slide'); this.point = this.view()?.toWorld(x, y) ?? null; this.pressed = true }
    else if (control === 'dash' || control === 'fly') { this.pointers.set(e.pointerId, 'press'); this.pressed = true }
    else if (view === 'eyes' && !touch) { this.lock(); this.pointers.set(e.pointerId, 'look'); this.pressed = true }
    else if (view === 'eyes' && x > this.el.clientWidth * .5) this.pointers.set(e.pointerId, 'look')
    else if (touch && ![...this.pointers.values()].includes('stick')) { this.pointers.set(e.pointerId, 'stick'); this.stick = { x, y, dx: 0, dy: 0 } }
    else if (!touch) this.pressed = true
  }
  private move(e: PointerEvent) {
    const role = this.pointers.get(e.pointerId), [x, y] = this.at(e)
    if (this.doc.control === 'slide' && this.live && (role === 'slide' || e.pointerType === 'mouse')) this.point = this.view()?.toWorld(x, y) ?? null
    if (document.pointerLockElement === this.el && this.live) this.turn += e.movementX * .0026
    if (!role) return
    const dx = x - this.from.x, dy = y - this.from.y
    if (role === 'stick' && this.stick) {
      const size = Math.hypot(x - this.stick.x, y - this.stick.y) || 1, max = 52
      if (size > max * 1.5) { this.stick.x = x - (x - this.stick.x) / size * max * 1.5; this.stick.y = y - (y - this.stick.y) / size * max * 1.5 }
      this.stick = { ...this.stick, dx: Math.max(-1, Math.min(1, (x - this.stick.x) / max)), dy: Math.max(-1, Math.min(1, (y - this.stick.y) / max)) }
    } else if (role === 'look' && document.pointerLockElement !== this.el) {
      this.turn += (x - this.from.x) * (this.touch ? .0085 : .005)
      this.from.x = x
      this.from.y = y
    } else if (role === 'pull' && this.pull) this.pull = { ...this.pull, dx: this.pull.x - x, dy: this.pull.y - y }
    else if (role === 'swipe' && Math.max(Math.abs(dx), Math.abs(dy)) > 26) {
      this.hop = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)]
      this.from = { x, y, moved: true }
    }
  }
  private up(e: PointerEvent) {
    const role = this.pointers.get(e.pointerId)
    this.pointers.delete(e.pointerId)
    if (role === 'stick') this.stick = null
    if (role === 'swipe' && !this.from.moved && e.type === 'pointerup') this.hop = [0, -1]
    if (role === 'pull' && this.pull) {
      if (e.type === 'pointerup') this.launch = [this.pull.dx / DRAG, this.pull.dy / DRAG]
      this.pull = null
    }
    if (role === 'slide' && e.pointerType !== 'mouse') this.point = null
    if (role !== 'stick' && role !== 'look') this.pressed = false
    if (role === 'look' && e.pointerType === 'mouse') this.pressed = false
    if (!role) this.pressed = false
  }

  get aiming(): [number, number] | null { return this.pull ? [this.pull.dx / DRAG, this.pull.dy / DRAG] : null }

  read(world: World): Input {
    const { control, view, hero } = this.doc, input = rest(), held = (set: Set<string>) => [...set].some(code => this.keys.has(code)), eyes = view === 'eyes'
    let x = Number(held(right)) - Number(held(left)), y = Number(held(down)) - Number(held(up))
    if (eyes && control === 'walk') {
      x = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'))
      input.turn = (Number(this.keys.has('ArrowRight')) - Number(this.keys.has('ArrowLeft'))) * .042
    }
    if (this.stick) {
      const { dx, dy } = this.stick
      if (control === 'run') { x = Math.abs(dx) > .22 ? Math.sign(dx) : 0; y = Math.abs(dy) > .55 ? Math.sign(dy) : 0 }
      else if (control === 'drive') { x = dx; y = dy > .75 ? 1 : 0 }
      else { x = dx; y = dy }
    }
    input.x = x
    input.y = y
    const space = held(hops)
    input.jump = this.jump || (control === 'run' ? space || (!this.ladders && held(up)) : control === 'dash' || control === 'fly' ? space || held(up) || this.pressed : false)
    input.power = this.action || held(actions) || (control !== 'run' && control !== 'dash' && control !== 'fly' && (space || this.pressed))
    if (control === 'run' && this.pressed) input.power = true
    if (control === 'step') { if (this.hop) { [input.x, input.y] = this.hop; if (world.hero.hop === null) this.hop = null } }
    input.turn += this.turn
    this.turn = 0
    if (eyes && this.touch && input.power && hero.power !== 'none') {
      // Thumbs are blunt instruments. Ease the aim onto a target that is nearly centred.
      const foe = world.nearest(world.hero, 12, t => t.hp > 0), off = foe ? wrapAngle(Math.atan2(foe.y - world.hero.y, foe.x - world.hero.x) - world.hero.angle) : 1
      if (Math.abs(off) < .4) input.turn += off * .16
    }
    input.point = this.point
    input.taps = this.taps
    input.launch = this.launch
    this.taps = []
    this.launch = null
    return input
  }
}
