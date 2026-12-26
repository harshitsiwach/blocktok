import { useMemo, useState } from 'react'
import { ArrowRight, BadgeCheck, ChevronRight, Clock3, Ellipsis, Flame, Gamepad2, Maximize2,
  SlidersHorizontal, Sparkles, Trophy, UsersRound } from 'lucide-react'
import type { OriginalPost, ReleasePost, SocialFeed, Tournaments } from '../../shared/api.ts'
import { gameIds, games } from '../../shared/catalog.ts'
import { BoardNotice, GameArt, useBoard } from './Arcade.tsx'
import type { HubProps } from './Hub.tsx'
import { Favorite, PlayIcon, Wordmark } from './Lobby.tsx'
import { format, picks, type OpenPanel } from './profile.ts'
import { GameActions, guestLabel, timeAgo } from './Social.tsx'
import './home.css'

const captions = {
  nova: 'Dodge meteors, chain boosts and survive all three sectors.',
  stack: 'How high can you build? Stack 30 floors in 60 seconds.',
  reef: 'Pop a group of six to clear every creature of that color.',
  beat: 'Four lanes, one beat. Hit 12 notes in a row to recover a heart.',
  hoops: 'Ten buckets. Eighteen shots. Can you beat the moving rim?',
}
const originals: OriginalPost[] = gameIds.map(game => ({
  game, plays: 0, active: 0, highlight: null, reactions: { likes: 0, liked: false, comments: 0, latest: null },
}))

function WeeklyBanner({ open }: { open: OpenPanel }) {
  const { data } = useBoard<Tournaments>('cup',60_000)
  const minutes = data ? Math.max(0,Math.ceil((data.current.ends-data.now)/60_000)) : 0
  return <button className="weekly-banner" aria-label="Weekly Cup" onClick={() => open('cup')}>
    <img alt="" src="/weekly-cup.svg"/>
    <span className="cup-status">{data && minutes ? <><i/>Live</> : 'Tournament'}</span>
    <strong>Weekly Cup</strong>
    <span className="cup-remaining"><Clock3/>{data ? `${Math.floor(minutes/1440)}d ${Math.floor(minutes/60)%24}h ${minutes%60}m left`
      : 'Resets every Monday'}</span>
    <span className="cup-more">View cup<ArrowRight/></span>
  </button>
}

export function RightRail({ feed, open, launch, navigate }: HubProps) {
  const top = (feed.data?.originals ?? originals).toSorted((a,b) => b.active-a.active || b.plays-a.plays)
  return <aside className="right-rail">
    <WeeklyBanner open={open}/>
    <section className="hub-card trending">
      <div className="line">
        <h2><Flame/>Trending games</h2>
        <button aria-label="Explore trending games" onClick={() => navigate('discover')}><ChevronRight/></button>
      </div>
      {top.map(({ game },i) => <button className="trend-row" key={game}
        aria-label={`Play ${games[game].name}`} onClick={() => launch(game,{ type:'solo' })}>
        <b>{i+1}</b><GameArt game={game}/>
        <span>{games[game].name}<small>{games[game].genre}</small></span><i><PlayIcon/></i>
      </button>)}
    </section>
  </aside>
}

function Author({ item, open }: { item: OriginalPost | ReleasePost; open: OpenPanel }) {
  const remix = 'remix' in item ? item.remix : null
  const highlight = 'highlight' in item && item.highlight
  const id = 'game' in item ? item.game : item.remix.game
  const game = games[id]
  const handle = highlight ? highlight.handle : remix?.handle
  const color = 'color' in item ? item.color : highlight ? highlight.color : 0
  const name = highlight ? highlight.name : remix?.author ?? game.name
  const official = !remix && !highlight
  const byline = <>
    <span className="author-art">
      {official ? <GameArt game={id}/> : <img src="/pilot.svg" alt="" data-color={color}/>}
    </span>
    <span className="author-copy">
      <strong>{name}{official && <BadgeCheck aria-label="BlockTok original"/>}
        {handle && <small>@{handle}</small>}{remix && !handle && <small>Guest</small>}</strong>
      {highlight ? <small>New best in {game.name} <b>{format(highlight.score)} pts</b> &middot; {timeAgo(highlight.finished)}</small>
        : <small>{remix ? `${game.name} remix` : 'BlockTok Original'} <i/>{game.genre}</small>}
    </span>
  </>
  return <header className="post-byline">
    {handle ? <button onClick={() => open('player',handle)} className="post-person">{byline}</button>
      : <div className="post-person">{byline}</div>}
    <button className="post-more" aria-label={`Options for ${remix?.title ?? game.name}`} title="Game options"
      onClick={() => remix ? open('studio',remix.code) : open('game',id)}><Ellipsis/></button>
  </header>
}

type PostProps = Pick<HubProps,'player'|'open'|'launch'|'profile'|'toggle'|'navigate'|'paused'|'feed'>
function Post({ item, open, launch, profile, toggle, navigate, paused, feed }: PostProps & {
  item: OriginalPost | ReleasePost
}) {
  const remix = 'remix' in item ? item.remix : null
  const game = 'game' in item ? item.game : item.remix.game
  const target = remix?.code ?? game
  const reactions = feed.updates[target] ?? item.reactions
  const { latest } = reactions
  const plays = 'plays' in item ? item.plays : item.remix.plays
  const title = remix?.title ?? games[game].name
  const resume = !remix && paused.includes(game)
  return <article className={`hub-card game-post ${game}`} aria-label={title}>
    {item.repost && <button className="reposted" onClick={()=>open('player',item.repost)}>Reposted by @{item.repost}</button>}
    <Author item={item} open={open}/>
    <div className="playable-art">
      <button className="game-teaser" aria-label={`${resume ? 'Resume' : 'Play now'}: ${title}`}
        onClick={() => launch(game,remix ? { type:'remix', remix } : { type:'solo' })}>
        <img className="teaser-bg" alt="" src={game === 'nova' ? '/orbit.webp' : `/arcade/${game}.webp`}/>
        <img className="teaser-hero" alt="" src={game === 'nova' ? `/ship-${profile.ship}.webp` : `/arcade/${game}-hero.webp`}/>
        <span className="teaser-brand">
          {remix ? <b>{title}</b> : <Wordmark game={game}/>}
          <span className="quick-start"><PlayIcon/>{resume ? 'Resume' : 'Play now'}</span>
        </span>
        <span className="game-duration"><Clock3/>{games[game].seconds}s</span>
      </button>
      <button className="open-reel" title={remix ? 'View game' : 'Open in Play'} aria-label={`Open ${title} in ${remix ? 'Studio' : 'Play'}`}
        onClick={() => remix ? open('studio',remix.code) : navigate('play',game)}><Maximize2/></button>
    </div>
    <div className="post-body">
      <GameActions title={title} target={target} stats={reactions} changed={feed.update} open={open}>
        {!remix && <Favorite game={game} profile={profile} toggle={toggle}/>}
      </GameActions>
      <div className="post-caption">
        <p>{remix ? `Try ${remix.author}'s take on ${games[game].name}.` : captions[game]}</p>
        <span><Gamepad2/>{format(plays)} {plays === 1 ? 'play' : 'plays'}</span>
      </div>
      {latest && <button className="comment-preview" onClick={() => open('comments',target)}>
        <img src="/pilot.svg" alt="" data-color={latest.color}/>
        <span><b>{latest.handle ? `@${latest.handle}` : guestLabel(latest.name)}</b> {latest.body}</span>
      </button>}
    </div>
  </article>
}

interface StreamProps extends PostProps {
  board: Pick<HubProps['feed'],'data'|'error'|'reload'>
  following: boolean
  page: number
}

function ExtraPage(props: Omit<StreamProps,'board'>) {
  const board = useBoard<SocialFeed>(`feed?page=${props.page}${props.following ? '&scope=following' : ''}`,0,props.feed.version)
  if (!board.data) return <BoardNotice {...board}/>
  return <Stream {...props} board={board}/>
}

function Stream({ board, page, following, ...props }: StreamProps) {
  const [more, showMore] = useState(false)
  // Keep cards in place while someone bookmarks or reacts to a post.
  const order = useMemo(() => {
    const picksNow=picks(props.profile)
    const key='skip:'+(props.player?.handle??'guest')+':'
    for (const pick of picksNow) {
      try {
        if(Date.now()-Number(sessionStorage.getItem(key+pick.id))<1800000) pick.weight-=18
      } catch { /* storage disabled */ }
      const item=board.data?.originals.find(g=>g.game===pick.id)
      if(item?.reactions.liked) pick.weight+=15
      if(item?.highlight) pick.weight+=3
      pick.weight+=item?.interest??0
    }
    return picksNow.sort((a,b)=>b.weight-a.weight).map(p=>p.id)
  },[board.data])
  const data = board.data
  const releases = following ? data?.releases ?? [] : (data?.releases ?? []).toSorted((a,b)=>
    order.indexOf(a.remix.game)-order.indexOf(b.remix.game))
  const ranked = (data?.originals ?? originals).toSorted((a,b) =>
    following ? (b.highlight?.finished ?? 0) - (a.highlight?.finished ?? 0) : order.indexOf(a.game) - order.indexOf(b.game))
  const posts: (OriginalPost | ReleasePost)[] = []
  for (let i=0; i<Math.max(ranked.length,releases.length); i++) {
    if (releases[i]) posts.push(releases[i])
    if (ranked[i]) posts.push(ranked[i])
  }
  return <>
    {board.error && <BoardNotice {...board}/>}
    {!posts.length && !page && <div className="hub-card empty-feed">
      <UsersRound/><h2>Follow players</h2>
      <p>See their best scores and new games here.</p>
      <button className="secondary" onClick={() => props.open('discover','pilots')}>Find players<ChevronRight/></button>
    </div>}
    {posts.map(item => <Post key={'game' in item ? item.game : item.remix.code} {...props} item={item}/>)}
    {data?.more && (more ? <ExtraPage {...props} following={following} page={page+1}/>
      : <button className="secondary show-more" onClick={() => showMore(true)}>More games</button>)}
  </>
}

export function Home(props: HubProps) {
  const { player, open, feed, homeView } = props
  const [following, setFollowing] = useState(homeView.current.following)
  function choose(next: boolean) {
    homeView.current.following = next
    setFollowing(next)
  }
  return <>
    <h1 className="sr">Home</h1>
    <nav className="feed-tabs" aria-label="Home feed">
      <button aria-pressed={!following} onClick={() => choose(false)}><Sparkles/>For you</button>
      <button aria-pressed={following} onClick={() => choose(true)}>Following</button>
      <button className="mobile-cup" aria-label="Weekly Cup" title="Weekly Cup" onClick={() => open('cup')}><Trophy/></button>
      <button className="tune-feed" aria-label="Feed preferences" title="Feed preferences" onClick={() => open('picks')}><SlidersHorizontal/></button>
    </nav>
    {!following && <section className="quick-games" aria-label="Quick play">
      {gameIds.map(id=><button key={id} onClick={()=>props.launch(id)} aria-label={'Quick play '+games[id].name}>
        <img src={id==='nova'?'/ship-'+props.profile.ship+'.webp':'/arcade/'+id+'-hero.webp'} alt=""/>
        <span>{games[id].name}</span>
      </button>)}
    </section>}
    <div className="home-posts">
      {!following ? <Stream {...props} board={feed} page={0} following={false}/>
        : player ? <ExtraPage {...props} page={0} following/> :
          <div className="hub-card empty-feed"><UsersRound/><h2>Follow your favorite players</h2>
            <p>Sign in to see their new games and verified best scores.</p>
            <button className="secondary" onClick={() => open('auth','login')}>Sign in<ChevronRight/></button>
            <button className="text-action" onClick={() => open('discover','pilots')}>Browse players</button>
          </div>}
    </div>
  </>
}
