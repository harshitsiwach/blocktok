import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronRight, Cross, Crown, Expand, LockKeyhole, Maximize,
  Medal, Minimize, Music, Rocket, Sparkles, Target, Trophy, Volume2, X, Zap } from 'lucide-react'
import type { Ranking } from '../../shared/api.ts'
import { games, type GameId } from '../../shared/catalog.ts'
import { missions, type ProgressAction } from '../../shared/progress.ts'
import { TICKET_SCORE } from '../../shared/tape.ts'
import { api } from './api.ts'
import { RankedPilot } from './Arcade.tsx'
import { Crystal, PlayIcon } from './Lobby.tsx'
import { format, panels, type OpenPanel, type Panel, type Profile } from './profile.ts'
import { ships } from './scene/craft.ts'
import './menus.css'
import { installApp, usePreference } from './options.ts'

interface Props {
  panel: Panel
  game: GameId
  p: Profile
  ship: number
  update: (p: Profile) => void
  change: (action: ProgressAction) => void
  open: OpenPanel
  play: () => void
  children?: ReactNode
}

function Leaderboard({ game, p, open }: Props) {
  const [filter,scope]=useState('global')
  const friends=filter==='friends'
  const [leaders, set] = useState<Ranking[] | null>(null)
  const [error, failed] = useState(false)
  useEffect(() => {
    let active=true
    failed(false)
    set(null)
    api<Ranking[]>(`leaderboard?game=${game}&scope=${filter}`)
      .then(rows=>{if(active) set(rows)}).catch(()=>{if(active) failed(true)})
    return ()=>{active=false}
  }, [game,filter])
  return <>
    <div className="segment">
      <button aria-pressed={filter==='global'} onClick={()=>scope('global')}>Global</button>
      <button aria-pressed={friends} onClick={()=>scope('friends')}>Friends</button>
      <button aria-pressed={filter==='country'} onClick={()=>scope('country')}>Country</button>
    </div>
    {filter==='country' && error && <p className="note">Sign in and set a country code in Profile → Club.</p>}
    {friends && error && <button className="secondary" onClick={()=>open('auth','login')}>Sign in to compare with friends</button>}
    <p className="sub"><strong>{games[game].name}</strong> &middot; {error ? 'Your personal best on this device.' : 'Top 10 verified scores'}</p>
    {error ? <div className="row"><Medal />{p.name}<b>{format(p.bests[game])}</b></div>
      : !leaders ? <p role="status">Loading standings...</p>
        : !leaders.length ? <div className="empty"><Trophy/><p>No runs recorded yet.<br/>Finish a run to set the first score.</p></div>
          : <ol className="rankings">
            {leaders.map((row, i) => <li key={i} className={row.me ? 'me' : ''}>
              <i>{i === 0 ? <Crown/> : String(i+1).padStart(2,'0')}</i>
              <RankedPilot row={row} open={open}/><b>{format(row.score)}</b>
            </li>)}
          </ol>}
  </>
}

function Missions({ p, change }: Props) {
  const { daily } = p
  return <>
    <p className="sub"><strong>{p.streak||0} day streak</strong> · Finish a round each day to keep it going. Earn crystals for new ships. Missions reset at midnight UTC.</p>
    <div className="list">
      {missions.map(({ key, title, goal, reward, detail }, i) => {
        const progress = Math.min(daily[key], goal)
        const done = daily.claimed.includes(i)
        return <div className="mission" key={key}>
          <div className="line"><strong>{title}</strong>
            {done ? <span className="mint"><Check/>Claimed</span> : <span className="money"><Crystal/>+{reward}</span>}
          </div>
          <p>{detail}</p>
          {progress === goal && !done
            ? <button className="primary small" onClick={() => change({ type: 'collect', mission: i })}>Collect <Crystal />{reward}</button>
            : <div className="progress"><i><b style={{ width: `${progress * 100 / goal}%` }} /></i>{format(progress)} / {format(goal)}</div>}
        </div>
      })}
    </div>
  </>
}

function Hangar({ p, ship: preview, change, open }: Props) {
  const [ship, select] = useState(preview)
  const item = ships[ship], owned = p.owned.includes(ship)
  function equip() {
    if (!owned && p.shards < item.cost) return
    change({ type: 'equip', ship })
    open(null)
  }
  return <>
    <p className="sub">All ships fly at the same speed. Unlock new liveries with crystals earned in play.</p>
    <div className="line"><span>Balance</span><span className="money"><Crystal/>{format(p.shards)}</span></div>
    <div className="list">
      {ships.map((s, i) => <button key={s.name} onClick={() => select(i)} className={`row ${ship === i ? 'chosen' : ''}`}>
        <Rocket style={{ color: `#${s.trim.toString(16).padStart(6,'0')}` }}/>{s.name}
        <b className="money">{p.owned.includes(i)
          ? p.ship === i ? <><Check/>Equipped</> : 'Owned' : <><Crystal/>{s.cost}</>}</b>
      </button>)}
    </div>
    {owned ? <button className="primary" onClick={equip}>{ship === p.ship ? 'Done' : `Equip ${item.name}`}</button>
      : p.shards < item.cost
        ? <button className="secondary" onClick={() => open('missions')}><LockKeyhole/>{item.cost - p.shards} more crystals needed<ChevronRight/></button>
        : <button className="primary" onClick={equip}>Unlock for <Crystal/>{item.cost}</button>}
  </>
}

function Settings({ p, update, open }: Props) {
  const [ghost,compare]=usePreference('ghost')
  const [auto,toggle]=usePreference('auto')
  const [instructions,show]=useState(false)
  const [full, setFull] = useState(!!document.fullscreenElement)
  const [problem, warn] = useState(false)
  useEffect(() => {
    const onFull = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFull)
    return () => document.removeEventListener('fullscreenchange', onFull)
  }, [])
  return <>
    <div className="list">
      {([['sound', Volume2, 'Game audio'], ['music', Music, 'Music'], ['motion', Sparkles, 'Camera motion']] as const)
        .map(([key, Icon, title]) => <button key={key} className="row" role="switch" aria-checked={p[key]}
          onClick={() => update({ ...p, [key]: !p[key] })}><Icon/>{title}<i className="toggle"/></button>)}
      <button className="row" role="switch" aria-checked={auto} onClick={toggle}><Rocket/>Play on swipe<i className="toggle"/></button>
      <button className="row" role="switch" aria-checked={ghost} onClick={compare}><Trophy/>Friend score ghost<i className="toggle"/></button>
      {document.fullscreenEnabled && <button className="row" onClick={() => {
        const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
        request.catch(() => warn(true))
      }}>{full ? <Minimize/> : <Maximize/>}{full ? 'Exit fullscreen' : 'Fullscreen'}<ChevronRight/></button>}
    </div>
    <button className="secondary" onClick={async()=>show(!await installApp())}>Install BlockTok</button>
    {instructions && <p className="note">On the HTTPS production site, use Install app or Share → Add to Home Screen if available.</p>}
    {problem && <p className="note">Fullscreen is unavailable in this browser.</p>}
    <button className="secondary" onClick={() => open('controls')}>How to play<ChevronRight/></button>
  </>
}

const instructions = {
  stack: [
    'Build 30 floors before time runs out. The next block slides in from a different direction each turn.',
    'Tap anywhere or press Space when the block lines up with the roof.',
    'Overhangs fall away. Miss the roof entirely and your run ends.',
    'Land three perfect drops in a row to restore some of the roof.',
  ],
  reef: [
    'Reach 5,000 points in 24 moves. Find groups before the reef refills.',
    'Tap two or more matching creatures touching horizontally or vertically. Or move with the arrow keys and press Space.',
    'A single creature costs a move and breaks your combo. Pop groups quickly to build up to 5x.',
    'Pop six or more together to clear every creature of that color.',
  ],
  beat: [
    'Survive the full track. Follow the lights even with the sound off.',
    'Tap a pad or press D, F, J or K as each note crosses the line.',
    'Miss a note or hit the wrong pad and you lose a heart. Keep at least one to finish.',
    'Hit 12 notes in a row to recover a heart. Perfect timing earns crystals.',
  ],
  hoops: [
    'Make 10 baskets in 18 shots before time runs out.',
    'Drag the ball sideways to aim, then release. Or use the arrow keys and Space.',
    'The rim starts moving after two baskets. Aim for where it will be when the ball lands.',
    'A clean swish earns extra points. Keep the streak alive to multiply your score.',
  ],
}

function Controls({ game, play }: Props) {
  const [goal, controls, challenge, bonus] = game === 'nova' ? [] : instructions[game]
  return <>
    <p className="sub"><strong>{games[game].name}</strong> &middot; {games[game].seconds}s<br/>
      {goal || 'Survive three sectors. You have three hull points and one shot at the finish line.'}</p>
    {game === 'nova' ? <div className="guide">
      <p><Expand/><span><b>Steer</b> with A / D or the arrow keys. On touch, swipe or tap either side. Press Esc to pause.</span></p>
      <p><Crystal/><span><b>Follow the crystals.</b> Chain pickups for up to 5x points. Collect 10 to charge your boost.</span></p>
      <p><Target/><span><b>Dodge red meteors.</b> A hit costs one hull point and breaks your combo.</span></p>
      <p><Zap/><span><b>Press Space or tap Boost</b> for a burst of speed, double crystal points and meteor-smashing invincibility.</span></p>
      <p><Cross/><span><b>Green repairs</b> restore one hull point. Finish the route for a 2,000-point bonus.</span></p>
    </div> : <div className="guide">
      <p><Expand/><span>{controls}</span></p>
      <p><Target/><span>{challenge}</span></p>
      <p><Zap/><span>{bonus}</span></p>
    </div>}
    <p className="sub">Swipe vertically or use Page Up / Down to switch games. Your run pauses until you return.</p>
    <p className="sub">A verified score of {format(TICKET_SCORE)}+ earns a testnet ticket. No wallet needed to play.</p>
    <button className="primary" onClick={play}><PlayIcon/>Play now</button>
  </>
}

export function Menus(props: Props) {
  const { panel, open } = props
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog className={`sheet panel-${panel}`} ref={dialog} aria-labelledby="panel-name"
    onCancel={e => { e.preventDefault(); open(null) }}
    onClick={e => {
      if (e.target !== e.currentTarget) return
      const { left, top, right, bottom } = e.currentTarget.getBoundingClientRect()
      if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) open(null)
    }}>
    <header>
      <h2 id="panel-name">{panels[panel]}</h2>
      <button aria-label="Close" onClick={() => open(null)}><X/></button>
    </header>
    {panel === 'leaderboard' && <Leaderboard {...props}/>}
    {panel === 'missions' && <Missions {...props}/>}
    {panel === 'settings' && <Settings {...props}/>}
    {panel === 'hangar' && <Hangar {...props}/>}
    {panel === 'controls' && <Controls {...props}/>}
    {props.children}
  </dialog>
}
