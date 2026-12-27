import { useEffect, useRef, useState } from 'react'
import { coins } from '../../../shared/coin.ts'
import type { Badge } from './api.ts'
import './coins.css'

export function CoinArt({ coin: { art, tint }, spin }: { coin: Pick<Badge, 'art' | 'tint'>; spin?: boolean }) {
  return <i className={`coin-art ${spin ? 'spin' : ''}`} style={{ '--tint': tint } as React.CSSProperties} aria-hidden="true"><img src={`/stickers/${art}.webp`} alt="" draggable={false}/></i>
}

// Numbers that are won should be seen arriving.
export function CountUp({ to }: { to: number }) {
  const [shown, show] = useState(0), from = useRef(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return show(to)
    const began = performance.now(), start = from.current
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - began) / 900)
      from.current = start + (to - start) * (1 - (1 - t) ** 3)
      show(from.current)
      if (t < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [to])
  return <>{coins(shown)}</>
}
