import { useEffect, useState } from 'react'
import { Clock3, Crown, Medal, RefreshCw, Ticket, Trophy } from 'lucide-react'
import { podium, rewardAmount, type Cup, type Rewards, type Tournaments } from '../../shared/api.ts'
import { games } from '../../shared/catalog.ts'
import { TICKET_SCORE } from '../../shared/tape.ts'
import { BoardNotice, GameArt, RankedPilot, useBoard } from './Arcade.tsx'
import { PlayIcon } from './Lobby.tsx'
import { format, type OpenPanel } from './profile.ts'
import type { Launch } from './session.ts'
import './cup.css'

const pool = podium.reduce<number>((total, n) => total+n, 0)

function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms/1000))
  const time = [Math.floor(s/3600)%24, Math.floor(s/60)%60, s%60]
  return `${Math.floor(s/86400)}d ${time.map(n => String(n).padStart(2,'0')).join(':')}`
}

function Standings({ cup, open }: { cup: Cup; open: OpenPanel }) {
  const { leaders, mine, players } = cup
  const rows = mine && mine.place > 10 ? [...leaders,mine] : leaders
  return <>
    <div className="section-title"><Trophy/>Standings <small>{format(players)} {players === 1 ? 'pilot' : 'pilots'}</small></div>
    {rows.length ? <ol className="rankings cup-scores">
      {rows.map(r => <li key={r.place} className={r.me ? 'me' : ''}>
        <i>#{r.place}</i>
        {r.place <= podium.length && r.score >= TICKET_SCORE && <Medal/>}
        <RankedPilot row={r} open={open}/><b>{format(r.score)}</b>
      </li>)}
    </ol> : <p className="note">No verified entries yet.</p>}
  </>
}

interface Props {
  launch: Launch
  status: Rewards | null
  open: OpenPanel
}

export function CupPanel({ launch, status, open }: Props) {
  const board = useBoard<Tournaments>('cup', 30_000)
  const [past, showPast] = useState(false)
  const [elapsed, setTime] = useState(0)
  const data = board.data
  useEffect(() => {
    if (!data) return
    const loaded = performance.now()
    setTime(0)
    const timer = window.setInterval(() => setTime(performance.now()-loaded), 1000)
    return () => clearInterval(timer)
  }, [data])
  if (!data) return <BoardNotice {...board}/>
  const { current, previous } = data
  const cup = past && previous ? previous : current
  const remaining = current.ends-data.now-elapsed
  const offline = status && Object.values(status.availability).every(a => a === 'offline')
  return <>
    {previous && <div className="segment">
      <button aria-pressed={!past} onClick={() => showPast(false)}>This week</button>
      <button aria-pressed={past} onClick={() => showPast(true)}>Last results</button>
    </div>}
    <GameArt game={cup.game}>
      <div className="poster-info">
        <span className="eyebrow"><Crown/>{past ? 'Final results' : 'Free entry'}</span>
        <h3>{games[cup.game].name}</h3>
        <p className="cup-clock"><Clock3/>{past ? `Ended ${new Date(cup.ends).toISOString().slice(0,10)}` : countdown(remaining)}</p>
        <p>{cup.mine ? `Your rank #${cup.mine.place} / ${format(cup.mine.score)} pts` : 'One course for everyone'}</p>
      </div>
    </GameArt>
    {!past && (remaining > 0
      ? <button className="primary enter-cup" onClick={() => launch(cup.game, { type: 'cup', week: cup.week })}>
        <PlayIcon/>{cup.mine ? 'Try again' : 'Enter cup'}
      </button>
      : <button className="primary enter-cup" onClick={board.reload}><RefreshCw/>Load new cup</button>)}
    <div className="pool">
      <div className="line">
        <span className="eyebrow">Testnet prize pool</span>
        <span className="prize-split">{podium.map((units,i) => <b key={units}>#{i+1} <em>{units}x</em></b>)}</span>
      </div>
      <strong>{rewardAmount('base',pool)} ETH <small>or</small> {rewardAmount('solana',pool)} SOL</strong>
      <p>Up to six ticket units. Winners choose Base Sepolia or Solana Devnet.{offline && ' Transfers are paused.'}</p>
    </div>
    {status?.prize && <button className="secondary" onClick={() => open('rewards')}><Ticket/>View your {status.prize.units}x prize</button>}
    <p className="note">Top three scores of {format(TICKET_SCORE)}+ win on Monday at 00:00 UTC. Only your best counts. Earlier scores win ties. Cup entries compete for prizes instead of regular tickets.</p>
    {board.error && <BoardNotice {...board}/>}
    <Standings cup={cup} open={open}/>
  </>
}
