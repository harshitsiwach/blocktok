import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, ChevronsDown, ChevronsUp } from 'lucide-react'
import { games, type GameId, isGame } from '../../shared/catalog.ts'
import './feed.css'

export function initialGame(first: GameId): GameId {
  const hash = location.hash.slice(1)
  return isGame(hash) ? hash : first
}

interface FeedProps {
  game: GameId
  order: GameId[]
  select: (id: GameId) => void
  playing: boolean
  blocked: boolean
  visible: boolean
  actions: ReactNode
  motion: boolean
  children: ReactNode
}

export function Feed({ game, order: gameIds, select, playing, blocked, visible, actions, motion, children }: FeedProps) {
  const track = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number; id: number } | null>(null)
  const edge = useRef<{ x: number; y: number; index: number } | null>(null)
  const wheel = useRef({ sum: 0, time: 0, snapped: false })
  const active = gameIds.indexOf(game)
  const last = active === gameIds.length - 1
  const go = useCallback((index: number, animate = true) => {
    const el = track.current!
    if (!el.clientHeight) return
    const destination = (index + gameIds.length) % gameIds.length
    const short = Math.abs(el.scrollTop / el.clientHeight - destination) < 1.5
    el.scrollTo({ top: el.clientHeight * destination, behavior: motion && animate && short ? 'smooth' : 'instant' })
  }, [motion, gameIds])

  useLayoutEffect(() => {
    const el = track.current!
    if (visible && Math.round(el.scrollTop / el.clientHeight) !== active) go(active, false)
  }, [active, go, visible])

  useLayoutEffect(() => {
    if (!visible) return
    const sync = () => go(active, false)
    window.addEventListener('resize', sync)
    return () => window.removeEventListener('resize', sync)
  }, [go, active, visible])

  useEffect(() => {
    if (!visible || blocked) return
    // A trackpad fling sends many wheel events; treat it as a single page turn.
    function turn(e: WheelEvent) {
      if (e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX) || e.target instanceof Element && e.target.closest('.sheet')) return
      e.preventDefault()
      const w = wheel.current
      const now = performance.now()
      if (now - w.time > 160 || w.sum * e.deltaY < 0) {
        w.sum = 0
        w.snapped = false
      }
      w.time = now
      w.sum += e.deltaY * (e.deltaMode ? 36 : 1)
      if (!w.snapped && Math.abs(w.sum) > 18) {
        w.snapped = true
        go(active + Math.sign(w.sum))
      }
    }
    function key(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'PageDown' || (!playing && e.key === 'ArrowDown')) go(active+1)
      else if (e.key === 'PageUp' || (!playing && e.key === 'ArrowUp')) go(active-1)
      else return
      e.preventDefault()
    }
    window.addEventListener('wheel', turn, { passive: false })
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('wheel', turn)
      window.removeEventListener('keydown', key)
    }
  }, [go, active, playing, blocked, visible])

  function scroll() {
    const el = track.current!
    if (!visible || !el.clientHeight) return
    const id = gameIds[Math.round(el.scrollTop / el.clientHeight)]
    if (!id || id === game) return
    history.replaceState(null, '', `#${id}`)
    select(id)
  }

  function startDrag(e: PointerEvent) {
    // Covers use native scroll snap. Games capture touches, so forward deliberate
    // vertical swipes unless a control needs the full gesture (a basketball shot).
    if (blocked || !e.isPrimary || (!playing && e.pointerType !== 'mouse')) return
    if ((e.target as Element).closest('button, a, .sheet')) return
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
  }
  function endDrag(e: PointerEvent) {
    const down = start.current
    if (!down || down.id !== e.pointerId) return
    start.current = null
    const dy = down.y - e.clientY
    if (Math.abs(dy) < 56 || Math.abs(dy) < Math.abs(e.clientX - down.x) * 1.4) return
    e.preventDefault()
    e.stopPropagation()
    go(active + Math.sign(dy))
  }

  return <div className="play-stage" hidden={!visible}>
    <div className={playing ? 'feed running' : 'feed'} ref={track} onScroll={scroll} onPointerDownCapture={startDrag}
      onPointerUpCapture={endDrag} onPointerCancelCapture={() => { start.current = null }}
      onTouchStart={e => {
        // Native snap handles every transition except the two ends of the feed.
        if (playing || blocked || (active !== 0 && !last) || e.touches.length !== 1) return
        const { clientX, clientY } = e.touches[0]
        edge.current = { x: clientX, y: clientY, index: active }
      }}
      onTouchCancel={() => { edge.current = null }}
      onTouchEnd={e => {
        const from = edge.current
        edge.current = null
        if (!from || active !== from.index || playing || blocked) return
        const { clientX, clientY } = e.changedTouches[0]
        const dy = from.y - clientY
        if (Math.abs(dy) > Math.max(70, Math.abs(clientX - from.x)*1.4) && (last ? dy > 0 : dy < 0)) {
          go(last ? 0 : gameIds.length-1)
        }
      }}>
      {children}
    </div>
    <nav className={`reel-nav ${playing ? 'compact' : ''}`} aria-label="Switch games">
      <button aria-label="Previous game" title="Previous game" onClick={() => go(active-1)}><ChevronUp/></button>
      {!playing && actions}
      {!playing && <div className="game-pips">
        {gameIds.map((id, i) => <button key={id} title={games[id].name} onClick={() => go(i)}
          aria-label={`Go to ${games[id].name}`} aria-current={id === game ? 'true' : undefined}><i/></button>)}
      </div>}
      <button aria-label="Next game" title="Next game" onClick={() => go(active+1)}><ChevronDown/></button>
    </nav>
    {!playing && <button className="discover" onClick={() => go(active+1)}>
      {last ? <ChevronsUp/> : <ChevronsDown/>}
      {last ? 'Back to top' : <><span className="desktop-tip">Scroll for more</span><span className="touch-tip">Swipe up</span></>}
    </button>}
    <div className="sr" aria-live="polite">{games[game].name}, game {active+1} of {gameIds.length}</div>
  </div>
}
