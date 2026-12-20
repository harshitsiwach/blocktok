import { useId } from 'react'
import { Blocks, Bookmark, ChevronLeft, ChevronRight, Compass, Crown, Gift, Gamepad2, House, LockKeyhole, Pencil, Plus, Settings,
  Sparkles, Target, Trophy, UsersRound, Volume2, VolumeX, Wallet } from 'lucide-react'
import { games, type GameId } from '../../shared/catalog.ts'
import { missions } from '../../shared/progress.ts'
import { format, level, type Panel, type Profile } from './profile.ts'
import { ships } from './scene/craft.ts'

export function Brand() {
  return <span className="blocktok"><img src="/blocktok.svg" alt="" draggable={false}/>Block<span>Tok</span></span>
}

export function Crystal() {
  return <img className="crystal" src="/crystal.svg" alt="crystals" draggable={false} />
}

export function PlayIcon() {
  return <svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
    <path d="M5 5.1C5 2.8 7.4 1.7 9.4 2.8L28 13.6C29.8 14.7 29.8 17.3 28 18.4L9.4 29.2C7.4 30.3 5 29.2 5 26.9Z"/>
  </svg>
}

export function Favorite({ profile, game, toggle }: { profile: Profile; game: GameId; toggle: (id: GameId) => void }) {
  const liked = profile.favorites.includes(game)
  return <button className="favorite" aria-pressed={liked} onClick={() => toggle(game)}
    aria-label={`Favorite ${games[game].name}`} aria-description="Private bookmark"
    title={liked ? 'Remove bookmark' : 'Save to bookmarks'}>
    <Bookmark fill={liked ? 'currentColor' : 'none'}/>
  </button>
}

interface ChromeProps {
  profile: Profile
  color?: number
  wallet: string
  reward: boolean
  open: (panel: Panel) => void
  home: () => void
  mute: () => void
}

export function Chrome({ profile: p, color, wallet, reward, open, mute, home }: ChromeProps) {
  const missionReady = missions.some((m, i) => p.daily[m.key] >= m.goal && !p.daily.claimed.includes(i))
  return <>
    <header className="top">
      <button className="glass square exit-play" onClick={home} title="Back to Home" aria-label="Home"><House/></button>
      <button className="pilot" onClick={() => open('profile')} aria-label="Pilot profile">
        <img src="/pilot.svg" data-color={color} alt="" />
        <span className="pilot-info">
          <span className="pilot-name"><span>{p.name}</span><Pencil size={13} /></span>
          <span className="level">LVL {level(p.xp)}<i><b style={{ width: `${p.xp % 1000 / 10}%` }} /></i></span>
        </span>
      </button>
      <nav className="arcade-dock" aria-label="BlockTok">
        <button className="pick-link" onClick={() => open('picks')}><Sparkles/>For you</button>
        <button className="explore-link" onClick={() => open('discover')}><Compass/>Discover</button>
        <button className="duel-link" onClick={() => open('duels')}><UsersRound/>Duels</button>
        <button className="cup-link" onClick={() => open('cup')} aria-label="Weekly Cup">
          <Crown/><span className="long-label">Weekly Cup</span><span className="short-label">Cup</span>
        </button>
        <button className="studio-link" onClick={() => open('studio')}><Blocks/>Studio</button>
        <button className="mobile-only" onClick={() => open('rewards')}><Gift/>Rewards{reward && <i className="dot"/>}</button>
      </nav>
      <div className="tools">
        <button className="glass balance" onClick={() => open('missions')} title="Earn crystals">
          <Crystal />{format(p.shards)}<Plus strokeWidth={3} />{missionReady && <i className="dot mobile-only"/>}
        </button>
        <button className="glass square mobile-only" aria-label="Leaderboard" onClick={() => open('leaderboard')}><Trophy/></button>
        <button className="glass connect" onClick={() => open(wallet ? 'rewards' : 'wallet')} aria-label={wallet || 'Connect wallet'}>
          <Wallet /><span>{wallet || 'Connect Wallet'}</span>
        </button>
        <button className="glass square sound" aria-label={p.sound ? 'Mute' : 'Unmute'} onClick={mute}>
          {p.sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button className="glass square" aria-label="Settings" onClick={() => open('settings')}><Settings /></button>
      </div>
    </header>

    <nav className="shortcuts" aria-label="Game menu">
      <button className="glass" onClick={() => open('missions')}><Target/>Missions{missionReady && <i className="dot" />}</button>
      <button className="glass" onClick={() => open('leaderboard')}><Trophy/>Leaderboard</button>
      <button className="glass" onClick={() => open('rewards')}><Gift/>Rewards{reward && <i className="dot" />}</button>
    </nav>
  </>
}

interface CoverProps {
  profile: Profile
  game: GameId
  ship: number
  resume: boolean
  position: number
  toggle: (id: GameId) => void
  best: number
  open: (panel: Panel) => void
  cycle: (direction: number) => void
  play: () => void
}

export function Wordmark({ game }: { game: GameId }) {
  const id = useId()
  if (game === 'nova') return <img src="/nova-rush.svg" alt="Nova Rush" draggable={false} />
  const name = games[game].name
  return <svg role="img" aria-label={name} className="wordmark" viewBox="0 0 600 295">
    <defs>
      <linearGradient id={`${id}-top`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0.35" stopColor="#fff"/><stop offset="1" stopColor="var(--logo-top)"/>
      </linearGradient>
      <linearGradient id={`${id}-base`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="var(--logo-mid)"/><stop offset="1" stopColor="var(--logo-bottom)"/>
      </linearGradient>
    </defs>
    {name.toUpperCase().split(' ').map((word, i) => {
      const width = game === 'stack' && !i ? 385 : game === 'reef' && i ? 452 : 503
      return <g key={word} transform={`translate(${300 - width/2},${133 + i*126})`}>
        {[12, 5, 0].map(y => <text key={y} y={y} textLength={width} lengthAdjust="spacingAndGlyphs"
          strokeLinejoin="round" strokeWidth={y ? 19 : 2} stroke={y ? 'var(--logo-shadow)' : 'none'}
          fill={y ? 'var(--logo-shadow)' : `url(#${id}-${i ? 'base' : 'top'})`}>{word}</text>)}
      </g>
    })}
  </svg>
}

export function Cover({ profile: p, game, ship, resume, best, open, cycle, play, position, toggle }: CoverProps) {
  const current = ships[ship]
  const locked = game === 'nova' && !resume && !p.owned.includes(ship)
  return <div className="lobby">
    {game !== 'nova' && <img className="hero-art" src={`/arcade/${game}-hero.webp`} alt="" draggable={false}/>}
    <section className="launch">
      <div className="edition"><Brand/><b>0{position}</b> / 05 <i/>{games[game].genre}
        <Favorite profile={p} game={game} toggle={toggle}/>
      </div>
      <h1><Wordmark game={game}/></h1>
      <div className="launch-actions">
        <button className="launch-button" onClick={locked ? () => open('hangar') : play}>
          <span>{locked ? <><LockKeyhole/>Unlock ship</> : <><PlayIcon/>{resume ? 'Resume' : 'Play now'}</>}</span>
        </button>
        <button className="how" onClick={() => open('controls')}><Gamepad2 />How to play</button>
      </div>
    </section>
    {game === 'nova' ? <section className="carousel" aria-label="Choose ship">
      <button className="glass square" aria-label="Previous ship" onClick={() => cycle(-1)}><ChevronLeft/></button>
      <button className="ship-title" onClick={() => open('hangar')} aria-label={`Ship hangar: ${current.name}`}>
        <strong>{locked && <LockKeyhole/>}{current.name}</strong>
        <span>{ships.map((s, i) => <i className={i === ship ? 'selected' : ''} key={s.name}/>)}</span>
      </button>
      <button className="glass square" aria-label="Next ship" onClick={() => cycle(1)}><ChevronRight/></button>
    </section> : <button className="carousel record" onClick={() => open('leaderboard')}>
      <Trophy/> Personal best <strong>{format(best)}</strong>
    </button>}
  </div>
}
