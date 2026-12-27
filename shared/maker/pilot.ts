import type { Thing } from './doc.ts'
import { BOMB, FOESHOT, rest, topSpeed, wrapAngle, type Body, type Input, type World } from './engine.ts'

const wants = (t: Thing) => ['collect', 'key', 'heal', 'shield', 'fast', 'magnet', 'double', 'big'].includes(t.touch)

// Plays a creation well enough to demo it on covers and to prove a level works in tests.
export function pilot(w: World): Input {
  const input = rest(), h = w.hero, { control, side, view, goal } = w.doc
  const target = () => {
    if (goal.win === 'laps' && w.gates.length) return w.gates[w.gate % w.gates.length]
    const done = (goal.win !== 'collect' || w.collected >= (goal.n || w.wanted)) && (goal.win !== 'defeat' || !w.enemies())
    const exit = w.nearest(h, 1e4, t => t.touch === 'win')
    const near = w.nearest(h, 1e4, t => t.touch === 'key') ?? w.nearest(h, done ? 5 : 1e4, wants)
    return done && exit ? near && w.nearest(h, 5, wants) ? near : exit : near ?? w.nearest(h, 1e4, t => t.hp > 0) ?? exit
  }
  const danger = (range: number) => w.nearest(h, range, t => t.touch === 'hurt')

  if (control === 'run' || control === 'dash') {
    const goalAt = control === 'run' ? w.nearest(h, 1e4, t => t.touch === 'win') ?? target() : null
    const way = goalAt && goalAt.x < h.x - .5 ? -1 : 1
    input.x = way
    const v = Math.max(2.5, Math.abs(h.vx)), foot = Math.floor(h.y + h.hh - .1), ahead = control === 'dash' ? .5 + v * .1 : .75
    const cx = Math.floor(h.x + way * (h.hw + ahead)), next = Math.floor(h.x + way * (h.hw + .35))
    const wall = w.solid(cx, foot) || w.solid(cx, foot - 1) || w.solid(next, foot)
    const floor = (x: number) => {
      for (let y = foot + 1; y <= foot + 4; y++) if (w.solid(x, y) || w.tile(x, y) === '-') return w.tile(x, y - 1) !== '^' && w.tile(x, y - 1) !== '~'
      return false
    }
    const gap = !floor(next) || (control === 'dash' && !floor(cx))
    const foe = w.actors.find(a => w.thing(a)?.touch === 'hurt' && !a.dead && (a.x - h.x) * way > 0 && Math.abs(a.x - h.x) < ahead + 1.25 && Math.abs(a.y - h.y) < 1.3)
    const platform = w.actors.some(a => w.thing(a)?.touch === 'carry' && (a.x - h.x) * way > -.2 && Math.abs(a.x - h.x) < 5)
    if (w.doc.hero.jumps === 0) {
      const lead = w.flip > 0 ? foot : Math.floor(h.y - h.hh + .1)
      input.jump = h.ground && !h.held && (w.solid(cx, lead) || w.tile(cx, lead) === '^' || !!foe || gap)
    } else if (h.ground || h.ride) input.jump = !h.held && (wall || foe !== undefined || (gap && (!platform || w.tick % 50 < 25)))
    else input.jump = h.vy * w.flip < 0 || (h.air < w.doc.hero.jumps - 1 && !h.held && h.vy > 3 && (gap || wall))
    input.power = w.nearest(h, 8, t => t.hp > 0) !== null && w.tick % 9 < 4
  } else if (control === 'fly') {
    const x = Math.floor(h.x + 2.2)
    let best = h.y, room = -1
    for (let y = 0, from = 0; y <= w.doc.h; y++) {
      if (y < w.doc.h && ![-3, -2, -1, 0, 1].some(d => x + d >= Math.floor(h.x - .7) && (w.solid(x + d, y) || w.tile(x + d, y) === '^'))) continue
      const size = y - from, middle = (from + y) / 2, worth = size - Math.abs(middle - h.y) * .35
      if (size >= 2 && worth > room) {
        room = worth
        best = size > 6 ? Math.max(from + 2.5, Math.min(y - 2.5, h.y)) : middle
      }
      from = y + 1
    }
    const foe = danger(4.5)
    if (foe && foe.x > h.x) best += foe.y > h.y ? -2 : 2
    input.jump = w.doc.hero.hold ? h.y > best : h.y > best + .25 && h.vy > -1 && !h.held
    input.power = w.tick % 12 < 6
  } else if (control === 'walk' || control === 'drive') {
    const goalAt = target() ?? (control === 'walk' ? { x: w.doc.w / 2, y: w.doc.h / 2 } : null)
    if (!goalAt) return input
    const inside = (n: number, max: number) => Math.max(0, Math.min(max - 1, Math.floor(n)))
    const field = goal.win === 'laps' && w.gates.length ? w.route(w.gate % w.gates.length)
      : w.field(inside(goalAt.x, w.doc.w), inside(goalAt.y, w.doc.h), w.actors.filter(a => w.thing(a)?.touch === 'hurt' && w.doc.hero.power === 'none'), w.doc.hero.power === 'bomb' || w.doc.hero.power === 'slash' ? 5 : 0)
    const [tx, ty] = Math.hypot(goalAt.x - h.x, goalAt.y - h.y) < 1.5 ? [goalAt.x, goalAt.y] : w.downhill(field, h, control === 'drive' ? 4 : 2)
    let dx = tx - h.x, dy = ty - h.y
    if (control === 'walk') {
      const d = Math.hypot(dx, dy) || 1, reach = w.doc.hero.power === 'none' ? 3 : 3.6
      dx /= d
      dy /= d
      for (const a of w.actors) if (w.thing(a)?.touch === 'hurt') {
        const r = Math.hypot(a.x - h.x, a.y - h.y)
        if (r < reach) { dx += (h.x - a.x) / r * (reach - r) * 1.1; dy += (h.y - a.y) / r * (reach - r) * 1.1 }
      }
    }
    const crate = w.doc.hero.power === 'bomb' && w.tile(Math.floor(h.x + Math.sign(Math.round(dx))), Math.floor(h.y + Math.sign(Math.round(dy)))) === 'b'
    const fuse = w.shots.find(s => s.kind === BOMB && Math.hypot(s.x - h.x, s.y - h.y) < 4.2)
    if (fuse) {
      let best = -1
      for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (w.solid(Math.floor(h.x + ex * .8), Math.floor(h.y + ey * .8))) continue
        const far = Math.hypot(fuse.x - h.x - ex, fuse.y - h.y - ey) + (w.solid(Math.floor(h.x + ex * 2), Math.floor(h.y + ey * 2)) ? 0 : .6)
        if (far > best) { best = far; dx = ex; dy = ey }
      }
    }
    const foe = w.nearest(h, 9, t => t.hp > 0), angle = Math.atan2(dy, dx)
    if (control === 'drive') {
      const off = wrapAngle(angle - h.angle)
      input.x = Math.max(-1, Math.min(1, off * 2.4))
      input.y = Math.abs(off) > 1.9 && Math.hypot(h.vx, h.vy) > topSpeed(3) ? .6 : -1
    } else if (view === 'eyes') {
      const look = foe ? Math.atan2(foe.y - h.y, foe.x - h.x) : angle, off = wrapAngle(look - h.angle), turn = wrapAngle(angle - h.angle)
      input.turn = Math.max(-.07, Math.min(.07, off * .2))
      input.x = Math.sin(turn)
      input.y = -Math.cos(turn)
      input.power = !!foe && Math.abs(off) < .18
      return input
    } else {
      input.x = Math.cos(angle)
      input.y = Math.sin(angle)
    }
    input.power = w.doc.hero.power === 'bomb' ? !w.shots.length && (crate || (!!foe && Math.hypot(foe.x - h.x, foe.y - h.y) < 2.4)) : !!foe && w.tick % 10 < 5
  } else if (control === 'step') {
    const exit = h.hop ? null : w.nearest(h, 1e4, t => t.touch === 'win') ?? target()
    if (!exit) return input
    const field = w.field(Math.floor(exit.x), Math.max(0, Math.floor(exit.y))), soon = (17 - w.doc.hero.speed) / 60
    const at = (x: number, y: number) => x < 0 || y < 0 || x >= w.doc.w || y >= w.doc.h ? 1e6 : field[Math.floor(y) * w.doc.w + Math.floor(x)]
    const safe = (x: number, y: number) => {
      if (w.solid(Math.floor(x), Math.floor(y))) return false
      for (const a of w.actors) if (w.thing(a)?.touch === 'hurt' && [0, .5, 1, 1.6].some(k => Math.abs(a.x + a.vx * soon * k - x) < a.hw + h.hw + .2 && Math.abs(a.y + a.vy * soon * k - y) < a.hh + h.hh)) return false
      return w.tile(Math.floor(x), Math.floor(y)) !== '~' || w.actors.some(a => w.thing(a)?.touch === 'carry' && Math.abs(a.x + a.vx * soon - x) < a.hw - .15 && Math.abs(a.y - y) < .5)
    }
    let best = safe(h.x, h.y) ? at(h.x, h.y) - .5 : 1e7
    for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) if (safe(h.x + dx, h.y + dy) && at(h.x + dx, h.y + dy) < best) {
      best = at(h.x + dx, h.y + dy)
      input.x = dx
      input.y = dy
    }
  } else if (control === 'slide') {
    const lowest = (test: (a: Body, t: Thing) => boolean) => w.actors.filter(a => test(a, w.thing(a)!)).sort((a, b) => b.y - a.y)[0]
    const ball = lowest((_, t) => t.move === 'ball'), prize = lowest((a, t) => wants(t) && a.vy > 0), foe = lowest((_, t) => t.hp > 0)
    let x = ball ? ball.x + Math.sin(w.tick / 40) * h.hw * .6 : prize ? prize.x : foe ? foe.x : w.doc.w / 2
    for (const a of [...w.shots.filter(s => s.kind === FOESHOT), ...w.actors.filter(a => w.thing(a)?.touch === 'hurt' && a.vy > 0)]) {
      if (a.y < h.y && h.y - a.y < 5 && Math.abs(a.x - h.x) < h.hw + a.hw + .5) x = h.x + ((a.x > h.x && h.x > 1.5) || h.x > w.doc.w - 1.5 ? -3 : 3)
    }
    input.point = [x, h.y]
    input.power = true
  } else if (control === 'aim') {
    if (!h.ready || w.tick % 45) return input
    const at = w.nearest(h, 1e4, t => t.hp > 0) ?? w.nearest(h, 1e4, t => t.touch === 'win') ?? target()
    if (!at) return input
    const dx = at.x - h.x, dy = at.y - h.y, d = Math.hypot(dx, dy)
    if (side) {
      const lift = .55 + w.rand() * .5, power = Math.min(1, .45 + d / 22 + w.rand() * .2)
      input.launch = [Math.sign(dx) * Math.cos(lift) * power, -Math.sin(lift) * power]
    } else {
      // Like a person putting: aim at the furthest point along the way that can be reached in a straight line.
      const way = w.field(Math.floor(at.x), Math.floor(at.y)), clear = ([tx, ty]: [number, number]) => { const d = Math.hypot(tx - h.x, ty - h.y) || 1, nx = -(ty - h.y) / d * .4, ny = (tx - h.x) / d * .4; for (let t = .3; t < d; t += .3) for (const side of [-1, 1]) { const x = Math.floor(h.x + (tx - h.x) * t / d + nx * side), y = Math.floor(h.y + (ty - h.y) * t / d + ny * side); if (w.solid(x, y) || w.tile(x, y) === '~') return false } return true }
      const [tx, ty] = [20, 17, 14, 12, 10, 8, 6, 5, 4].map(n => w.downhill(way, h, n)).find(clear) ?? w.downhill(way, h, 3), ex = tx - h.x || dx, ey = ty - h.y || dy, r = Math.hypot(ex, ey) || 1, home = Math.hypot(tx - at.x, ty - at.y) < 1
      const power = Math.min(1, home ? .3 + r / 14 : (r * (.5 + w.doc.hero.gravity * .12) + 1.2 + w.rand() * .6) / (5 + w.doc.hero.jump * 1.9))
      input.launch = [ex / r * power, ey / r * power]
    }
  } else if (w.tick % 16 === 0) {
    const good = w.actors.find(a => { const t = w.thing(a)!; return !a.hidden && t.touch !== 'hurt' && a.y > 0 && (t.hp > 0 || wants(t)) })
    if (good) input.taps = [[good.x, good.y]]
  }
  return input
}
