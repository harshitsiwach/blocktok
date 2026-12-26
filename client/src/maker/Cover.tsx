import { useEffect, useRef, useState } from 'react'
import type { Creation } from '../../../shared/maker/doc.ts'
import { World, wrapAngle } from '../../../shared/maker/engine.ts'
import { pilot } from '../../../shared/maker/pilot.ts'
import { preload } from './art.ts'
import type { View } from './flat.ts'
import { artOf, freshSeed, openView } from './Player.tsx'
import './cover.css'

const posters = new Map<string, Promise<string>>()
let queue: Promise<unknown> = Promise.resolve()

// Play the round once and remember its busiest moment. Runs are repeatable, so the cover can jump straight to it.
function highlight(doc: Creation): number {
  const world = new World(doc, 11), eyes = doc.view === 'eyes', wide = doc.control === 'slide' || doc.control === 'tap' || doc.control === 'aim' ? 99 : 6.5
  let best = 60, top = -1
  const open = (ax: number, ay: number, bx: number, by: number) => { for (let k = .1; k < 1; k += .08) if (world.solid(Math.floor(ax + (bx - ax) * k), Math.floor(ay + (by - ay) * k))) return false; return true }
  for (let i = 0; i < (doc.goal.win === 'survive' ? 2400 : 1100) && !world.over; i++) {
    world.step(pilot(world))
    world.moments.length = 0
    if (i < 70 || i % 12 || world.hero.inv > 0) continue
    const h = world.hero, kinds = new Set<number>()
    let score = Math.min(4, world.shots.length) * .5
    for (const a of world.actors) {
      if (a.hidden || Math.abs(a.x - h.x) > wide || Math.abs(a.y - h.y) > wide * .68) continue
      if (eyes) {
        // Through the hero's eyes, the best moment is an enemy dead ahead with nothing in the way.
        const far = Math.hypot(a.x - h.x, a.y - h.y), off = Math.abs(wrapAngle(Math.atan2(a.y - h.y, a.x - h.x) - h.angle))
        if (off < .5 && far < 6 && !a.hit && open(h.x, h.y, a.x, a.y)) score += world.thing(a)!.hp > 0 ? far > 1.9 ? 4 - off * 4 - far * .3 : -2 : far < 3.6 ? -6 : -.5
        continue
      }
      kinds.add(a.kind)
      score += .35
    }
    if (doc.control === 'walk' && !eyes && (Math.min(h.x, doc.w - h.x) < 5 || Math.min(h.y, doc.h - h.y) < 4)) score -= 3
    score = Math.min(score, 7) + kinds.size * 1.4
    if (score > top) { top = score; best = i }
  }
  return best
}

// A still from a self-played round. Rendered one at a time and cached for the session.
export function poster(doc: Creation, id = JSON.stringify(doc), width = 480): Promise<string> {
  let found = posters.get(id)
  if (!found) {
    found = queue.then(async () => {
      await preload(artOf(doc))
      let canvas = document.createElement('canvas')
      const box = document.createElement('div')
      box.className = 'mk-darkroom'
      box.style.cssText = `width:${width}px;height:${width / 1.6}px`
      box.append(canvas)
      document.body.append(box)
      const view = await openView(canvas, doc, { still: true }).catch(() => {
        const spare = document.createElement('canvas')
        canvas.replaceWith(spare)
        canvas = spare
        return openView(canvas, { ...doc, view: 'flat' }, { still: true })
      })
      try {
        const world = new World(doc, 11), until = highlight(doc)
        for (let i = 0; i <= until; i++) { world.step(pilot(world)); world.moments.length = 0 }
        if (doc.view !== 'eyes') world.dark = false
        for (let i = 0; i < 3; i++) view.frame(world, .05)
        const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/webp', .84))
        return blob ? URL.createObjectURL(blob) : ''
      } finally {
        view.dispose()
        box.remove()
      }
    }).catch(() => '')
    queue = found
    posters.set(id, found)
    if (posters.size > 80) {
      const [old, url] = posters.entries().next().value!
      posters.delete(old)
      void url.then(u => u && URL.revokeObjectURL(u))
    }
  }
  return found
}

// Give a baked image when there is one. Anything else is drawn once it scrolls near the screen.
export function Poster({ doc, id, src }: { doc: Creation; id?: string; src?: string }) {
  const [url, set] = useState(''), box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (src) return
    let alive = true
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      seen.disconnect()
      void poster(doc, id).then(u => { if (alive) set(u) })
    }, { rootMargin: '300px' })
    seen.observe(box.current!)
    return () => { alive = false; seen.disconnect() }
  }, [doc, id, src])
  return <span className="mk-poster" ref={box} style={{ background: doc.look.ground }}>{(src || url) && <img src={src || url} alt="" draggable={false} loading="lazy"/>}</span>
}

// The game plays itself behind its title until someone takes over.
export function LiveCover({ doc, id, src, active, bottom = 190 }: { doc: Creation; id?: string; src?: string; active: boolean; bottom?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [shown, show] = useState(false)
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const playing = active && !still
  useEffect(() => {
    if (!playing) return
    let alive = true, frame = 0, view: View | null = null
    const observer = new ResizeObserver(() => view?.resize())
    const wait = setTimeout(() => void preload(artOf(doc)).then(() => openView(canvas.current!, doc, { insets: { top: 40, bottom } })).then(made => {
      if (!alive) return made.dispose()
      view = made
      observer.observe(canvas.current!)
      let world = new World(doc, freshSeed()), last = performance.now(), spare = 0, ended = 0
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick)
        const dt = Math.min(.1, (now - last) / 1000)
        last = now
        if (document.hidden) return
        spare = Math.min(.1, spare + dt)
        for (; spare > 1 / 60; spare -= 1 / 60) world.step(pilot(world))
        for (const m of world.moments) view!.burst(m, world)
        world.moments.length = 0
        view!.frame(world, dt)
        if (world.over && (ended += dt) > 1.5) { ended = 0; world = new World(doc, freshSeed()) }
      }
      frame = requestAnimationFrame(tick)
      show(true)
    }).catch(() => {}), 260)
    return () => {
      alive = false
      clearTimeout(wait)
      cancelAnimationFrame(frame)
      observer.disconnect()
      view?.dispose()
      show(false)
    }
  }, [doc, playing, bottom])
  return <div className="mk-live">
    <Poster doc={doc} id={id} src={src}/>
    {playing && <canvas key={doc.view === 'flat' ? '2d' : '3d'} ref={canvas} className={shown ? 'on' : ''}/>}
  </div>
}
