// What each clip shows and who plays it. `play` runs in the page before every frame and works the same controls a player has.
export const arcade = {
  strike: {
    seconds: 7, warm: 46, expose: '{ me, spawn, foes: () => foes, rest: n => { rest = n }, pad, blast, swapTo, engine, clear: () => { foes.forEach(remove); foes = []; queue = [] } }',
    start: () => {
      const g = window.game
      g.clear(); g.rest(99)
      Object.assign(g.me, { x: 7, z: 25, yaw: 0, pitch: .06 })
      for (const [kind, x, z] of [['skimmer', 5.2, 15], ['skimmer', 9.4, 14], ['skimmer', 7.4, 11], ['burster', 8.6, 17], ['burster', 5.6, 18], ['bruiser', 7.2, 9], ['guard', 9.6, 12]]) g.spawn(kind, x, z)
    },
    play: (g, i = 0) => {
      const { me, pad } = g, t = g.foes().filter(f => f.hp > 0).map(f => [f, Math.hypot(f.x - me.x, f.z - me.z)]).sort((a, b) => a[1] - b[1])[0]?.[0], mix = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k
      me.hp = Math.max(me.hp, 82)
      pad.keys.clear()
      pad.keys.add(i % 44 < 22 ? 'KeyA' : 'KeyD')
      if (t) { me.yaw = Math.max(-.42, Math.min(.42, mix(me.yaw, Math.atan2(-(t.x - me.x), -(t.z - me.z)), .11))); me.pitch += (Math.atan2(t.y - me.y - 1.62, Math.hypot(t.x - me.x, t.z - me.z)) - me.pitch) * .1; if (Math.hypot(t.x - me.x, t.z - me.z) < 6) pad.keys.add('KeyS') }
      pad.mouse = !!t
      if (i === 60) g.blast()
      if (i === 150) g.swapTo(1)
      me.x = Math.max(5.2, Math.min(9, me.x)); me.z = Math.max(22, me.z)
      if (g.foes().length < 6 && i % 12 === 0) g.spawn(['skimmer', 'burster', 'skimmer'][(i / 12) % 3], 7.2 + Math.sin(i) * 2.6, 13.5 + Math.cos(i) * 2)
    },
  },
  powder: {
    seconds: 7, warm: 250, expose: '{ me, chunks: () => chunks, centre, height, eye, pad, gap: n => { gap = n }, engine }',
    start: () => { const g = window.game; Object.assign(g.me, { s: 770, x: g.centre(770), y: g.height(g.centre(770), 770), v: 26, air: false }); g.eye.set(g.me.x, g.me.y + 4, -g.me.s + 8) },
    play: (g, i = 0) => {
      const { me, pad } = g
      let best = -1e9, way = 0
      g.gap(78)
      for (let k = -4; k <= 4; k++) { const lane = me.x + k * 2.2; let good = -Math.abs(k) * .5 - Math.max(0, Math.abs(lane - g.centre(me.s + 16)) - 9) * 3; for (const c of g.chunks()) for (const o of c.items) if (!o.gone && o.s > me.s + 2 && o.s < me.s + 36) { const off = Math.abs(o.x - lane); if (['tree', 'rock', 'skier', 'ball'].includes(o.kind) && off < 2.6) good -= 80 / (1 + (o.s - me.s) * .1); if (['coin', 'ramp', 'rail', 'gate', 'snowman'].includes(o.kind) && off < 1.6) good += o.kind === 'coin' ? 3 : 12 } if (good > best) { best = good; way = k } }
      pad.keys.clear()
      if (!me.air) { if (way > 0) pad.keys.add('KeyD'); if (way < 0) pad.keys.add('KeyA'); if (i % 100 > 62) pad.keys.add('Space') } else { if (me.airTime < .62) pad.keys.add(i % 200 < 100 ? 'KeyD' : 'KeyW'); if (me.airTime > .16 && me.airTime < .8) pad.keys.add('ShiftLeft') }
    },
  },
  slice: {
    seconds: 7, warm: 120, expose: '{ things: () => things, place, strike, strokes, engine, rage, left: n => { left = n } }',
    start: () => window.game.rage(),
    play: (g, i = 0) => {
      const now = performance.now() / 1000, ready = g.things().filter(t => t.safe <= 0 && !t.depth && t.name !== 'bomb' && t.vy < 2.4 && t.y > -2.4)
      g.left(50)
      // One swing across everything that is up, drawn over a few frames the way a finger would.
      if (!g.swing && ready.length > (i % 90 > 60 ? 0 : 1)) { const x0 = Math.min(...ready.map(t => t.x - t.r)) - .8, x1 = Math.max(...ready.map(t => t.x + t.r)) + .8, y = ready.reduce((n, t) => n + t.y, 0) / ready.length, tilt = ((i * 37) % 10 - 5) * .16; g.swing = { x0: i % 2 ? x0 : x1, x1: i % 2 ? x1 : x0, y, tilt, at: 0, points: [], cut: new Set() } }
      const s = g.swing
      if (!s) return
      for (let k = 0; k < 3; k++) { const t = (s.at + k / 3) / 9, x = s.x0 + (s.x1 - s.x0) * t, y = s.y + s.tilt * (t - .5) * 4, [px, py] = g.place(x, y); s.points.push({ x: px, y: py, t: now }); for (const o of g.things()) if (!s.cut.has(o) && !o.depth && o.safe <= 0 && o.name !== 'bomb' && Math.hypot(o.x - x, o.y - y) < o.r) { s.cut.add(o); const w = Math.hypot(s.x1 - s.x0, s.tilt * 4); g.strike(o, (s.x1 - s.x0) / w, s.tilt * 4 / w, (y - o.y) / o.r * .5) } }
      g.strokes.set(1, { points: s.points.slice(-26) })
      if (++s.at > 9) g.swing = null
    },
  },
}
export const made = {
  // The game the film is about, exactly as the maker builds it from the answers on screen.
  rally: { seconds: 9, warm: 96, seed: 5, wish: { kind: 'kart', art: 'fox', scene: 'candy', style: 'toy', hard: 1, title: 'Sugar Rally' } },
  hopper: { seconds: 3, warm: 60, sample: 'made-hopper' },
}
export const assets = {
  covers: ['jump', 'kart', 'doom', 'space', 'golf', 'skate'], stickers: ['robot', 'dragon', 'fox', 'unicorn', 'panda', 'octopus'], scenes: ['meadow', 'snow', 'city', 'candy', 'desert', 'space'], coin: { art: 'fox', tint: '#ff5f8f' },
  // The light in the room while a game is being made. Every answer changes it.
  glows: { start: '#5b6cff', kind: '#ffb13d', hero: '#ff7a35', place: '#ff6fb5' },
}
