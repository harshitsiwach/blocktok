import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CircleDollarSign, Clock3, Flag, Gauge, Heart, Pause, Play, RotateCcw, Shield, Skull, Trophy, Volume2, VolumeX, X, Zap } from 'lucide-react'
import type { Mood } from '../../../shared/maker/doc.ts'
import { official, type ArcadeId } from '../../../shared/official.ts'
import type { Result } from '../maker/Player.tsx'
import { Sound } from '../maker/sound.ts'
import { preference, setPreference } from '../options.ts'
import type { Build, Engine, HudState, Icon, Thumb } from './engine.ts'
import '../maker/player.css'
import './frame.css'

interface Game { mood: Mood; keys: string[]; touch: string[]; lock?: boolean; stick?: boolean; buttons: { id: string; label: string; big?: boolean }[]; load: () => Promise<Build> }
export const arcadeGames: Record<ArcadeId, Game> = {
  strike: {
    mood: 'hype', lock: true, stick: true, load: () => import('./strike.ts').then(m => m.strike),
    keys: ['WASD to move, mouse to aim and fire', 'Space to double jump, Shift to dash, F to throw a grenade', '1, 2, 3 or scroll to swap weapons', 'Hit the glowing spots for double damage'], touch: ['Left thumb moves, right thumb aims', 'You fire automatically when on target', 'Glowing spots take double damage'],
    buttons: [{ id: 'swap', label: 'Swap' }, { id: 'blast', label: 'Boom' }, { id: 'dash', label: 'Dash' }, { id: 'jump', label: 'Jump' }, { id: 'fire', label: 'Fire', big: true }],
  },
  powder: {
    mood: 'funky', load: () => import('./powder.ts').then(m => m.powder), stick: true,
    keys: ['A and D to carve, hold Space to load a jump', 'In the air: A/D spin, W/S flip, Shift grabs', 'Land straight or you wipe out. Finish missions to level up'], touch: ['Left thumb carves. Hold Jump, then let go', 'In the air, swipe right thumb to spin and flip', 'Finish missions to climb in rider level'],
    buttons: [{ id: 'grab', label: 'Grab' }, { id: 'jump', label: 'Jump', big: true }],
  },
  slice: {
    mood: 'epic', load: () => import('./slice.ts').then(m => m.slice),
    keys: ['Swing the mouse through the food', 'Three or more in one swing is a combo', 'Fill the orders to win back time'], touch: ['Swipe through the food', 'Three or more in one swipe is a combo', 'Fill the orders to win back time'], buttons: [],
  },
}
const icons: Record<Icon, ReactNode> = { heart: <Heart fill="currentColor"/>, bolt: <Zap fill="currentColor"/>, coin: <CircleDollarSign/>, flag: <Flag/>, time: <Clock3/>, shield: <Shield fill="currentColor"/>, skull: <Skull/>, speed: <Gauge/> }

const Goals = ({ list }: { list: HudState['goals'] }) => list.length ? <ul className="ar-goals" aria-label="Missions">{list.map(g => <li key={g.text} className={g.have >= g.need ? 'done' : ''}><b>{g.text}</b><span>{Math.min(g.have, g.need).toLocaleString('en-US')}/{g.need.toLocaleString('en-US')}</span></li>)}</ul> : null

type Phase = 'loading' | 'ready' | 'playing' | 'paused' | 'ending' | 'over' | 'failed'
interface Props { id: ArcadeId; best?: number; auto?: boolean; exit: () => void; exitLabel?: string; onResult?: (result: Result) => void; actions?: ReactNode }

export function Frame({ id, best = 0, auto, exit, exitLabel = 'Back to games', onResult, actions }: Props) {
  const game = arcadeGames[id], { name } = official[id]
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null)
  const [phase, setPhase] = useState<Phase>('loading'), [hud, setHud] = useState<HudState | null>(null), [thumb, setThumb] = useState<Thumb | null>(null), [muted, setMuted] = useState(() => preference('muted'))
  const [end, setEnd] = useState<Result & { reason: string; fresh: boolean } | null>(null)
  const touch = useMemo(() => matchMedia('(pointer: coarse)').matches, [])
  const live = useRef({ phase: 'loading' as Phase, engine: null as Engine | null, sound: null as Sound | null, report: onResult, time: 0, best })
  live.current.report = onResult
  live.current.best = best
  const go = (next: Phase) => { live.current.phase = next; setPhase(next) }

  useEffect(() => {
    let alive = true, frame = 0, engine: Engine | null = null
    const state = live.current, el = root.current!, sound = state.sound = new Sound(game.mood, preference('muted')), observer = new ResizeObserver(() => engine?.resize())
    void game.load().then(async build => {
      if (!alive) return
      engine = state.engine = build({ root: el, canvas: canvas.current!, sound, touch, calm: matchMedia('(prefers-reduced-motion: reduce)').matches })
      await engine.ready?.()
      if (!alive) return
      observer.observe(el)
      go('ready')
      let last = performance.now(), beat = 0, shown = '', ending = 0
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick)
        const dt = Math.min(.05, Math.max(0, (now - last) / 1000))
        last = now
        const e = engine!
        e.frame(dt, state.phase === 'ready' ? 'demo' : state.phase === 'playing' || state.phase === 'ending' ? 'live' : 'still')
        if (state.phase === 'playing') {
          state.time += dt
          if (e.over) { ending = 0; e.release(); setThumb(null); go('ending') }
        } else if (state.phase === 'ending' && (ending += dt) > 1.25) {
          if (document.pointerLockElement) document.exitPointerLock()
          sound.stop()
          const result = { won: e.over!.won, score: e.hud.score, seconds: state.time }
          setEnd({ ...result, reason: e.over!.reason, fresh: result.score > state.best })
          go('over')
          state.report?.(result)
        }
        if (++beat % 3 === 0 && state.phase !== 'ready') {
          const key = JSON.stringify(e.hud)
          if (key !== shown) { shown = key; setHud(JSON.parse(key)) }
          setThumb(t => t === e.thumb ? t : e.thumb)
        }
      }
      frame = requestAnimationFrame(tick)
      if (auto) start()
    }).catch(() => { if (alive) go('failed') })
    const pause = () => { if (state.phase === 'playing') { engine?.release(); setThumb(null); sound.stop(); go('paused') } }
    const hidden = () => { if (document.hidden) pause() }, unlocked = () => { if (game.lock && !touch && !document.pointerLockElement) pause() }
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
      engine?.dispose()
      sound.dispose()
      state.engine = null
    }
  }, [id])

  const lock = () => { if (game.lock && !touch) try { void Promise.resolve(root.current!.requestPointerLock()).catch(() => {}) } catch { /* Click the view to aim instead. */ } }
  function start() {
    const { engine, sound } = live.current
    if (!engine) return
    live.current.time = 0
    engine.begin()
    setEnd(null)
    setHud(JSON.parse(JSON.stringify(engine.hud)))
    sound?.unlock()
    sound?.play()
    go('playing')
    lock()
  }
  const resume = () => { live.current.sound?.play(); go('playing'); lock() }
  function pause() {
    live.current.engine?.release()
    live.current.sound?.stop()
    go('paused')
    if (document.pointerLockElement) document.exitPointerLock()
  }
  function mute() { setPreference('muted', !muted); live.current.sound?.mute(!muted); setMuted(!muted) }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const { phase } = live.current, focused = (e.target as Element).closest?.('button:focus-visible')
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault()
        if (phase === 'playing') pause()
        else if (phase === 'paused') resume()
        else if (phase === 'ready' || phase === 'over' || phase === 'failed') exit()
      } else if ((e.code === 'Space' || e.code === 'Enter') && !focused && ['ready', 'over', 'paused'].includes(phase)) { e.preventDefault(); if (phase === 'paused') resume(); else start() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const press = (button: string) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); live.current.engine?.press(button, true) },
    onPointerUp: () => live.current.engine?.press(button, false), onPointerCancel: () => live.current.engine?.press(button, false), onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })
  const playing = phase === 'playing' || phase === 'ending'
  return <section className={`mk-player arcade ${id} ${phase}`} ref={root} aria-label={name}>
    <canvas ref={canvas}/>
    {phase === 'loading' && <div className="mk-loading" role="status"><span/><span/><span/><b>Loading {name}</b></div>}
    {phase === 'failed' && <div className="mk-card"><div><h1>Could not start</h1><p>{name} needs 3D graphics. Update your browser or turn on hardware acceleration.</p><button className="mk-quiet" onClick={exit}>{exitLabel}</button></div></div>}
    {hud && playing && <>
      {hud.hurt > 0 && <i className="mk-ouch" key={`h${hud.hurt}`}/>}
      {hud.cross && <i className="ar-cross"/>}
      {hud.hit > 0 && hud.cross && <i className={`ar-hit ${hud.crit === hud.hit ? 'crit' : ''}`} key={`x${hud.hit}`}/>}
      {hud.from && <i className="ar-from" key={`f${hud.from.id}`} style={{ rotate: `${hud.from.angle}deg` }}/>}
      {hud.feed.length > 0 && <div className="ar-feed" aria-hidden="true">{hud.feed.map(line => <b key={line.id} style={{ color: line.tone }}>{line.text}</b>)}</div>}
      {hud.banner && <div className="ar-banner" key={`b${hud.banner.id}`}><b>{hud.banner.text}</b>{hud.banner.note && <small>{hud.banner.note}</small>}</div>}
    </>}
    {hud && phase !== 'loading' && phase !== 'ready' && phase !== 'failed' && <div className="mk-hud">
      <div className="ar-left">
        <div className="mk-chips">{hud.chips.map(chip => <span key={chip.icon} data-icon={chip.icon} className={chip.low ? 'low' : ''}>{icons[chip.icon]}{chip.text}</span>)}</div>
        {phase !== 'over' && <Goals list={hud.goals}/>}
        {hud.bars.map(bar => <div className="ar-bar" key={bar.label}><small>{bar.label}</small><i><b style={{ width: `${bar.value * 100}%`, background: bar.tone }}/></i></div>)}
      </div>
      <div className="mk-score"><strong key={hud.score}>{hud.score.toLocaleString('en-US')}</strong>{hud.combo > 1 && <em key={hud.combo}>{hud.combo}x</em>}</div>
      <div className="mk-buttons">
        <button aria-label={muted ? 'Sound on' : 'Sound off'} onClick={mute}>{muted ? <VolumeX/> : <Volume2/>}</button>
        <button aria-label="Pause" onClick={pause}><Pause fill="currentColor"/></button>
      </div>
    </div>}
    {hud?.ticket && playing && <div className="ar-ticket" role="status"><i style={{ background: hud.ticket.tone }}/><p><b>{hud.ticket.text}</b><span><em style={{ width: `${hud.ticket.time * 100}%` }}/></span></p><strong key={hud.ticket.have}>{hud.ticket.have}/{hud.ticket.need}</strong></div>}
    {hud?.weapon && playing && <div className="ar-weapon">{hud.weapon}</div>}
    {touch && phase === 'playing' && <>
      {thumb ? <div className="mk-stick" style={{ left: thumb.x, top: thumb.y }}><i style={{ transform: `translate(${thumb.dx * 32}px,${thumb.dy * 32}px)` }}/></div> : game.stick && <div className="mk-stick idle"><i/></div>}
      {!!game.buttons.length && <div className="mk-pad ar-pad">{game.buttons.map(b => <button key={b.id} className={`${b.big ? 'hop' : 'act'} b-${b.id}`} aria-label={b.label} {...press(b.id)}>{b.label}</button>)}</div>}
    </>}
    {phase === 'ready' && !auto && <div className="mk-card start" onClick={e => { if (e.target === e.currentTarget) start() }}><div>
      <small>{official[id].genre}</small>
      <h1>{name}</h1>
      <p>{official[id].about}</p>
      <ul>{(touch ? game.touch : game.keys).map(line => <li key={line}>{line}</li>)}</ul>
      <button className="mk-go" onClick={start} autoFocus><Play fill="currentColor"/>Play</button>
      <button className="mk-quiet" onClick={exit}>{exitLabel}</button>
    </div></div>}
    {phase === 'paused' && <div className="mk-card"><div>
      <h1>Paused</h1>
      <ul>{(touch ? game.touch : game.keys).map(line => <li key={line}>{line}</li>)}</ul>
      <button className="mk-go" onClick={resume} autoFocus><Play fill="currentColor"/>Resume</button>
      <button className="mk-quiet" onClick={start}><RotateCcw/>Restart</button>
      <button className="mk-quiet" onClick={exit}><X/>{exitLabel}</button>
    </div></div>}
    {phase === 'over' && end && <div className={`mk-card over ${end.won ? 'won' : ''}`}><div>
      <small>{end.reason}</small>
      <h1>{end.won ? 'Time is up!' : 'Game over'}</h1>
      <strong className="mk-total">{end.score.toLocaleString('en-US')}</strong>
      <p className="mk-best">{end.fresh ? <><Trophy/>New personal best</> : <>Best {best.toLocaleString('en-US')}</>}</p>
      {hud && <Goals list={hud.goals}/>}
      <button className="mk-go" onClick={start} autoFocus><RotateCcw/>Play again</button>
      {actions}
      <button className="mk-quiet" onClick={exit}>{exitLabel}</button>
    </div></div>}
  </section>
}
