import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Blocks, Check, ChevronDown, ChevronRight, Compass, Globe2, Heart, Medal,
  Pencil, Search, TrendingUp, UserRoundPlus, UsersRound } from 'lucide-react'
import type { Directory, Discovery, PublicPilot, Remix } from '../../shared/api.ts'
import { gameIds, games } from '../../shared/catalog.ts'
import { api } from './api.ts'
import { BoardNotice, GameArt, ShareLink, useBoard } from './Arcade.tsx'
import { PlayIcon } from './Lobby.tsx'
import { PilotBadge } from './Pilot.tsx'
import { format, type OpenPanel } from './profile.ts'
import type { Launch } from './session.ts'
import './discover.css'

interface Props {
  open: OpenPanel
  launch: Launch
  initial: string
  signedIn: boolean
}
type Browse = Pick<Props,'launch' | 'open'>
type Page = { page: number; setPage: (page: number) => void }
const tabs = { trending: 'Trending', new: 'New', following: 'Following', pilots: 'Pilots' }
type Tab = keyof typeof tabs
const plays = (count: number) => `${format(count)} ${count === 1 ? 'play' : 'plays'}`

function Pages({ page, setPage, more }: Page & { more: boolean }) {
  if (!page && !more) return null
  return <nav aria-label="Results" className="line page-actions">
    <button disabled={!page} onClick={() => setPage(page-1)}><ArrowLeft/>Previous</button>
    Page {page+1}
    <button disabled={!more} onClick={() => setPage(page+1)}>Next<ArrowRight/></button>
  </nav>
}

function Byline({ remix, open }: { remix: Remix; open: OpenPanel }) {
  return remix.handle
    ? <button className="player-link" onClick={() => open('player',remix.handle)}>@{remix.handle}</button>
    : <span>{remix.author}</span>
}

function Releases({ entries, launch, open }: Browse & { entries: Remix[] }) {
  return <div className="releases">{entries.map(r => <article key={r.code} className="release">
    <button aria-label={`Details for ${r.title}`} onClick={() => open('studio',r.code)}><GameArt game={r.game}/></button>
    <div>
      <button className="release-title" onClick={() => open('studio',r.code)}>{r.title}</button>
      <small><Byline remix={r} open={open}/> &middot; {plays(r.plays)}</small>
    </div>
    <button className="quick-play" aria-label={`Play ${r.title}`} onClick={() => launch(r.game,{ type:'remix', remix:r })}><PlayIcon/></button>
  </article>)}</div>
}

function DirectoryResults({ path, open, page, setPage }: Page & { path: string; open: OpenPanel }) {
  const board = useBoard<Directory>(path)
  if (!board.data) return <BoardNotice {...board}/>
  const { players, more } = board.data
  return <>
    {!players.length ? <p className="no-games"><UsersRound/>No pilots found. Try a different handle.</p> :
      <div className="directory">{players.map(person => <button className="person" key={person.handle}
        onClick={() => open('player',person.handle)}>
        <img src="/pilot.svg" data-color={person.color} alt=""/>
        <span>
          <strong>{person.name}{person.me && <small>You</small>}{person.followed && <Heart aria-label="Following" fill="currentColor"/>}</strong>
          <b>@{person.handle}</b>
          <small>{format(person.published)} {person.published === 1 ? 'game' : 'games'} &middot; {format(person.followers)} followers</small>
        </span>
        <ChevronRight/>
      </button>)}</div>}
    <Pages page={page} setPage={setPage} more={more}/>
  </>
}

function GameResults({ path, launch, open, page, setPage, feed, filtered }: Browse & Page & {
  path: string; feed: Tab; filtered: boolean
}) {
  const board = useBoard<Discovery>(path)
  if (!board.data) return <BoardNotice {...board}/>
  const { originals, remixes, more } = board.data
  const feature = remixes[0] ?? originals[0]
  if (!feature) return <div className="no-games">
    {filtered ? <><Search/>No matches. Try another game or pilot.</> :
      feed === 'following' ? <><Heart/>New games from pilots you follow will appear here.</>
        : <><Blocks/>No community games yet.
          <button className="secondary" onClick={() => open('studio')}>Open the studio<ArrowRight/></button></>}
  </div>
  const remix = remixes[0]
  const otherGames = remix ? originals : originals.slice(1)
  const title = remix?.title ?? games[feature.game].name
  return <>
    <div className="spotlight">
      <GameArt game={feature.game}>
        <div className="poster-info">
          <span className="eyebrow">{remix ? <><Blocks/>{games[feature.game].name} remix</> : <><Globe2/>BlockTok original</>}</span>
          <h3>{title}</h3>
          <p>{remix ? <Byline remix={remix} open={open}/> : games[feature.game].genre} &middot; {plays(feature.plays)}</p>
          <div className="spot-actions">
            <button className="primary small" aria-label={`Play ${title}`}
              onClick={() => launch(feature.game,remix ? { type: 'remix', remix } : { type: 'solo' })}><PlayIcon/>Play now</button>
            {remix && <button onClick={() => open('studio',remix.code)}>Details<ChevronRight/></button>}
          </div>
        </div>
      </GameArt>
      {feed === 'trending' && !!feature.active && <span className="activity" title="Distinct pilots in the last seven days">
        <TrendingUp/>{format(feature.active)} this week
      </span>}
    </div>
    {!!otherGames.length && <>
      <div className="section-title">BlockTok originals</div>
      <div className="originals">{otherGames.map(({game}) => <button key={game} onClick={() => launch(game,{ type:'solo' })}>
        <GameArt game={game}/>{games[game].name}
      </button>)}</div>
    </>}
    {remixes.length > 1 && <>
      <div className="section-title">{feed === 'following' ? 'From your pilots' : 'Community games'}</div>
      <Releases entries={remixes.slice(1)} launch={launch} open={open}/>
    </>}
    {!filtered && feed === 'trending' && <button className="studio-prompt" onClick={() => open('studio')}>
      <Blocks/>{remix ? 'Create your own remix' : 'Publish the first community game'}<ChevronRight/>
    </button>}
    <Pages page={page} setPage={setPage} more={more}/>
  </>
}

export function Discover({ initial, launch, open, signedIn, version }: Props & { version?: number }) {
  const [tab, setTab] = useState<Tab>(initial === 'pilots' || initial === 'follows' ? 'pilots'
    : initial === 'following' ? 'following' : 'trending')
  const [following, setFollowing] = useState(initial === 'follows')
  const [game, setGame] = useState('')
  const [query, setQuery] = useState('')
  const [text, filter] = useState('')
  const [page, setPage] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => { filter(query.trim()); setPage(0) },220)
    return () => clearTimeout(timer)
  }, [query])
  const people = tab === 'pilots'
  const params = new URLSearchParams({ page: String(page), q: text })
  if (people && following) params.set('scope','following')
  if (!people) {
    params.set('feed',tab)
    if (game) params.set('game',game)
  }
  const path = `${people ? 'players' : 'discover'}?${params}`
  const results = `${path}:${version}`
  return <>
    <div className="segment discover-tabs">{(Object.keys(tabs) as Tab[]).map(key =>
      <button key={key} aria-pressed={tab === key} onClick={() => { setPage(0); setTab(key); setFollowing(false) }}>
        {tabs[key]}
      </button>)}</div>
    {tab === 'following' && !signedIn ? <div className="no-games"><Heart/>Follow pilots to get their latest games here.
      <button className="primary" onClick={() => open('auth','login')}>Sign in</button>
    </div> : <>
      <div className="discovery-tools">
        <div><Search/><input type="search" aria-label="Search BlockTok" autoComplete="off" spellCheck={false} autoFocus={initial === 'search'}
          maxLength={64} placeholder={people ? 'Find pilots' : 'Search'} value={query} onChange={e => setQuery(e.target.value)}/></div>
        {people ? signedIn && <button className="secondary" aria-pressed={following}
          onClick={() => { setPage(0); setFollowing(!following) }}>My follows</button>
          : <label><select aria-label="Game genre" value={game} onChange={e => { setPage(0); setGame(e.target.value) }}>
            <option value="">All genres</option>
            {gameIds.map(id => <option key={id} value={id}>{games[id].genre}</option>)}
          </select><ChevronDown/></label>}
      </div>
      {people ? <DirectoryResults key={results} path={path} page={page} setPage={setPage} open={open}/>
        : <GameResults key={results} path={path} page={page} setPage={setPage} open={open} launch={launch}
          feed={tab} filtered={!!game || !!text}/>}
      {tab === 'following' && <button className="text-action" onClick={() => { setPage(0); setTab('pilots') }}>
        <UsersRound/>Find pilots to follow
      </button>}
    </>}
  </>
}

function CreatorGames({ handle, ...props }: Browse & { handle: string }) {
  const [page,setPage] = useState(0)
  const board = useBoard<Discovery>(`discover?creator=${handle}&feed=new&page=${page}`)
  if (!board.data) return <BoardNotice {...board}/>
  return <>
    <div className="section-title"><Blocks/>Published games</div>
    <Releases entries={board.data.remixes} {...props}/>
    <Pages page={page} setPage={setPage} more={board.data.more}/>
  </>
}

export function PlayerPage({ initial: handle, open, signedIn, launch }: Props) {
  const board = useBoard<PublicPilot>(`players/${handle}`)
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const p = board.data
  async function follow() {
    if (!signedIn) return open('auth',`@${handle}`)
    setBusy(true)
    warn('')
    try {
      await api(`players/${handle}/follow`,{ following: !p?.followed })
      board.reload()
    } catch (err) { warn((err as Error).message) }
    finally { setBusy(false) }
  }
  return <>
    <button className="back" onClick={() => open('discover','pilots')}><ArrowLeft/>All pilots</button>
    {!p ? <BoardNotice {...board}/> : <>
      <div className="public-style" data-frame={p.frame} style={p.banner?{backgroundImage:'linear-gradient(#080b1499,#080b14df),url('+(p.banner==='nova'?'/orbit.webp':'/arcade/'+p.banner+'.webp')+')'}:undefined}>
      <PilotBadge name={p.name} color={p.color} handle={p.handle}
        label={`Pilot since ${new Date(p.joined).toLocaleDateString('en-US',{ month:'short',year:'numeric',timeZone:'UTC' })}`}/>
      {p.country && <small>{p.country}</small>}</div>
      {p.bio && <p className="public-bio">{p.bio}</p>}
      <div className="pilot-stats">
        <span><b>{format(p.followers)}</b>Followers</span>
        <span><b>{format(p.following)}</b>Following</span>
        <span><b>{format(p.published)}</b>Games</span>
      </div>
      {p.me ? <button className="secondary" onClick={() => open('profile')}><Pencil/>Edit profile</button>
        : <button className={p.followed ? 'secondary' : 'primary'} disabled={busy} onClick={follow}>
          {p.followed ? <><Check/>Unfollow</> : <><UserRoundPlus/>{signedIn ? 'Follow' : 'Sign in to follow'}</>}
        </button>}
      {(error || board.error) && <p className="board-error" role="alert">{error || board.error}</p>}
      <ShareLink type="pilot" code={handle}/>
      {!!p.published && <CreatorGames handle={handle} launch={launch} open={open}/>}
      {!!p.records.length && <>
        <div className="section-title"><Medal/>Verified bests</div>
        <div className="board-list">{p.records.map(r => <button className="game-row" key={r.game}
          onClick={() => launch(r.game,{ type:'solo' })}>
          <GameArt game={r.game}/><span>{games[r.game].name}<small>{plays(r.runs)}</small></span><b>{format(r.best)}</b>
        </button>)}</div>
      </>}
      {!p.records.length && !p.published && <button className="text-action" onClick={() => open('discover')}><Compass/>Discover games</button>}
    </>}
  </>
}
