import { useEffect, useRef, useState } from 'react'
import { Heart, Play, Search, SquarePlus, Users, X } from 'lucide-react'
import { originals } from '../../shared/official.ts'
import { CoinArt } from './coins/Coin.tsx'
import { CoinList } from './coins/CoinList.tsx'
import { compact, entryOf, originalOf, useSocial, type Entry } from './library.tsx'
import { ask, problemText, type Game } from './maker/api.ts'
import { Poster } from './maker/Cover.tsx'

const classics = originals.map(id => originalOf(id)!)
const kinds = [['', 'All'], ['action', 'Action'], ['jump', 'Jump & run'], ['race', 'Racing'], ['brain', 'Skill & puzzle'], ['sport', 'Sports']] as const
type Kind = (typeof kinds)[number][0]
const groups: Record<Exclude<Kind, ''>, RegExp> = {
  action: /shooter|first person|action|slic|reflex|strategy|adventure/i, jump: /platform|runner|hop|dodge|flying|one tap/i, race: /rac|snowboard/i, brain: /puzzle|precision|rhythm|brick|arcade|adventure|strategy/i, sport: /sport|snowboard|physics|golf/i,
}

export function GameCard({ entry, children }: { entry: Entry; children?: React.ReactNode }) {
  const { play, tallies } = useSocial(), t = tallies[entry.target]
  return <article className="game-card">
    <button aria-label={`Play ${entry.title}`} onClick={e => play(entry, e)}>
      <span className="cover">
        {entry.doc ? <Poster doc={entry.doc} id={entry.made ? `game-${entry.target}` : entry.target} src={entry.cover}/> : <img className="mk-poster" src={entry.cover} alt="" loading="lazy" draggable={false}/>}
        {entry.made?.coin && <span className="coin-badge"><CoinArt coin={entry.made.coin}/>{entry.made.coin.symbol}</span>}
        <i><Play fill="currentColor"/></i>
      </span>
      <b>{entry.title}</b>
      <small>{entry.genre}{entry.made && <> by {entry.made.mine ? 'you' : entry.by}</>}</small>
      {!!(t?.likes || t?.players) && <em>{!!t.likes && <span><Heart fill="currentColor"/>{compact(t.likes)}</span>}{!!t.players && <span><Users/>{compact(t.players)}</span>}</em>}
    </button>
    {children}
  </article>
}

export function Explore({ go, tokens }: { go: (hash: string) => void; tokens?: boolean }) {
  const { token, note } = useSocial()
  const [query, type] = useState(''), [find, search] = useState(''), [kind, filter] = useState<Kind>(''), [sort, order] = useState<'top' | 'new'>('top')
  const [games, set] = useState<Entry[]>([]), [more, setMore] = useState(false), [state, settle] = useState<'loading' | 'ready'>('loading'), [error, warn] = useState('')
  const page = useRef(0), turn = useRef(0)
  useEffect(() => { const id = setTimeout(() => search(query.trim()), 260); return () => clearTimeout(id) }, [query])
  async function load(n: number) {
    const mine = ++turn.current
    settle('loading')
    warn('')
    try {
      const got = await ask<Game>(token, `?feed=${sort}&page=${n}&q=${encodeURIComponent(find)}`)
      if (mine !== turn.current) return
      note(got.items)
      set(list => n ? [...list, ...got.items.map(entryOf).filter(e => !list.some(x => x.target === e.target))] : got.items.map(entryOf))
      setMore(got.more)
      page.current = n
    } catch (e) { if (mine === turn.current) { warn(problemText(e)); if (!n) set([]) } } finally { if (mine === turn.current) settle('ready') }
  }
  useEffect(() => { if (!tokens) void load(0) }, [sort, find, tokens])
  const fits = (e: Entry) => !kind || groups[kind].test(e.genre), shown = classics.filter(e => fits(e) && (!find || `${e.title} ${e.genre}`.toLowerCase().includes(find.toLowerCase()))), players = games.filter(fits)
  return <section className="explore page">
    <div className="explore-head"><h1>Explore</h1>
      <div className="switch" role="group" aria-label="What to explore"><button aria-pressed={!tokens} onClick={() => go('explore')}>Games</button><button aria-pressed={!!tokens} onClick={() => go('explore/tokens')}>Tokens</button></div></div>
    <label className="search"><Search/><input type="search" placeholder={tokens ? 'Search tokens' : 'Search every game'} aria-label={tokens ? 'Search tokens' : 'Search games'} value={query} maxLength={32} onChange={e => type(e.target.value)}/>
      {query && <button aria-label="Clear search" onClick={() => type('')}><X/></button>}</label>
    {tokens ? <CoinList find={find}/> : <>
    <div className="chips" role="group" aria-label="Kind of game">{kinds.map(([id, label]) => <button key={id} aria-pressed={kind === id} onClick={() => filter(id)}>{label}</button>)}</div>
    <header className="section-title"><h2>Made by players</h2>
      <div className="switch" role="group" aria-label="Sort"><button aria-pressed={sort === 'top'} onClick={() => order('top')}>Top</button><button aria-pressed={sort === 'new'} onClick={() => order('new')}>New</button></div></header>
    {!!players.length && <div className="game-grid">{players.map(e => <GameCard key={e.target} entry={e}/>)}</div>}
    {state === 'loading' && !games.length && <div className="game-grid" role="status" aria-label="Loading games">{[1, 2, 3, 4].map(i => <i className="ghost-card" key={i}/>)}</div>}
    {error && <p className="notice" role="alert">{error}</p>}
    {state === 'ready' && !players.length && !error && <div className="notice"><p>{find || kind ? 'No player-made games match that yet.' : 'No player-made games yet. Yours could be first.'}</p><button className="sun" onClick={() => go('create')}><SquarePlus/>Make a game</button></div>}
    {more && <button className="soft wide" disabled={state === 'loading'} onClick={() => void load(page.current + 1)}>{state === 'loading' ? 'Loading…' : 'More games'}</button>}
    <header className="section-title"><h2>BlockTok originals</h2></header>
    {shown.length ? <div className="game-grid">{shown.map(e => <GameCard key={e.target} entry={e}/>)}</div> : <p className="notice">No originals match that.</p>}
    </>}
  </section>
}
