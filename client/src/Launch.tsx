import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronRight, Heart, ShoppingBag, WandSparkles } from 'lucide-react'
import { isGame } from '../../shared/catalog.ts'
import { isArcade } from '../../shared/official.ts'
import { useEarning } from './coins/earn.tsx'
import { bests, keepBest, useSocial, type Entry } from './library.tsx'
import { ask, type Tally } from './maker/api.ts'
import { Player } from './maker/Player.tsx'
import { Frame } from './play/Frame.tsx'

const Practice = lazy(() => import('./Practice.tsx'))
export interface Launching { entry: Entry; x: number; y: number; id: number }

// Every kind of game opens here, full screen, growing out of the button that was pressed.
export function Launch({ launching: { entry, x, y }, close, leave, next }: { launching: Launching; close: () => void; leave: string; next?: Entry }) {
  const { token, session, plain, note, tallies, like, remix, shop, play, open } = useSocial(), layer = useRef<HTMLDivElement>(null), signed = session.state === 'in'
  const [best, beat] = useState(() => bests()[entry.target]?.score ?? 0), [known] = useState(best > 0), [round, again] = useState(0), liked = tallies[entry.target]?.liked
  useEffect(() => { if (signed) void ask<Tally>(token, `/${entry.target}/play`, 'POST', {}, true).then(r => note(r.items)).catch(() => { /* Playing never needs a wallet. */ }) }, [entry.target, signed])
  useEffect(() => { layer.current?.querySelector<HTMLElement>('button')?.blur() }, [])
  const rounds = useEarning(entry, id => { close(); open(`token/${id}`) })
  const done = ({ score }: { score: number }) => { keepBest(entry, score); beat(b => Math.max(b, score)) }
  const actions = plain ? undefined : <div className="after">
    <button aria-pressed={!!liked} onClick={() => like(entry.target)}><Heart fill={liked ? 'currentColor' : 'none'}/>{liked ? 'Liked' : 'Like'}</button>
    {!!entry.made?.items && <button onClick={() => shop(entry)}><ShoppingBag/>Items</button>}
    {entry.doc && <button onClick={() => remix(entry)}><WandSparkles/>Remix</button>}
    {next && <button onClick={e => play(next, e)}>Next game<ChevronRight/></button>}
  </div>
  const common = { best, exit: close, exitLabel: leave, onResult: done, actions }
  return <div className="launch-layer" ref={layer} style={{ '--x': `${x}px`, '--y': `${y}px` } as CSSProperties}>
    {isGame(entry.target) ? <Suspense fallback={<div className="mk-loading" role="status"><span/><span/><span/><b>Loading {entry.title}</b></div>}><Practice key={round} id={entry.target} {...common} retry={() => again(n => n + 1)}/></Suspense>
      : isArcade(entry.target) ? <Frame id={entry.target} auto={known} {...common}/>
        : entry.doc && <Player doc={entry.doc} by={`by ${entry.by}`} auto rounds={rounds} {...common}/>}
  </div>
}
