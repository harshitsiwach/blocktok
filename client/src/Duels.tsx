import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, Clock3, Crown, RefreshCw, RotateCcw, UserRoundPlus, UsersRound } from 'lucide-react'
import type { Duel, DuelPlayer } from '../../shared/api.ts'
import { games, type GameId } from '../../shared/catalog.ts'
import { api } from './api.ts'
import { BoardNotice, CodeEntry, GameArt, GameStrip, ShareLink, useBoard } from './Arcade.tsx'
import { PlayIcon } from './Lobby.tsx'
import { format } from './profile.ts'
import type { Launch } from './session.ts'
import './duels.css'

function result(m: Duel) {
  if (m.winner === 'draw') return 'Draw'
  if (m.winner) return m[m.winner]?.me ? 'You won!' : `${m[m.winner]?.name} won`
  if (m.status === 'expired') return 'Expired'
  if (!m.host.me && !m.guest?.me) return m.guest ? 'Both seats taken' : 'You are invited'
  if ((m.host.me ? m.host : m.guest)?.score === null) return 'Your turn'
  return m.guest ? 'Waiting for a score' : 'Invite a rival'
}

function Side({ player, won }: { player: DuelPlayer | null; won: boolean }) {
  return <div className={won ? 'duelist winner' : 'duelist'}>
    {won ? <Crown/> : player ? <img src="/pilot.svg" alt=""/> : <UserRoundPlus/>}
    <b>{player ? player.me ? 'You' : player.name : 'Open seat'}</b>
    <strong>{player?.score == null ? player?.live==null?'--':'Live '+format(player.live) : format(player.score)}</strong>
  </div>
}

interface Props {
  initial: string
  game: GameId
  name: string
  launch: Launch
}

function ScoreReplay({duel}:{duel:Duel}) {
  const [time,seek]=useState(0)
  const [playing,play]=useState(false)
  const tracks=duel.tracks!
  const duration=Math.max(...tracks.map(t=>t.scores.length))-1
  const max=Math.max(1,...tracks.flatMap(t=>t.scores))
  useEffect(()=>{
    if(!playing) return
    if(time>=duration){play(false);return}
    const timer=setTimeout(()=>seek(time+1),250)
    return ()=>clearTimeout(timer)
  },[playing,time,duration])
  return <section className="score-replay">
    <button className="secondary" onClick={()=>{if(time===duration) seek(0);play(!playing)}}>
      {playing?'Pause replay':'Replay scores'} · 4×
    </button>
    {tracks.map(t=>{
      const score=t.scores[Math.min(time,t.scores.length-1)]
      return <div key={String(t.host)}><div className="line">{t.host?duel.host.name:duel.guest?.name}<b>{format(score)}</b></div>
        <progress max={max} value={score}/></div>
    })}
    <input type="range" aria-label="Replay second" min="0" max={duration} value={time} onChange={e=>{play(false);seek(+e.target.value)}}/>
  </section>
}

function Room({ code, view, launch, create, busy }: {
  code: string; view: (code: string) => void; launch: Launch; create: () => void; busy: boolean
}) {
  const board = useBoard<Duel>(`duels/${code}`, 6000)
  const m = board.data
  if (!m) return <>
    <button className="back" onClick={() => view('')}><ArrowLeft/>All duels</button>
    <BoardNotice {...board}/>
  </>
  const me = m.host.me ? m.host : m.guest?.me ? m.guest : null
  const rival = m.host.me ? m.guest : m.host
  const active = m.status === 'open' || m.status === 'playing'
  const canPlay = active && (me ? me.score === null : !m.guest)
  return <>
    <div className="line">
      <button className="back" onClick={() => view('')}><ArrowLeft/>All duels</button>
      <button className="back" onClick={board.reload}><RefreshCw/>Refresh</button>
    </div>
    <div className="match" style={{ backgroundImage: `url(${m.game === 'nova' ? '/orbit.webp' : `/arcade/${m.game}.webp`})` }}>
      <div className="eyebrow">{games[m.game].name} &middot; 1 vs 1</div>
      <h3 aria-live="polite">{result(m)}</h3>
      <div className="players">
        <Side player={m.host} won={m.winner === 'host'}/><i>VS</i><Side player={m.guest} won={m.winner === 'guest'}/>
      </div>
    </div>
    {active && <>
      <p className="duel-time"><Clock3/>Finish by {new Date(m.expires).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</p>
      {(!m.guest || me) && <p className="note">{!me ? 'Join to take the second seat. ' : ''}
        Same course, highest score wins. Your first verified result is final.</p>}
    </>}
    {canPlay && <button className="primary" onClick={() => launch(m.game, { type: 'duel', code, target: rival?.score ?? null })}>
      <PlayIcon/>{me ? 'Play duel' : 'Join and play'}
    </button>}
    {active && me && <ShareLink type="duel" game={m.game} code={m.code}/>}
    {m.tracks && <ScoreReplay duel={m}/>}
    {m.status === 'complete' && me && <button className="primary rematch" disabled={busy} onClick={create}>
      <RotateCcw/>Rematch
    </button>}
    {board.error && <BoardNotice {...board}/>}
  </>
}

function Matchmaking({game,view}:{game:GameId;view:(code:string)=>void}) {
  const [waiting,search]=useState(false)
  const [status,show]=useState('')
  useEffect(()=>{
    if (!waiting) return
    let active=true
    let timer:number
    async function poll(){
      try {
        const m=await api<{tier:string;rating:number;code:string|null}>('ranked',{game})
        if(!active) return
        if(m.code) return view(m.code)
        show(m.tier+' · '+m.rating+' pts · Looking for a rival…')
        timer=window.setTimeout(poll,4000)
      } catch(e){if(active){show((e as Error).message);search(false)}}
    }
    void poll()
    return ()=>{active=false;clearTimeout(timer);void api('ranked',{cancel:true}).catch(()=>{})}
  },[waiting,game])
  return <>
    <button className="secondary" onClick={()=>{show('');search(!waiting)}}>{waiting?'Cancel search':'Find ranked opponent'}</button>
    <p className="note" role="status">{status || 'Monthly ranks · Five-minute duels · +3 win, +1 draw, −1 loss. Both must finish.'}</p>
  </>
}

function Recent({ view }: { view: (code: string) => void }) {
  const board = useBoard<Duel[]>('duels')
  if (!board.data) return <BoardNotice {...board}/>
  if (!board.data.length) return null
  return <>
    <div className="section-title">My duels</div>
    <div className="board-list">{board.data.map(m => {
      const other = m.host.me ? m.guest : m.host
      return <button key={m.code} className="game-row" onClick={() => view(m.code)}>
        <GameArt game={m.game}/>
        <span>{other ? `vs ${other.name}` : games[m.game].name}<small>{result(m)} &middot; {m.code}</small></span>
        <ChevronRight/>
      </button>
    })}</div>
  </>
}

export function Duels({ game, initial, name, launch }: Props) {
  const [selected, choose] = useState(game)
  const [code, set] = useState(initial)
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  function view(next: string) {
    warn('')
    set(next)
  }
  async function create() {
    setBusy(true)
    try {
      const match = await api<{ code: string }>('duels', code ? { rematch: code, name } : { game: selected, name })
      view(match.code)
    } catch (e) { warn((e as Error).message) }
    finally { setBusy(false) }
  }
  return <>
    {error && <p role="alert" className="board-error">{error}</p>}
    {code ? <Room key={code} code={code} view={view} launch={launch} create={create} busy={busy}/> : <>
      <GameArt game={selected}>
        <div className="poster-info">
          <span className="eyebrow"><UsersRound/>Head to head</span>
          <h3>{games[selected].name}</h3>
          <p>Two players &middot; 24 hours</p>
        </div>
      </GameArt>
      <GameStrip game={selected} select={choose}/>
      <button className="primary" disabled={busy} onClick={create}><UserRoundPlus/>{busy ? 'Creating...' : 'Create duel'}</button>
      <p className="note">Share the invite and play in either order. You both get the same layout. No entry fee or wallet needed.</p>
      <Matchmaking game={selected} view={view}/>
      <CodeEntry type="duel" view={view}/>
      <Recent view={view}/>
    </>}
  </>
}
