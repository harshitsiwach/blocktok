import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Eraser, Hand, Maximize, Minus, PersonStanding, Plus, Shuffle, Sparkles } from 'lucide-react'
import { CHUNK, LIMITS, loops, type Creation, type Tile } from '../../../shared/maker/doc.ts'
import { World } from '../../../shared/maker/engine.ts'
import { preload, sprite } from './art.ts'
import { resize } from './drafts.ts'
import { FlatView } from './flat.ts'
import { tileArt } from './paint.ts'
import { artOf } from './Player.tsx'
import { tileWords } from './words.ts'

export type Brush = { kind: 'tile'; tile: Tile } | { kind: 'thing'; index: number } | { kind: 'start' } | { kind: 'erase' } | { kind: 'pan' }

export function Swatch({ doc, art, tile, size = 40 }: { doc: Creation; art?: string; tile?: Tile; size?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { style, scene, ground, block } = doc.look, drawing = art && /^p\d$/.test(art) ? doc.pixels[Number(art[1])] : ''
  useEffect(() => {
    let alive = true
    const paint = () => {
      const el = canvas.current
      if (!alive || !el) return
      const c = el.getContext('2d')!, n = el.width
      c.clearRect(0, 0, n, n)
      if (tile) {
        c.imageSmoothingEnabled = style !== 'pixel' && style !== 'lcd'
        c.drawImage(tileArt(doc.look, doc.side, tile, 0, 1), 0, 0, n, n)
      } else if (art) {
        const s = sprite(art, style, ground, doc.pixels)
        if (!s) return
        c.imageSmoothingEnabled = !s.crisp
        c.drawImage(s.image, 0, 0, n, n)
      }
    }
    paint()
    if (art) void preload([art]).then(paint)
    return () => { alive = false }
  }, [art, tile, style, scene, ground, block, doc.side, drawing])
  return <canvas className="mk-swatch" ref={canvas} width={size * 2} height={size * 2} style={{ width: size, height: size }} aria-hidden="true"/>
}

interface Props {
  doc: Creation
  brush: Brush
  setBrush: (brush: Brush) => void
  change: (next: Creation, stroke?: string) => void
  shuffle?: () => void
  addThing: () => void
  levels?: ReactNode
}

export function Stage({ doc, brush, setBrush, change, shuffle, addThing, levels }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<FlatView | null>(null)
  const latest = useRef({ doc, brush, change })
  latest.current = { doc, brush, change }
  const world = useMemo(() => new World({ ...doc, loop: 0 }, 1), [doc])
  const shown = useRef(world)
  shown.current = world
  const [hint, setHint] = useState(true)

  function fit() {
    const v = view.current, { doc } = latest.current
    if (!v) return
    const f = Math.min((canvas.current!.clientWidth - 24) / doc.w, (canvas.current!.clientHeight - 24) / doc.h)
    // Long levels start zoomed in on the hero, not as a thin strip.
    v.scale = Math.max(f, Math.min(34, (canvas.current!.clientHeight - 24) / doc.h))
    v.x = Math.min(doc.w / 2, Math.max(doc.start[0] + 2, canvas.current!.clientWidth / v.scale / 2 - .5))
    v.y = doc.h / 2
    if (f >= v.scale) v.x = doc.w / 2
  }
  function zoom(by: number, px = canvas.current!.clientWidth / 2, py = canvas.current!.clientHeight / 2) {
    const v = view.current!, [wx, wy] = v.toWorld(px, py)
    v.scale = Math.max(5, Math.min(90, v.scale * by))
    const [nx, ny] = v.toWorld(px, py)
    v.x += wx - nx
    v.y += wy - ny
  }

  useEffect(() => {
    const el = canvas.current!, v = view.current = new FlatView(el, { edit: true })
    v.zoom = 2
    fit()
    void preload(artOf(latest.current.doc))
    let frame = 0, last = performance.now()
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      v.frame(shown.current, Math.min(.1, (now - last) / 1000))
      last = now
    }
    frame = requestAnimationFrame(tick)
    let first = true
    const observer = new ResizeObserver(() => { v.resize(); if (first) { first = false; fit() } })
    observer.observe(el)

    const fingers = new Map<number, { x: number; y: number }>()
    let stroke = '', before: [number, number] | null = null, pinch = 0, panning = false
    const spot = (e: PointerEvent) => { const box = el.getBoundingClientRect(); return { x: e.clientX - box.left, y: e.clientY - box.top } }
    function paint(px: number, py: number, erase: boolean) {
      const { doc, brush, change } = latest.current, [wx, wy] = v.toWorld(px, py), x = Math.floor(wx), y = Math.floor(wy)
      const path: [number, number][] = [], from = before ?? [x, y], steps = Math.max(Math.abs(x - from[0]), Math.abs(y - from[1]), 1)
      for (let i = before ? 1 : 0; i <= steps; i++) path.push([Math.round(from[0] + (x - from[0]) * i / steps), Math.round(from[1] + (y - from[1]) * i / steps)])
      before = [x, y]
      let next = doc
      for (const [cx, cy] of path) {
        if (cx < 0 || cy < 0 || cx >= doc.w || cy >= doc.h) continue
        const at = cy * doc.w + cx, here = next.places.findIndex(([, ax, ay]) => ax === cx && ay === cy)
        const set = (tile: string) => { if (next.map[at] !== tile) next = { ...next, map: next.map.slice(0, at) + tile + next.map.slice(at + 1) } }
        if (erase || brush.kind === 'erase') {
          if (here >= 0) next = { ...next, places: next.places.filter((_, i) => i !== here) }
          else set('.')
        } else if (brush.kind === 'tile') {
          set(brush.tile)
          if (here >= 0 && '#=bil'.includes(brush.tile)) next = { ...next, places: next.places.filter((_, i) => i !== here) }
        } else if (brush.kind === 'start') next = { ...next, start: [cx, cy] }
        else if (brush.kind === 'thing') {
          if (here >= 0 && next.places[here][0] === brush.index) continue
          const others = here >= 0 ? next.places.filter((_, i) => i !== here) : next.places
          if (others.length >= LIMITS.places) continue
          if ('#=bil'.includes(next.map[at])) set('.')
          next = { ...next, places: [...others, [brush.index, cx, cy]] }
        }
      }
      if (next !== doc) { latest.current.doc = next; change(next, stroke) }
    }
    function down(e: PointerEvent) {
      e.preventDefault()
      setHint(false)
      try { el.setPointerCapture(e.pointerId) } catch { /* Synthetic pointer. */ }
      fingers.set(e.pointerId, spot(e))
      if (fingers.size === 2) { stroke = ''; const [a, b] = [...fingers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); return }
      panning = e.button === 1 || latest.current.brush.kind === 'pan'
      if (panning) return
      stroke = `stroke-${performance.now()}`
      before = null
      const p = spot(e)
      paint(p.x, p.y, e.button === 2)
    }
    function move(e: PointerEvent) {
      const old = fingers.get(e.pointerId)
      if (!old) return
      const p = spot(e)
      if (fingers.size >= 2) {
        fingers.set(e.pointerId, p)
        const [a, b] = [...fingers.values()], size = Math.hypot(a.x - b.x, a.y - b.y)
        v.x -= (p.x - old.x) / 2 / v.scale
        v.y -= (p.y - old.y) / 2 / v.scale
        if (pinch) zoom(size / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2)
        pinch = size
        return
      }
      if (panning) { v.x -= (p.x - old.x) / v.scale; v.y -= (p.y - old.y) / v.scale }
      else if (stroke) paint(p.x, p.y, (e.buttons & 2) > 0)
      fingers.set(e.pointerId, p)
    }
    const up = (e: PointerEvent) => { fingers.delete(e.pointerId); stroke = ''; before = null; pinch = 0; panning = false }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = el.getBoundingClientRect()
      if (e.ctrlKey || !e.shiftKey && Math.abs(e.deltaY) > 40 && !e.deltaX) zoom(e.deltaY > 0 ? .88 : 1.14, e.clientX - box.left, e.clientY - box.top)
      else { v.x += (e.deltaX || e.deltaY) / v.scale; if (e.deltaX) v.y += e.deltaY / v.scale }
    }
    const menu = (e: Event) => e.preventDefault()
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('contextmenu', menu)
    return () => { cancelAnimationFrame(frame); observer.disconnect(); v.dispose(); view.current = null }
  }, [])
  useEffect(() => { void preload(artOf(doc)) }, [doc.things, doc.hero])
  const size = `${doc.w}x${doc.h}`, sizes = useRef(size)
  useEffect(() => { if (sizes.current !== size) { sizes.current = size; fit() } }, [size])

  const on = (b: Brush) => b.kind === brush.kind && (b.kind !== 'tile' || b.tile === (brush as { tile: Tile }).tile) && (b.kind !== 'thing' || b.index === (brush as { index: number }).index)
  const step = loops.includes(doc.control) && doc.loop ? CHUNK : 2, full = (w: number, h: number) => w * h > LIMITS.cells || w > LIMITS.maxW || h > LIMITS.maxH
  return <div className="mk-stage">
    <div className="mk-field">
      <canvas ref={canvas} aria-label="Level editor. Pick something below, then draw." style={{ cursor: brush.kind === 'pan' ? 'grab' : 'crosshair' } as CSSProperties}/>
      {levels}
      {hint && <p className="mk-hint"><Sparkles/>Pick a block or character, then draw on the level.</p>}
      <div className="mk-zoom">
        <button aria-label="Zoom in" onClick={() => zoom(1.25)}><Plus/></button>
        <button aria-label="Zoom out" onClick={() => zoom(.8)}><Minus/></button>
        <button aria-label="Fit level" onClick={fit}><Maximize/></button>
      </div>
      {shuffle && <button className="mk-shuffle" onClick={shuffle}><Shuffle/>New layout</button>}
    </div>
    <div className="mk-palette">
      <div className="mk-tools" role="group" aria-label="Tools">
        <button aria-pressed={on({ kind: 'erase' })} onClick={() => setBrush({ kind: 'erase' })}><Eraser/>Erase</button>
        <button aria-pressed={on({ kind: 'pan' })} onClick={() => setBrush({ kind: 'pan' })}><Hand/>Move</button>
        {doc.control !== 'tap' && <button aria-pressed={on({ kind: 'start' })} onClick={() => setBrush({ kind: 'start' })}><PersonStanding/>Start</button>}
        <span className="mk-size">
          <button aria-label="Narrower" disabled={doc.w - step < LIMITS.minW} onClick={() => change(resize(doc, doc.w - step, doc.h))}><Minus/></button>Width {doc.w}
          <button aria-label="Wider" disabled={full(doc.w + step, doc.h)} onClick={() => change(resize(doc, doc.w + step, doc.h))}><Plus/></button>
        </span>
        <span className="mk-size">
          <button aria-label="Shorter" disabled={doc.h <= LIMITS.minH} onClick={() => change(resize(doc, doc.w, doc.h - 1))}><Minus/></button>Height {doc.h}
          <button aria-label="Taller" disabled={full(doc.w, doc.h + 1)} onClick={() => change(resize(doc, doc.w, doc.h + 1))}><Plus/></button>
        </span>
      </div>
      <div className="mk-brushes" role="group" aria-label="Characters">
        {doc.things.map((t, index) => <button key={index} aria-pressed={on({ kind: 'thing', index })} onClick={() => setBrush({ kind: 'thing', index })}><Swatch doc={doc} art={t.art}/>{t.name}</button>)}
        {doc.things.length < LIMITS.things && <button className="add" onClick={addThing}><Plus/>New</button>}
      </div>
      <div className="mk-brushes" role="group" aria-label="Blocks">
        {tileWords(doc).map(([tile, name]) => <button key={tile} aria-pressed={on({ kind: 'tile', tile })} onClick={() => setBrush({ kind: 'tile', tile })}><Swatch doc={doc} tile={tile}/>{name}</button>)}
      </div>
    </div>
  </div>
}
