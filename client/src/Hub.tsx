import { Activity, useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { Blocks, ChevronDown, ChevronRight, Compass, Gamepad2, Globe2, House, KeyRound, Medal,
  Pencil, Plus, Search, Settings, Swords, Target, Trophy, UserRound, UserRoundPlus, Wallet } from 'lucide-react'
import type { Player, PublicPilot } from '../../shared/api.ts'
import { gameIds, games, isGame, type GameId } from '../../shared/catalog.ts'
import { missions } from '../../shared/progress.ts'
import { GameArt, useBoard } from './Arcade.tsx'
import { Discover } from './Discover.tsx'
import { Home, RightRail } from './Home.tsx'
import { Brand, Crystal, PlayIcon } from './Lobby.tsx'
import { format, level, type OpenPanel, type Profile } from './profile.ts'
import { RewardsPanel, type useRewards } from './Rewards.tsx'
import type { Launch } from './session.ts'
import type { useSocialFeed } from './Social.tsx'
import './hub.css'
import { InboxButton, Recovery, type NetworkState } from './Network.tsx'

export type Page = 'home' | 'discover' | 'play' | 'wallet' | 'profile'
type Navigate = (page: Page, game?: GameId) => void

export function currentPage(): Page {
  const hash = location.hash.slice(1)
  if (isGame(hash) || hash === 'play') return 'play'
  return hash === 'wallet' || hash === 'profile' || hash === 'discover' ? hash : 'home'
}

export interface HubProps {
  network: NetworkState
  page: Page
  navigate: Navigate
  open: OpenPanel
  game: GameId
  launch: Launch
  profile: Profile
  player: Player | null
  paused: GameId[]
  toggle: (game: GameId) => void
  account: ReturnType<typeof useRewards>
  feed: ReturnType<typeof useSocialFeed>
  homeView: RefObject<{ top: number; following: boolean }>
}

function PlayMark() {
  return <svg className="play-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 2h10M4 5.5h16"/>
    <rect x="2" y="9" width="20" height="13" rx="3.5"/>
    <path d="m10 12.5 5 3-5 3z" fill="currentColor" strokeWidth="1.2"/>
  </svg>
}

const sections = [
  ['home','Home',House], ['discover','Discover',Compass], ['play','Play',PlayMark],
  ['wallet','Wallet',Wallet], ['profile','Profile',UserRound],
] as const

function Navigation({ page, navigate, open, profile, account }: HubProps) {
  const reward = !!account.status?.tickets && !account.status.claimedToday
  const ready = missions.some((m,i) => profile.daily[m.key] >= m.goal && !profile.daily.claimed.includes(i))
  return <aside className="left-rail">
    <nav aria-label="Main navigation" className="hub-links">
      {sections.map(([key,label,Icon]) => <button key={key} aria-current={page === key ? 'page' : undefined}
        className={`nav-${key}`} onClick={() => navigate(key)} title={key === 'play' ? 'Swipe through games' : label}>
        <span><Icon/>{key === 'wallet' && reward && <i/>}</span>{label}
      </button>)}
    </nav>
    <nav aria-label="Arcade" className="hub-extras">
      <h3>Arcade</h3>
      <button onClick={() => open('leaderboard')}><Trophy/>Leaderboard</button>
      <button onClick={() => open('duels')}><Swords/>Duels</button>
      <button onClick={() => open('missions')}><Target/>Daily missions{ready && <i/>}</button>
      <button className="create-game" onClick={() => open('studio','edit')}><Plus/>Create game</button>
    </nav>
  </aside>
}

function Header({ network, page, navigate, open, profile, player }: HubProps) {
  function search() {
    if (page === 'discover') document.querySelector<HTMLInputElement>('.hub-page input[type=search]')?.focus()
    else navigate('discover')
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') ||
        (e.target as Element).closest('input,textarea')) return
      e.preventDefault()
      search()
    }
    window.addEventListener('keydown',key)
    return () => window.removeEventListener('keydown',key)
  })
  return <header className="hub-header">
    <div className="hub-width">
      <button className="hub-brand" onClick={() => navigate('home')} aria-label="BlockTok home"><Brand/></button>
      <button className="hub-search" onClick={search} aria-label="Find games and players">
        <Search/><span>Search games and players</span><kbd>/</kbd>
      </button>
      <div className="hub-tools">
        <button className="hub-crystals" onClick={() => open('missions')} title="Earn crystals">
          <Crystal/>{format(profile.shards)}<Plus/>
        </button>
        {player && <InboxButton state={network} open={open}/>}
        <button className="header-settings" onClick={() => open('settings')} title="Settings" aria-label="Settings"><Settings/></button>
        <button className="header-create" onClick={() => open('studio','edit')} title="Create game" aria-label="Create game"><Plus/></button>
        <button className="header-account" onClick={() => open('profile')} aria-label="Pilot profile">
          <img src="/pilot.svg" data-color={player?.color} alt=""/>
          <span>{profile.name}<small>Level {level(profile.xp)}</small></span><ChevronDown/>
        </button>
      </div>
    </div>
  </header>
}

export function GameOptions({ game, open, navigate }: Pick<HubProps,'game'|'open'|'navigate'>) {
  return <>
    <GameArt game={game}><div className="poster-info"><h3>{games[game].name}</h3>
      <p>{games[game].genre} &middot; {games[game].seconds}s</p></div></GameArt>
    <div className="list">
      <button className="row" onClick={() => navigate('play',game)}><PlayMark/>Open in Play<ChevronRight/></button>
      <button className="row" onClick={() => open('controls')}><Gamepad2/>How to play<ChevronRight/></button>
      <button className="row" onClick={() => open('leaderboard')}><Medal/>Leaderboard<ChevronRight/></button>
      <button className="row" onClick={() => open('duels')}><Swords/>Challenge a friend<ChevronRight/></button>
    </div>
  </>
}

function ProfileCounts({ handle, open, version }: { handle: string; open: OpenPanel; version: number }) {
  const { data } = useBoard<PublicPilot>(`players/${handle}`,0,version)
  if (!data) return null
  return <div className="profile-counts">
    <span><b>{format(data.followers)}</b> Followers</span>
    <button onClick={() => open('discover','follows')}><b>{format(data.following)}</b> Following</button>
    <button onClick={() => open('studio','mine')}><b>{format(data.published)}</b> Published</button>
  </div>
}

function ProfilePage({ player, profile: p, open, launch, paused, feed }: HubProps) {
  return <>
    <div className="page-heading"><h1>Profile</h1>
      <button onClick={() => open('settings')} aria-label="Profile settings"><Settings/></button>
    </div>
    <section className="hub-card">
      <div className="identity" style={{backgroundImage:'linear-gradient(90deg,#090b1bed,#12153377),url('+(p.recent[0] && p.recent[0]!=='nova'?'/arcade/'+p.recent[0]+'.webp':'/orbit.webp')+')',backgroundSize:'cover',backgroundPosition:'center'}}>
        <div className="identity-user">
          <img src="/pilot.svg" data-color={player?.color} alt=""/>
          <div><h2>{p.name}</h2><p>{player ? `@${player.handle}` : 'Guest on this device'}</p></div>
        </div>
        <button onClick={() => open('profile')}><Pencil/>Edit profile</button>
      </div>
      <div className="identity-body">
        <div className="badges">
          <button onClick={()=>open('missions')}>{p.streak||0} day streak</button>
          {p.runs>=1 && <span>First flight</span>}{p.wins>=10 && <span>10 wins</span>}
          {gameIds.every(g=>p.bests[g]>0) && <span>All-rounder</span>}
          {p.streak>=7 && <span>Week warrior</span>}
        </div>
        {player?.bio && <p className="public-bio">{player.bio}</p>}
        <div className="xp-track">
          <span>Level {level(p.xp)}</span><i><b style={{ width: `${p.xp%1000/10}%` }}/></i>{format(p.xp)} XP
        </div>
        {player ? <>
          <button className="secondary" onClick={()=>open('inbox')}>Friends &amp; activity</button>
          <button className="secondary" onClick={()=>open('club')}>Club · Squads, season pass &amp; frames</button>
          <Recovery signed/>
          <ProfileCounts handle={player.handle} open={open} version={feed.version}/>
          <button className="secondary" onClick={() => open('player',player.handle)}><Globe2/>View public profile</button>
        </> : <>
          <p className="note">Create a player account to follow creators and sync your progress. No wallet needed.</p>
          <div className="action-pair">
            <button className="secondary" onClick={() => open('auth','login')}><KeyRound/>Sign in</button>
            <button className="primary" onClick={() => open('auth','register')}><UserRoundPlus/>Create account</button>
          </div>
        </>}
      </div>
    </section>
    <section className="hub-card player-games">
      <div className="line"><h2>My games</h2><button onClick={() => open('studio','mine')}><Blocks/>Studio<ChevronRight/></button></div>
      <div className="pilot-stats">
        <span><b>{format(p.runs)}</b>Runs</span><span><b>{format(p.wins)}</b>Cleared</span>
        <span><b>{p.favorites.length}</b>Bookmarks</span>
      </div>
      {gameIds.toSorted((a,b) => Number(p.favorites.includes(b))-Number(p.favorites.includes(a))).map(id =>
        <button key={id} className="game-row" onClick={() => launch(id,{ type:'solo' })}>
          <GameArt game={id}/>
          <span>{games[id].name}<small>Best: {format(p.bests[id])}{p.favorites.includes(id) && ' / Bookmarked'}</small></span>
          {paused.includes(id) ? 'Resume' : <PlayIcon/>}
        </button>)}
    </section>
  </>
}

function WalletPage({ account, open, profile }: HubProps) {
  return <>
    <div className="page-heading"><h1>Wallet</h1><span>Testnet only</span></div>
    <section className="hub-card wallet-page">
      <button className="crystal-summary" onClick={() => open('missions')}>
        <Crystal/><span>In-game crystals<b>{format(profile.shards)}</b></span>
        <span>Daily missions<ChevronRight/></span>
      </button>
      <h2>Testnet rewards</h2>
      <RewardsPanel account={account} open={open}/>
    </section>
  </>
}

export function Hub(props: HubProps) {
  const { page, homeView, player, open, launch, navigate } = props
  const scroll = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    scroll.current!.scrollTop = page === 'home' ? homeView.current.top : 0
  },[page, homeView])
  return <div className="hub" ref={scroll} onScroll={e => {
    if (page === 'home') homeView.current.top = e.currentTarget.scrollTop
  }}>
    <Header {...props}/>
    <div className="hub-width hub-layout">
      <Navigation {...props} navigate={(next,id) => {
        if (next === page) scroll.current?.scrollTo(0,0)
        else navigate(next,id)
      }}/>
      <div className="hub-page">
        <Activity mode={page === 'home' ? 'visible' : 'hidden'}>
          <Home {...props}/>
        </Activity>
        {page === 'profile' && <ProfilePage {...props}/>}
        {page === 'wallet' && <WalletPage {...props}/>}
        {page === 'discover' && <>
          <div className="page-heading"><h1>Discover</h1></div>
          <section className="hub-card panel-discover">
            <Discover signedIn={!!player} initial="search" open={open} launch={launch} version={props.feed.version}/>
          </section>
        </>}
      </div>
      <RightRail {...props}/>
    </div>
  </div>
}
