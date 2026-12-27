import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { ChevronDown, ChevronUp, Flag, Heart, MessageCircle, Play, Share2, SquarePlus, Users, WandSparkles } from 'lucide-react'
import { isGame } from '../../shared/catalog.ts'
import { originals } from '../../shared/official.ts'
import { CoinArt } from './coins/Coin.tsx'
import { bests, compact, entryOf, originalOf, useSocial, type Entry } from './library.tsx'
import { ask, problemText, type Game, type Tally } from './maker/api.ts'
import { LiveCover } from './maker/Cover.tsx'

const feeds = [['you', 'For you'], ['players', 'Community'], ['originals', 'Originals']] as const
type FeedName = (typeof feeds)[number][0]
const classics = originals.map(id => originalOf(id)!)

export function Actions({ entry, rail }: { entry: Entry; rail?: boolean }) {
  const { tallies, like, discuss, share, remix, say, attempt, token } = useSocial(), t = tallies[entry.target]
  return <div className={rail ? 'rail' : 'actions'}>
    <button className="heart" aria-label={t?.liked ? 'Unlike' : 'Like'} aria-pressed={!!t?.liked} onClick={() => like(entry.target)}><i><Heart fill={t?.liked ? 'currentColor' : 'none'}/></i><span>{t?.likes ? compact(t.likes) : 'Like'}</span></button>
    <button aria-label="Comments" onClick={() => discuss(entry)}><i><MessageCircle/></i><span>{t?.comments ? compact(t.comments) : 'Comment'}</span></button>
    <button aria-label="Share" onClick={() => share(entry)}><i><Share2/></i><span>Share</span></button>
    {entry.doc && <button aria-label="Remix" onClick={() => remix(entry)}><i><WandSparkles/></i><span>Remix</span></button>}
    {entry.made && !entry.made.mine && <button aria-label="Report" onClick={() => void attempt(async () => { await ask(token, `/${entry.target}/report`, 'POST', {}); say('Reported. Thanks for looking out.') })}><i><Flag/></i><span>Report</span></button>}
  </div>
}

function Slide({ entry, active, near, place, total }: { entry: Entry; active: boolean; near: boolean; place: number; total: number }) {
  const { tallies, like, play, open } = useSocial(), t = tallies[entry.target], coin = entry.made?.coin, best = active ? bests()[entry.target]?.score : 0
  const [hearts, burst] = useState<{ id: number; x: number; y: number }[]>([]), tap = useRef({ time: 0, x: 0, y: 0 }), go = useRef<HTMLButtonElement>(null)
  function touch(e: PointerEvent<HTMLElement>) {
    if ((e.target as Element).closest('button')) return
    const box = e.currentTarget.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, now = performance.now()
    if (now - tap.current.time < 320 && Math.hypot(x - tap.current.x, y - tap.current.y) < 40) {
      burst(list => [...list.slice(-3), { id: now, x, y }])
      if (!t?.liked) like(entry.target, true)
      tap.current.time = 0
    } else {
      tap.current = { time: now, x, y }
      go.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.09)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' })
    }
  }
  const classic = isGame(entry.target)
  return <article className={`reel ${classic ? `classic reel-${entry.target}` : entry.doc ? 'made' : `arcade reel-${entry.target}`} ${active ? 'on' : ''}`} aria-label={entry.title} inert={!active} onPointerUp={touch}>
    {near && (entry.doc ? <LiveCover doc={entry.doc} id={entry.made ? `game-${entry.target}` : entry.target} src={entry.cover} active={active}/> : <>
      <img className="sky" alt="" src={entry.cover} draggable={false}/>
      {classic && <img className="hero" alt="" src={entry.target === 'nova' ? '/ship-0.webp' : `/arcade/${entry.target}-hero.webp`} draggable={false}/>}
    </>)}
    <div className="reel-copy">
      <span className="genre">{entry.genre}</span>
      <h1>{entry.title}</h1>
      <p className="by">by {entry.made?.mine ? 'you' : entry.by}{entry.made?.remix && <> / remix of {entry.made.remix.title}</>}{!!t?.players && <em><Users/>{compact(t.players)} played</em>}</p>
      {entry.about && <p className="about">{entry.about}</p>}
      {coin && <button className="coin-chip" onClick={() => open(`token/${coin.id}`)}><CoinArt coin={coin}/>Score to earn {coin.symbol}</button>}
      <div className="reel-go">
        <button className="sun" ref={go} aria-label={`Play ${entry.title}`} onClick={e => play(entry, e)}><Play fill="currentColor"/>Play</button>
        {!!best && <span>Your best<b>{best.toLocaleString('en-US')}</b></span>}
      </div>
    </div>
    <Actions entry={entry} rail/>
    <small className="position" aria-hidden="true">{place} / {total}</small>
    {hearts.map(h => <Heart key={h.id} className="burst" fill="currentColor" style={{ left: h.x, top: h.y }} onAnimationEnd={() => burst(list => list.filter(x => x.id !== h.id))}/>)}
  </article>
}

export function Reels({ visible, playing, start, go, refresh, following }: { visible: boolean; playing?: string; start: string; go: (hash: string) => void; refresh: number; following: (next: Entry | undefined) => void }) {
  const { token, note, say } = useSocial()
  const feed = useRef<HTMLDivElement>(null), current = useRef(classics[0].target)
  // A linked game may still be loading. Until it lands, scrolling must not make the feed forget it.
  const wanted = useRef(start)
  const [name, choose] = useState<FeedName>('you'), [index, select] = useState(0)
  const [games, load] = useState<Entry[]>([]), [more, setMore] = useState(false), [state, settle] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [pinned, pin] = useState<Entry>(), page = useRef(0), busy = useRef(false)

  async function fetchPage(n: number) {
    if (busy.current) return
    busy.current = true
    try {
      const { items, more } = await ask<Game>(token, `?feed=new&page=${n}`)
      note(items)
      load(list => { const next = items.map(entryOf); return n ? [...list, ...next.filter(e => !list.some(x => x.target === e.target))] : next })
      setMore(more)
      page.current = n
      settle('ready')
    } catch { settle('failed') } finally { busy.current = false }
  }
  useEffect(() => { void fetchPage(0) }, [token, refresh])
  useEffect(() => { void ask<Tally>(token, `/stats?ids=${originals.join(',')}`).then(r => note(r.items)).catch(() => {}) }, [token])
  useEffect(() => {
    if (!start) return
    let live = true
    const known = originalOf(start) ?? games.find(g => g.target === start)
    wanted.current = start
    choose('you')
    if (known && known === pinned) align()
    else if (known) pin(known)
    else void ask<Game>(token, `/${start}`).then(({ items: [game] }) => { if (live) { note([game]); pin(entryOf(game)) } }).catch(e => { if (live) { wanted.current = ''; say(problemText(e)) } })
    return () => { live = false }
  }, [start])

  const list = useMemo(() => {
    const mixed = name === 'players' ? games : name === 'originals' ? classics : [...classics.flatMap((c, i) => games[i] ? [c, games[i]] : [c]), ...games.slice(classics.length)]
    return pinned && name === 'you' ? [pinned, ...mixed.filter(e => e.target !== pinned.target)] : mixed
  }, [name, games, pinned])

  // New games can arrive above the one you are looking at. Stay on it.
  const align = () => {
    const el = feed.current
    if (!el || !el.clientHeight) return
    const linked = wanted.current ? list.findIndex(e => e.target === wanted.current) : -1
    if (linked >= 0) {
      current.current = wanted.current
      wanted.current = ''
    }
    const at = Math.max(0, linked, list.findIndex(e => e.target === current.current))
    el.scrollTo({ top: el.clientHeight * at, behavior: 'instant' })
    select(at)
  }
  useLayoutEffect(align, [list, visible])
  // "Next game" moves on without leaving the game, so bring the feed along behind it.
  useEffect(() => { if (playing && list.some(e => e.target === playing)) { current.current = playing; align() } }, [playing])
  useEffect(() => {
    const seen = new ResizeObserver(align)
    seen.observe(feed.current!)
    return () => seen.disconnect()
  }, [list])
  useEffect(() => { if (visible) feed.current?.focus({ preventScroll: true }) }, [visible])
  useEffect(() => following(list[(index + 1) % list.length]), [index, list])
  useEffect(() => { if (more && index > list.length - 5) void fetchPage(page.current + 1) }, [index, list, more])

  function move(to: number) { const el = feed.current!; el.scrollTo({ top: el.clientHeight * Math.max(0, Math.min(list.length, to)), behavior: 'smooth' }) }
  function pick(next: FeedName) {
    choose(next)
    current.current = wanted.current = ''
    if (start) go('games')
    pin(undefined)
  }
  return <section className="reel-page" hidden={!visible}>
    <div className="feed-tabs" role="group" aria-label="Feed" style={{ '--at': feeds.findIndex(([id]) => id === name) } as React.CSSProperties}>
      {feeds.map(([id, label]) => <button key={id} aria-pressed={name === id} onClick={() => pick(id)}>{label}</button>)}
    </div>
    <div className="reels" aria-label="Games" ref={feed} tabIndex={0}
      onScroll={e => {
        const el = e.currentTarget
        if (!el.clientHeight) return
        const at = Math.round(el.scrollTop / el.clientHeight)
        if (at === index) return
        select(at)
        if (list[at]) current.current = list[at].target
      }}
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); move(index + (e.key.endsWith('Down') ? 1 : -1)) }
        if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); feed.current!.querySelector<HTMLButtonElement>('.reel.on .sun')?.click() }
      }}>
      {list.map((entry, i) => <Slide key={entry.target} entry={entry} active={visible && !playing && i === index} near={Math.abs(i - index) < 2} place={i + 1} total={list.length}/>)}
      <article className={`reel last ${index === list.length ? 'on' : ''}`} inert={index !== list.length}>
        <div>
          {state === 'loading' && name === 'players' ? <p role="status">Loading games…</p> : <>
            <div className="last-art" aria-hidden="true">{['rocket', 'fox', 'dragon', 'donut', 'cool'].map(id => <img key={id} src={`/stickers/${id}.webp`} alt=""/>)}</div>
            <h1>{state === 'failed' && name === 'players' ? 'Community games are offline' : list.length ? 'You played it all' : 'Nothing here yet'}</h1>
            <p>{state === 'failed' && name === 'players' ? 'Everything else still works. Try again in a moment.' : 'The next one could be yours. No code needed.'}</p>
            <button className="sun" onClick={() => go('create')}><SquarePlus/>Make a game</button>
            {state === 'failed' && <button className="soft" onClick={() => void fetchPage(0)}>Try again</button>}
          </>}
        </div>
      </article>
    </div>
    <div className="reel-buttons">
      <button aria-label="Previous game" disabled={index <= 0} onClick={() => move(index - 1)}><ChevronUp/></button>
      <button aria-label="Next game" disabled={index >= list.length} onClick={() => move(index + 1)}><ChevronDown/></button>
    </div>
  </section>
}
