import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Clock3, Flag, Heart, KeyRound, Pause, Play, RotateCcw, Shield, Target, Trophy, Volume2, VolumeX, X, Zap } from 'lucide-react'
import type { Played } from '../../../shared/coin.ts'
import { equip, type Gear } from '../../../shared/items.ts'
import { levelsOf, type Creation, type Power } from '../../../shared/maker/doc.ts'
import { World } from '../../../shared/maker/engine.ts'
import { pilot } from '../../../shared/maker/pilot.ts'
import { Journey, Recorder, snap } from '../../../shared/maker/replay.ts'
import { preference, setPreference } from '../options.ts'
import { canBuild, giveUp, PATIENCE } from '../storm/able.ts'
import { preload } from './art.ts'
import { Controls, hasAction, hasJump, howToPlay, needsStick, type Stick } from './controls.ts'
import { FlatView, type View } from './flat.ts'
import { Sound } from './sound.ts'
import './player.css'

export interface Result { won: boolean; score: number; seconds: number }
// A round that can pay out starts from the server's seed and hands back a recording of what was played.
// What a game's token and items add to a round. `paid` games keep a recording the server can check.
export interface Rounds { paid: boolean; begin: () => Promise<{ seed: number | null; gear: Gear[] }>; finish: (tape: Recorder, flat: boolean) => void; hud: (now: Played) => ReactNode; result: ReactNode }
export const artOf = (doc: Creation) => [...new Set([doc.hero.art, doc.hero.shot, 'bomb', ...doc.things.map(t => t.art)])]
export const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]

export async function openView(canvas: HTMLCanvasElement, doc: Creation, options: ConstructorParameters<typeof FlatView>[1]): Promise<View> {
  // Without 3D graphics a flat game is still drawn, as a painting. Anything else has to be turned into a flat one first.
  if (!canBuild()) { if (doc.view === 'flat') return new FlatView(canvas, options); throw new Error('This needs 3D graphics') }
  const { Diorama } = await import('./diorama.ts')
  let view: InstanceType<typeof Diorama> | undefined
  try {
    view = new Diorama(canvas, doc, options)
    if (await view.ready() > (doc.view === 'flat' ? PATIENCE : PATIENCE * 3)) throw new Error('Too slow here')
    return view
  } catch (e) {
    view?.dispose()
    giveUp()
    throw e
  }
}

const powerName: Record<Power, string> = { none: '', shoot: 'Fire', spread: 'Fire', slash: 'Slash', dash: 'Dash', bomb: 'Bomb', blink: 'Blink', boomerang: 'Throw' }
export function goalText({ goal, control }: Creation): string {
  const { win, n, time } = goal
  switch (win) {
    case 'reach': return control === 'aim' ? 'Get to the target' : 'Reach the finish'
    case 'collect': return n ? `Collect ${n}` : 'Collect everything'
    case 'defeat': return n ? `Defeat ${n} enemies` : 'Clear them all'
    case 'score': return `Score ${n.toLocaleString('en-US')} points`
    case 'survive': return `Survive ${n} seconds`
    case 'laps': return `Win a ${n} lap race`
    case 'endless': return time ? `Best score in ${time}s` : 'Go for a high score'
  }
}

type Phase = 'loading' | 'ready' | 'playing' | 'paused' | 'between' | 'ending' | 'over'
interface Hud { score: number; lives: number; keys: number; shield: number; time: number; have: number; need: number; label: string; gifts: number; times: number; boss: World['boss']; perks: string[] }
const read = (w: World): Hud => {
  const p = w.progress()
  return { score: w.total, lives: w.doc.control === 'aim' ? Math.max(0, w.lives - w.launches) : w.lives, keys: w.keys, shield: w.hero.shield, time: Math.ceil(w.timeLeft), have: p?.have ?? 0, need: p?.need ?? 0, label: p?.label ?? '', gifts: w.gifts, times: w.times, boss: w.boss,
    perks: [w.twice > 0 && `2× ${Math.ceil(w.twice / 60)}s`, w.magnet > 0 && `Magnet ${Math.ceil(w.magnet / 60)}s`, w.giant > 0 && `Giant ${Math.ceil(w.giant / 60)}s`].filter(Boolean) as string[] }
}

interface Props {
  doc: Creation
  by?: string
  best?: number
  test?: boolean
  auto?: boolean
  exit: () => void
  exitLabel?: string
  onResult?: (result: Result) => void
  actions?: ReactNode
  rounds?: Rounds
}

export function Player({ doc: original, by, best = 0, test, auto, exit, exitLabel = 'Exit', onResult, actions, rounds }: Props) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const [fallback, setFallback] = useState(false)
  const [gear, wear] = useState<Gear[]>([]), whole = useMemo<Creation>(() => equip(fallback ? { ...original, view: 'flat' } : original, gear), [original, fallback, gear]), [level, goto] = useState(0), levels = useMemo(() => levelsOf(whole), [whole]), doc = levels[Math.min(level, levels.length - 1)]
  const [phase, setPhase] = useState<Phase>('loading')
  const [hud, setHud] = useState<Hud | null>(null)
  const [stick, setStick] = useState<Stick | null>(null)
  const [hits, setHits] = useState(0)
  const [muted, setMuted] = useState(() => preference('muted'))
  const [end, setEnd] = useState<Result & { reason: string; fresh: boolean } | null>(null)
  const [tip, hint] = useState(!!auto), [waiting, wait] = useState(false)
  const live = useRef({ phase: 'loading' as Phase, world: null as World | null, game: null as Journey | null, next: null as { seed: number | null } | null, controls: null as Controls | null, sound: null as Sound | null, view: null as View | null, report: onResult, best, rounds, tape: null as Recorder | null, starting: false })
  live.current.report = onResult
  live.current.best = best
  live.current.rounds = rounds
  const touch = useMemo(() => matchMedia('(pointer: coarse)').matches, [])

  const go = (next: Phase) => {
    live.current.phase = next
    if (live.current.controls) live.current.controls.live = next === 'playing'
    setPhase(next)
  }

  useEffect(() => {
    let alive = true, frame = 0, view: View | null = null
    const state = live.current, el = root.current!, sound = state.sound = new Sound(doc.music, preference('muted'))
    const padded = touch && (needsStick(doc) || hasAction(doc) || doc.control === 'slide'), insets = { top: 62, bottom: padded ? 128 : 16 }
    const controls = state.controls = new Controls(el, doc, () => view)
    const observer = new ResizeObserver(() => view?.resize())
    let demo = new World(doc, freshSeed()), last = performance.now(), spare = 0, hold = 0, beat = 0, shown = '', ending = 0

    void preload(artOf(doc)).then(() => openView(canvas.current!, doc, { insets, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches })).then(made => {
      if (!alive) return made.dispose()
      view = state.view = made
      observer.observe(el)
      last = performance.now()
      frame = requestAnimationFrame(tick)
      if (level && state.game) { sound.unlock(); sound.play(); setHud(read(state.world!)); go('playing'); controls.lock(); return }
      go('ready')
      if (state.next) launch(state.next.seed)
      else if (auto) void start()
    }).catch(() => { if (alive) { if (fallback) go('ready'); else setFallback(true) } })

    function drain(world: World, quiet: boolean) {
      for (const m of world.moments) {
        if (m.kind === 'gift' && !test && !state.rounds?.paid) continue
        view!.burst(m, world)
        if (quiet) continue
        sound.effect(m.kind, m.n)
        if (m.kind === 'hurt') { hold = .09; setHits(n => n + 1); navigator.vibrate?.(35) }
        else if (m.kind === 'zap' || m.kind === 'stomp') hold = Math.max(hold, .025)
        else if (m.kind === 'boom') hold = .05
      }
      world.moments.length = 0
    }
    function tick(now: number) {
      frame = requestAnimationFrame(tick)
      const dt = Math.min(.1, Math.max(0, (now - last) / 1000)), world = state.world
      last = now
      if (!view) return
      if (state.phase === 'ready' || !world) {
        spare = Math.min(.1, spare + dt)
        for (; spare > 1 / 60; spare -= 1 / 60) demo.step(pilot(demo))
        drain(demo, true)
        view.frame(demo, dt)
        if (demo.over && (ending += dt) > 1.4) { ending = 0; demo = new World(doc, freshSeed()) }
        return
      }
      if (state.phase === 'playing') {
        if (hold > 0) hold -= dt
        else {
          spare = Math.min(.1, spare + dt)
          for (; spare > 1 / 60 && !world.over; spare -= 1 / 60) {
            const input = snap(controls.read(world))
            state.tape?.add(input)
            world.step(input)
          }
        }
        drain(world, false)
        if (world.over) {
          controls.live = false
          controls.release()
          setStick(null)
          ending = 0
          if (state.game!.between) return go('between')
          go('ending')
          if (state.tape) state.rounds?.finish(state.tape, fallback)
          state.tape = null
        }
      } else if (state.phase === 'between' && (ending += dt) > 1.5) {
        state.game!.advance()
        state.world = state.game!.world
        go('loading')
        return goto(n => n + 1)
      } else if (state.phase === 'ending' && (ending += dt) > .95) {
        const result = { won: world.over === 'win', score: world.total, seconds: world.seconds + state.game!.seconds }
        if (document.pointerLockElement) document.exitPointerLock()
        sound.stop()
        setEnd({ ...result, reason: world.reason, fresh: result.score > state.best })
        go('over')
        state.report?.(result)
      }
      view.frame(world, state.phase === 'paused' ? 0 : dt)
      if (controls.aiming && world.hero.ready) view.aimLine(world, controls.aiming)
      if (++beat % 3 === 0) {
        const next = read(world), key = JSON.stringify(next)
        if (key !== shown) { shown = key; setHud(next) }
        setStick(current => current === controls.stick ? current : controls.stick)
      }
    }
    const pause = () => { if (state.phase === 'playing') { controls.release(); setStick(null); sound.stop(); go('paused') } }
    const unlocked = () => { if (doc.view === 'eyes' && !controls.touch && !document.pointerLockElement && state.phase === 'playing' && !el.dataset.quiet) pause() }
    const hidden = () => { if (document.hidden) pause() }
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', hidden)
    document.addEventListener('pointerlockchange', unlocked)
    return () => {
      alive = false
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', hidden)
      document.removeEventListener('pointerlockchange', unlocked)
      controls.dispose()
      sound.dispose()
      view?.dispose()
      state.view = null
    }
  }, [doc, touch])
  useEffect(() => () => { live.current.world = live.current.game = null }, [])

  async function start() {
    const state = live.current
    if (!state.view || state.starting) return
    state.sound?.unlock()
    let seed: number | null = null, worn = gear
    if (state.rounds) {
      state.starting = true
      wait(true)
      ;({ seed, gear: worn } = await state.rounds.begin())
      state.starting = false
      wait(false)
      if (!state.view) return
    }
    // Different gear, or starting over from a later level, means setting the stage again first.
    const dressed = JSON.stringify(worn) === JSON.stringify(gear)
    if (dressed && !level) return launch(seed)
    state.next = { seed }
    state.world = state.game = null
    go('loading')
    if (!dressed) wear(worn)
    goto(0)
  }
  function launch(seed: number | null) {
    const state = live.current
    state.next = null
    state.game = new Journey(whole, seed ?? freshSeed())
    state.world = state.game.world
    state.tape = seed === null ? null : new Recorder()
    setHud(read(state.world))
    setEnd(null)
    state.sound?.play()
    go('playing')
    state.controls?.lock()
  }
  function resume() {
    live.current.sound?.play()
    go('playing')
    live.current.controls?.lock()
  }
  function pause() {
    live.current.controls?.release()
    live.current.sound?.stop()
    go('paused')
    if (document.pointerLockElement) document.exitPointerLock()
  }
  function mute() {
    setPreference('muted', !muted)
    live.current.sound?.mute(!muted)
    setMuted(!muted)
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.target as Element).closest?.('input,textarea')) return
      const { phase } = live.current, button = (e.target as Element).closest?.('button:focus-visible')
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault()
        e.stopPropagation()
        if (phase === 'playing') pause()
        else if (phase === 'paused') resume()
        else if (phase === 'ready' || phase === 'over') exit()
      } else if ((e.code === 'Space' || e.code === 'Enter') && !button && (phase === 'ready' || phase === 'over' || phase === 'paused')) {
        e.preventDefault()
        if (phase === 'paused') resume()
        else void start()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const hold = (name: 'jump' | 'action') => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); live.current.controls![name] = true },
    onPointerUp: () => { live.current.controls![name] = false },
    onPointerCancel: () => { live.current.controls![name] = false },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })
  const playing = phase === 'playing' || phase === 'ending' || phase === 'between'
  return <section className={`mk-player ${phase}`} ref={root} aria-label={doc.title} style={{ '--tone': doc.look.block } as CSSProperties}>
    <canvas key={`${fallback ? 'painted' : 'built'} ${level}`} ref={canvas}/>
    {hits > 0 && playing && <i className="mk-ouch" key={hits}/>}
    {phase === 'loading' && <div className="mk-loading" role="status"><span/><span/><span/><b>{level ? `Level ${level + 1}` : `Loading ${doc.title}`}</b></div>}

    {hud && phase !== 'ready' && phase !== 'loading' && <div className="mk-hud">
      <div className="mk-chips">
        {doc.control !== 'tap' || doc.hero.lives > 0 ? <span className={hud.lives === 1 ? 'low' : ''} aria-label={doc.control === 'aim' ? `${hud.lives} shots left` : `${hud.lives} lives`}>
          {doc.control === 'aim' ? <Target/> : <Heart fill="currentColor"/>}{hud.lives}</span> : null}
        {hud.keys > 0 && <span><KeyRound/>{hud.keys}</span>}
        {levels.length > 1 && <span className="cool"><Flag/>{level + 1}/{levels.length}</span>}
        {hud.shield > 0 && <span className="cool"><Shield fill="currentColor"/>{hud.shield}</span>}
      </div>
      <div className="mk-score">
        <strong key={hud.score}>{hud.score.toLocaleString('en-US')}</strong>
        {hud.times > 1 && <em className="mk-times" key={hud.times}>×{hud.times}</em>}
        {(hud.need > 0 || hud.time > 0) && <small>
          {hud.need > 0 && <span><Flag/>{hud.label} {hud.have}/{hud.need}</span>}
          {hud.time > 0 && <span className={hud.time <= 5 ? 'low' : ''}><Clock3/>{hud.time}s</span>}
        </small>}
      </div>
      <div className="mk-buttons">
        <button aria-label={muted ? 'Sound on' : 'Sound off'} onClick={mute}>{muted ? <VolumeX/> : <Volume2/>}</button>
        <button aria-label="Pause" onClick={pause}><Pause fill="currentColor"/></button>
      </div>
    </div>}

    {hud && playing && hud.perks.length > 0 && <div className="mk-perks">{hud.perks.map(text => <span key={text.split(' ')[0]}>{text}</span>)}</div>}
    {hud?.boss && playing && <div className="mk-boss"><b>{hud.boss.name}</b><i style={{ '--left': hud.boss.hp / hud.boss.max } as CSSProperties}/></div>}
    {phase === 'between' && <div className="mk-between" role="status"><b>Level {level + 1} done</b><span>Get ready for level {level + 2}</span></div>}
    {doc.view === 'eyes' && playing && <i className="mk-cross"/>}
    {touch && phase === 'playing' && <>
      {stick ? <div className="mk-stick" style={{ left: stick.x, top: stick.y }}><i style={{ transform: `translate(${stick.dx * 32}px,${stick.dy * 32}px)` }}/></div>
        : needsStick(doc) && <div className="mk-stick idle"><i/></div>}
      <div className="mk-pad">
        {hasAction(doc) && <button className="act" aria-label={powerName[doc.hero.power]} {...hold('action')}><Zap fill="currentColor"/>{powerName[doc.hero.power]}</button>}
        {hasJump(doc) && <button className="hop" aria-label="Jump" {...hold('jump')}>Jump</button>}
      </div>
    </>}

    {rounds && playing && hud && rounds.hud({ score: hud.score, won: false, gifts: hud.gifts })}
    {waiting && <p className="mk-wait" role="status">Starting your round…</p>}
    {tip && phase === 'playing' && <p className="mk-tip" onAnimationEnd={() => hint(false)}><b>{goalText(doc)}</b>{howToPlay(doc, touch)}</p>}
    {phase === 'ready' && !auto && <div className="mk-card start" onClick={e => { if (e.target === e.currentTarget) start() }}>
      <div>
        {by && <small>{by}</small>}
        <h1>{doc.title}</h1>
        {doc.about && <p>{doc.about}</p>}
        <ul><li><Flag/>{goalText(doc)}</li><li><Target/>{howToPlay(doc, touch)}</li></ul>
        <button className="mk-go" onClick={start} autoFocus><Play fill="currentColor"/>{test ? 'Test game' : 'Play'}</button>
        <button className="mk-quiet" onClick={exit}>{exitLabel}</button>
      </div>
    </div>}
    {phase === 'paused' && <div className="mk-card">
      <div>
        <h1>Paused</h1>
        <p>{howToPlay(doc, touch)}</p>
        <button className="mk-go" onClick={resume} autoFocus><Play fill="currentColor"/>Resume</button>
        <button className="mk-quiet" onClick={start}><RotateCcw/>Restart</button>
        <button className="mk-quiet" onClick={exit}><X/>{exitLabel}</button>
      </div>
    </div>}
    {phase === 'over' && end && <div className={`mk-card over ${end.won ? 'won' : ''}`}>
      <div>
        <small>{end.reason}</small>
        <h1>{end.won ? doc.goal.win === 'endless' ? 'Time!' : 'You win!' : 'Game over'}</h1>
        <strong className="mk-total">{end.score.toLocaleString('en-US')}</strong>
        <p className="mk-best">{end.fresh ? <><Trophy/>New personal best</> : <>Best {best.toLocaleString('en-US')}</>}</p>
        {rounds?.result}
        <button className="mk-go" disabled={waiting} onClick={start} autoFocus><RotateCcw/>Play again</button>
        {actions}
        <button className="mk-quiet" onClick={exit}>{exitLabel}</button>
      </div>
    </div>}
  </section>
}
