import type { Creation } from '../../../shared/maker/doc.ts'
import { World, wrapAngle } from '../../../shared/maker/engine.ts'
import { pilot } from '../../../shared/maker/pilot.ts'

// Play the round once and remember its busiest moment. Runs are repeatable, so the cover can jump straight to it.
export function highlight(doc: Creation): number {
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
