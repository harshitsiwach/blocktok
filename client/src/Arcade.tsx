import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronRight, Copy, ListRestart, Sparkles } from 'lucide-react'
import { VALID_CODE, type Ranking } from '../../shared/api.ts'
import { gameIds, games, type GameId } from '../../shared/catalog.ts'
import { api } from './api.ts'
import { Favorite, PlayIcon } from './Lobby.tsx'
import { picks, type OpenPanel, type Profile } from './profile.ts'
import type { Launch } from './session.ts'
import './arcade.css'

export function useBoard<T>(path: string, interval = 0, refreshKey?: unknown) {
  const [data, set] = useState<T>()
  const [error, warn] = useState('')
  const [version, update] = useState(0)
  useEffect(() => {
    let live = true
    let timer: number
    async function load() {
      if (!document.hidden || !timer) {
        try {
          const response = await api<T>(path)
          if (live) { set(response); warn('') }
        } catch (e) {
          if (live) warn(e instanceof Error ? e.message : 'Could not reach the arcade.')
        }
      }
      if (live && interval) timer = window.setTimeout(load, interval)
    }
    void load()
    return () => { live = false; clearTimeout(timer) }
  }, [path, interval, version, refreshKey])
  const reload = useCallback(() => update(n => n+1),[])
  return { data, setData: set, error, reload, version }
}

export function BoardNotice({ error, reload }: { error: string; reload: () => void }) {
  return error ? <div className="board-error" role="alert">{error}<button onClick={reload}>Retry</button></div>
    : <p className="note" role="status">Loading...</p>
}

export function RankedPilot({ row, open }: { row: Ranking; open: OpenPanel }) {
  return <>
    {row.handle ? <button className="player-link" onClick={() => open('player',row.handle)}>@{row.handle}</button> : row.name}
    {row.me && <small>You</small>}
  </>
}

export function GameArt({ game, children }: { game: GameId; children?: ReactNode }) {
  const space = game === 'nova'
  return <div className={`game-art ${children ? 'poster' : 'thumb'} art-${game}`}
    style={{ backgroundImage: `url(${space ? '/orbit.webp' : `/arcade/${game}.webp`})` }}>
    <img src={space ? '/ship-0.webp' : `/arcade/${game}-hero.webp`} alt="" draggable={false}/>
    {children}
  </div>
}

export function GameStrip({ game, select }: { game: GameId; select: (id: GameId) => void }) {
  return <div className="game-strip">
    {gameIds.map(id => <button key={id} aria-pressed={game === id} aria-label={games[id].name}
      title={games[id].name} onClick={() => select(id)}><GameArt game={id}/></button>)}
  </div>
}

export function ShareLink({ game, type, code }: { game?: GameId; type: 'duel' | 'remix' | 'pilot' | 'game'; code: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [state, set] = useState<'ready' | 'copied' | 'select'>('ready')
  const query = type === 'game' ? '' : `?${type}=${code}`
  const url = `${location.origin}${location.pathname}${query}${game ? `#${game}` : ''}`
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      set('copied')
    } catch {
      set('select')
    }
  }
  useEffect(() => {
    if (state === 'select') {
      input.current?.focus()
      input.current?.select()
    }
  }, [state])
  return <>
    <div className="share-link">
      {type === 'game' && game ? <b>{games[game].name}</b> : type === 'pilot' ? <b>@{code}</b>
        : <span><small>{type === 'duel' ? 'Duel' : 'Studio'} code</small><b>{code}</b></span>}
      <button onClick={copy}>{state === 'copied' ? <><Check/>Copied</> : <><Copy/>Copy link</>}</button>
    </div>
    {state === 'select' && <input ref={input} readOnly value={url} aria-label="Share link" onFocus={e => e.target.select()}/>}
  </>
}

export function CodeEntry({ type, view }: { type: 'duel' | 'remix'; view: (code: string) => void }) {
  const [text, set] = useState('')
  const code = (new URLSearchParams(text.split('#')[0].split('?')[1]).get(type) || text).trim().toUpperCase()
  const label = type === 'duel' ? 'Duel' : 'Studio'
  return <form className="code-entry" onSubmit={e => {
    e.preventDefault()
    if (VALID_CODE.test(code)) view(code)
  }}>
    <input autoComplete="off" value={text} onChange={e => set(e.target.value)}
      aria-label={`${label} code`} placeholder={`${label} code or link`}/>
    <button className="secondary" disabled={!VALID_CODE.test(code)}>Open<ArrowRight/></button>
  </form>
}

interface PicksProps {
  profile: Profile
  toggle: (id: GameId) => void
  queue: (order: GameId[], smart: boolean) => void
  launch: Launch
  paused: GameId[]
}

export function ForYou({ profile, toggle, queue, launch, paused }: PicksProps) {
  const list = picks(profile)
  const [top, ...rest] = list
  const name = games[top.id].name
  const smart = profile.smartFeed
  return <>
    <GameArt game={top.id}>
      <div className="poster-info">
        <span className="eyebrow"><Sparkles/>Top pick</span>
        <h3>{name}</h3>
        <p>{top.reason}</p>
        <button className="primary small" aria-label={`Play ${name}`} onClick={() => launch(top.id)}>
          <PlayIcon/>{paused.includes(top.id) ? 'Resume' : 'Play now'}
        </button>
      </div>
      <Favorite game={top.id} profile={profile} toggle={toggle}/>
    </GameArt>
    <div className="board-list">
      {rest.map(({ id, reason }) => <div className="pick" key={id}>
        <button className="game-row" aria-label={`Play ${games[id].name}`} onClick={() => launch(id)}>
          <GameArt game={id}/><span>{games[id].name}<small>{paused.includes(id) ? 'Resume your run' : reason}</small></span>
          <ChevronRight/>
        </button>
        <Favorite game={id} profile={profile} toggle={toggle}/>
      </div>)}
    </div>
    <p className="note">Bookmarks and your last 20 rounds shape these picks. Your feed stays in order while you play.</p>
    <button className="primary" onClick={() => queue(list.map(p => p.id), true)}><Sparkles/>{smart ? 'Refresh my feed' : 'Use this feed order'}</button>
    {smart && <button className="text-action" onClick={() => queue(gameIds, false)}><ListRestart/>Restore classic order</button>}
  </>
}
