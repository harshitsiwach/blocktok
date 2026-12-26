import { useEffect, useReducer, useRef, useState, type PointerEvent as UIEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Clock3, Gamepad2, Gift, House, Pause, RotateCcw, Shield, Trophy, UsersRound, Zap } from 'lucide-react'
import { games, type GameId } from '../../shared/catalog.ts'
import { BOOST_TICKS, type Flight } from '../../shared/flight.ts'
import { TICKET_SCORE } from '../../shared/tape.ts'
import { preference } from './options.ts'
import { api } from './api.ts'
import { Playfield, gameKey, Status } from './games/Playfield.tsx'
import { Crystal, PlayIcon } from './Lobby.tsx'
import { format } from './profile.ts'
import type { Session } from './session.ts'
import './arena.css'
import './maker/player.css'

interface Props {
  simple?:boolean
  session: Session
  next: GameId
  menu: () => void
  home: () => void
  board: () => void
  invite: (code: string) => void
  retry: () => void
  rewards: () => void
  blocked: boolean
  actions: ReactNode
}

function ScoreDuel({ id, invite }: { id: string; invite: Props['invite'] }) {
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  async function challenge() {
    setBusy(true)
    try {
      const { code } = await api<{ code: string }>('duels', { run: id })
      invite(code)
    } catch (e) { warn((e as Error).message) }
    finally { setBusy(false) }
  }
  return <>
    <button className="score-duel" disabled={busy} onClick={challenge}><UsersRound/>Challenge this score</button>
    {error && <p role="alert" className="note">{error}</p>}
  </>
}

function EndCard({ session: race, next, menu, home, retry, rewards, board, invite, actions }: Props) {
  const f = race.sim, paused = race.phase === 'paused'
  const mode = race.mode
  const custom = mode.type === 'preview' || mode.type === 'remix'
  const title = mode.type === 'preview' ? 'Playtest' : mode.type === 'remix' ? mode.remix.title : games[f.kind].name
  const qualified = f.score >= TICKET_SCORE
  const best = Math.max(race.best, f.score)
  return <div className="curtain" data-sector={f.kind === 'nova' ? f.sector : undefined}>
    <section className="sheet end-card">
      <div className="eyebrow">{title}{!paused && mode.type !== 'preview' && f.score > race.best && ' / New personal best'}</div>
      <h2>{paused ? 'Paused' : f.cleared ? 'Cleared!' : 'Run over'}</h2>
      <strong className="final-score">{format(f.score)}</strong>
      <div className="run-stats">
        <span><Trophy />{format(paused ? race.best : best)}<small>Best</small></span>
        {!custom && <span><Crystal />{f.shards}<small>Crystals</small></span>}
        <span><Zap />{f.topCombo}x<small>Top combo</small></span>
      </div>
      {custom ? <button className="reward-line" onClick={board}>
        {mode.type === 'preview' ? 'Back to editor' : race.result === 'failed' ? 'Score not saved / View game' : 'Community scores'}<ChevronRight/>
      </button> : !paused && <>
        <div className="xp-earned">+{format(Math.ceil(f.score / 12))} XP</div>
        {race.result === 'verified' && mode.type === 'cup'
          ? <button className="reward-line" onClick={board}><Trophy/>Cup standings<ChevronRight/></button>
          : race.result === 'verified'
          ? <button className="reward-line" onClick={rewards}>
            <Gift />{qualified ? 'Testnet ticket earned' : `${format(TICKET_SCORE)} points earns a ticket`}<ChevronRight />
          </button>
          : <p className="verify-status" role="status">{race.result === 'verifying' ? 'Verifying run...' :
            race.failure || (race.result === 'practice' ? 'Offline practice. Progress saved locally.' : 'Saved locally. Server verification unavailable.')}</p>}
      </>}
      {race.result === 'verified' && mode.type === 'solo' && race.id && <ScoreDuel id={race.id} invite={invite}/>}
      {mode.type === 'duel' && !paused
        ? <button className="primary" onClick={board}><UsersRound/>View duel</button>
        : <button className="primary" onClick={paused ? () => race.resume() : retry}>
          {paused ? <><PlayIcon />Resume</> : <><RotateCcw />Play again</>}
        </button>}
      <div className="end-links">
        {paused && mode.type !== 'duel' && <button onClick={retry}><RotateCcw />Restart</button>}
        <button onClick={menu}><Gamepad2 />Main menu</button>
        <button onClick={home}><House />Home</button>
        {!paused && <a href={`#${next}`}><ChevronDown/>Next game</a>}
      </div>
      {actions}
    </section>
  </div>
}

function Ghost({race}:{race:Session}) {
  const [ghost,set]=useState<{handle:string;scores:number[]}|null>(null)
  useEffect(()=>{
    if(!preference('ghost')) return
    let active=true
    void api<typeof ghost>('ghost/'+race.sim.kind).then(row=>{if(active) set(row)}).catch(()=>{})
    return ()=>{active=false}
  },[race])
  if(!ghost) return null
  const i=Math.min(ghost.scores.length-1,Math.floor(race.sim.tick/60))
  return <span className="mode-tag">@{ghost.handle} · {format(ghost.scores[i])}</span>
}

function Rival({race}:{race:Session}) {
  const [rival,show]=useState<{score:number|null;verified:boolean}>()
  useEffect(()=>{
    let active=true
    let timer:number
    async function poll(){
      if (!active || race.phase==='results'||race.phase==='ending') return
      if (race.phase==='playing' && !document.hidden) {
        try {
          const result=await api<{score:number|null;verified:boolean}>('live',{id:race.id,score:race.sim.score})
          if(active) show(result)
          if(result.verified) return
        } catch { if(active) show(undefined) }
      }
      if(active) timer=window.setTimeout(poll,3000)
    }
    void poll()
    return ()=>{active=false;clearTimeout(timer)}
  },[race])
  if(rival?.score!=null) return <>{rival.verified?'Beat ':'Live rival '}{format(rival.score)}</>
  return <>{race.mode.type==='duel' && race.mode.target!==null?'Beat '+format(race.mode.target):'Duel'}</>
}

export function Arena(props: Props) {
  const { session: race, blocked, retry, board } = props
  const f = race.sim
  const [, refresh] = useReducer(v => v + 1, 0)
  useEffect(() => {
    race.refresh = refresh
    return () => { race.refresh = () => {} }
  }, [race])

  useEffect(() => {
    const directions: Record<string, -1 | 1> = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }
    function down(e: KeyboardEvent) {
      if (blocked || e.ctrlKey || e.metaKey || e.altKey) return
      const key = e.code, dir = directions[key]
      const button = (e.target as HTMLElement).closest('button')
      if ((key === 'Enter' || key === 'Space') && (button?.matches(':focus-visible') || e.target instanceof HTMLAnchorElement)) return
      if (!dir && !['Space','Escape','Enter','KeyP','KeyW','ArrowUp','ArrowDown','KeyF','KeyJ','KeyK'].includes(key)) return
      e.preventDefault()
      if (e.repeat && !((f.kind === 'reef' || f.kind === 'hoops') && key.startsWith('Arrow'))) return
      if (race.phase === 'results') {
        if (key === 'Space' || key === 'Enter') {
          if (race.mode.type === 'duel') board()
          else retry()
        }
      } else if (race.phase === 'paused') {
        if (['KeyP','Escape','Space','Enter'].includes(key)) race.resume()
      } else if (key === 'Escape' || key === 'KeyP') race.pause()
      else if (f.kind !== 'nova') gameKey(race, key)
      else if (dir) race.action(dir, true)
      else if (['Space','ArrowUp','KeyW'].includes(key)) race.action(2)
    }
    function up(e: KeyboardEvent) {
      if (directions[e.code]) race.release(directions[e.code])
    }
    const pause = () => race.pause()
    const visibility = () => { if (document.hidden) race.pause() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [race, f, blocked, retry, board])

  const seconds = race.seconds
  const paused = race.phase === 'paused', result = race.phase === 'results'
  if (props.simple && (result || paused)) return <div className={`mk-card ${result ? 'over' : ''} ${f.cleared ? 'won' : ''}`}><div>
    <small>{games[f.kind].name}</small>
    <h1>{paused ? 'Paused' : f.cleared ? 'Cleared!' : 'Round over'}</h1>
    {result && <>
      <strong className="mk-total">{format(f.score)}</strong>
      <p className="mk-best">{f.score > race.best ? <><Trophy/>New personal best</> : <>Best {format(race.best)}</>}</p>
    </>}
    <button className="mk-go" onClick={paused ? () => race.resume() : retry}>{paused ? <><PlayIcon/>Resume</> : <><RotateCcw/>Play again</>}</button>
    {result ? props.actions : <button className="mk-quiet" onClick={retry}><RotateCcw/>Restart</button>}
    <button className="mk-quiet" onClick={props.home}>Back to games</button>
  </div></div>
  if (result || paused) return <EndCard {...props} />
  return <section className={`hud ${f.kind === 'nova' && f.boost ? 'boosting' : ''}`}
    data-sector={f.kind === 'nova' ? f.sector : undefined} aria-label={`${games[f.kind].name} controls`}>
    {f.kind === 'nova' ? <FlightControls race={race} f={f}/> : <Playfield session={race} game={f}/>}
    {!!race.damage && <div className="damage" style={{ opacity: race.damage * 1.68 }} />}
    <div className="telemetry">
      {!props.simple && race.mode.type==='solo' && <Ghost race={race}/>}
      {race.mode.type !== 'solo' && <span className="mode-tag">
        {race.mode.type === 'preview' ? 'Playtest' : race.mode.type === 'cup' ? 'Weekly Cup'
          : race.mode.type === 'duel' ? <Rival race={race}/> : race.mode.remix.title}
      </span>}
      {f.kind === 'nova' ? <div className="instruments">
        <div className="hull" aria-label={`${f.hull} hull remaining`}><Shield />
          {[1, 2, 3].map(i => <i key={i} className={f.hull >= i ? 'live' : ''} />)}
        </div>
        <div className="speed"><b>{Math.round(f.speed * 2.16)}</b> KM/H</div>
      </div> : <Status game={f}/>}
      <div className="points">
        <div className="clock"><Clock3/>{Math.floor(seconds/60)}:{String(seconds % 60).padStart(2,'0')}</div>
        <strong>{String(f.score).padStart(6,'0')}</strong>
        {(f.kind === 'nova' || f.combo > 1) && <span className={f.combo > 1 ? 'combo hot' : 'combo'}>{f.combo}x</span>}
      </div>
      <div className="hud-right">
        {!props.simple && <span key={f.shards}><Crystal/>{f.shards}</span>}
        <button className="glass square" onClick={() => race.pause()} aria-label="Pause"><Pause fill="currentColor" /></button>
      </div>
    </div>
    {race.phase === 'countdown' ? <div className="countdown">
      <strong key={race.counter}>{race.counter}</strong>
      {f.kind === 'nova' ? <>
        <span className="hint wide">A / D or arrow keys to steer &middot; Space to boost</span>
        <span className="hint narrow">Tap either side or swipe to steer</span>
      </> : <span className="hint">Catch the beat</span>}
    </div> : race.flash && <b className="flash" key={race.flash}>{race.flash}</b>}
  </section>
}

function FlightControls({ race, f }: { race: Session; f: Flight }) {
  const swipe = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const ready = f.charge >= 100
  const steer = (dir: -1 | 1) => ({
    onPointerDown: (e: UIEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      race.action(dir, true)
    },
    onLostPointerCapture: () => race.release(dir),
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) race.action(dir) },
  })
  return <>
    <div className="steer-zone" onPointerDown={e => {
      e.currentTarget.setPointerCapture(e.pointerId)
      swipe.current = { x: e.clientX, y: e.clientY, moved: false }
    }} onPointerMove={e => {
      const touch = swipe.current
      if (touch && Math.abs(e.clientX - touch.x) > Math.max(Math.min(58, innerWidth * .1), Math.abs(e.clientY - touch.y))) {
        race.action(e.clientX < touch.x ? -1 : 1)
        touch.moved = true
        touch.x = e.clientX
        touch.y = e.clientY
      }
    }} onPointerUp={e => {
      if (swipe.current && !swipe.current.moved && Math.abs(e.clientY - swipe.current.y) < 40) {
        race.action(e.clientX < innerWidth / 2 ? -1 : 1)
      }
      swipe.current = null
    }} onLostPointerCapture={() => { swipe.current = null }} />
    <div className="steering">
      <button aria-label="Steer left" className="glass arrow" {...steer(-1)}><ArrowLeft /></button>
      <button className={`boost ${ready ? 'ready' : ''}`} disabled={!ready} onClick={() => race.action(2)}>
        <i style={{ width: `${f.boost ? f.boost * 100 / BOOST_TICKS : f.charge}%` }} />
        <span><Zap fill="currentColor" />{f.boost ? 'Overdrive' : 'Boost'}{!f.boost && <kbd>Space</kbd>}</span>
      </button>
      <button aria-label="Steer right" className="glass arrow" {...steer(1)}><ArrowRight /></button>
    </div>
  </>
}
