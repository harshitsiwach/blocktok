// Who plays each game for the camera, and the frame worth photographing. `play` works the same controls a player has.
export const builtIn = {
  strike: {
    kind: 'arcade', at: 74, expose: '{ me, spawn, foes: () => foes, rest: n => { rest = n }, pad, blast, swapTo, engine, clear: () => { foes.forEach(remove); foes = []; queue = [] } }',
    state: (g, e) => ({ me: g.me, foes: g.foes().map(({ kind, x, y, z, vx, vy, vz, hp, age, gun, charge }) => ({ kind, x, y, z, vx, vy, vz, hp, age, gun, charge })), score: e.hud.score, over: e.over }),
    start: g => {
      g.clear(); g.rest(99)
      // Out on the deck, with every kind of machine ahead and the open sea behind them.
      Object.assign(g.me, { x: 3, z: -4, yaw: .1, pitch: -.02 })
      for (const [kind, x, z] of [['skimmer', .4, -11], ['guard', 4.6, -11.6], ['lancer', -3.6, -15], ['burster', 1.6, -9.4], ['crawler', -1.6, -19], ['bruiser', 7, -13.4]]) g.spawn(kind, x, z)
    },
    play: (g, i) => {
      const { me, pad } = g
      me.hp = Math.max(me.hp, 82)
      pad.keys.clear()
      if (i < 90) pad.keys.add(i % 30 < 15 ? 'KeyA' : 'KeyD')
      me.yaw = .1 + Math.sin(i * .05) * .03; me.pitch = -.02
      pad.mouse = i > 64 && i % 40 > 24
      me.x = 3; me.z = -4
    },
  },
  powder: {
    kind: 'arcade', at: 380, expose: '{ me, chunks: () => chunks, centre, height, eye, pad, gap: n => { gap = n }, engine }',
    state: (g, e) => ({ me: g.me, items: g.chunks().map(c => c.items.map(({ kind, x, s, y, gone }) => [kind, x, s, y, gone])), score: e.hud.score, over: e.over }),
    start: g => { Object.assign(g.me, { s: 770, x: g.centre(770), y: g.height(g.centre(770), 770), v: 26, air: false }); g.eye.set(g.me.x, g.me.y + 4, -g.me.s + 8) },
    play: (g, i) => {
      const { me, pad } = g
      let best = -1e9, way = 0
      g.gap(78)
      for (let k = -4; k <= 4; k++) { const lane = me.x + k * 2.2; let good = -Math.abs(k) * .5 - Math.max(0, Math.abs(lane - g.centre(me.s + 16)) - 9) * 3; for (const c of g.chunks()) for (const o of c.items) if (!o.gone && o.s > me.s + 2 && o.s < me.s + 36) { const off = Math.abs(o.x - lane); if (['tree', 'rock', 'skier', 'ball'].includes(o.kind) && off < 2.6) good -= 80 / (1 + (o.s - me.s) * .1); if (['coin', 'ramp', 'rail', 'gate', 'snowman'].includes(o.kind) && off < 1.6) good += o.kind === 'coin' ? 3 : 12 } if (good > best) { best = good; way = k } }
      pad.keys.clear()
      if (!me.air) { if (way > 0) pad.keys.add('KeyD'); if (way < 0) pad.keys.add('KeyA'); if (i % 100 > 62) pad.keys.add('Space') } else { if (me.airTime < .62) pad.keys.add(i % 200 < 100 ? 'KeyD' : 'KeyW'); if (me.airTime > .16 && me.airTime < .8) pad.keys.add('ShiftLeft') }
    },
  },
  slice: {
    // Petals start anywhere. Give them fixed places, or the two versions draw on chance at different moments.
    settle: [['x: Math.random(), y: Math.random(), z: -2.6', 'x: (i * .618) % 1, y: (i * .37) % 1, z: -2.6'], ['s: .5 + Math.random(), a: Math.random()', 's: .5 + (i * .29) % 1, a: (i * .53) % 1']],
    kind: 'arcade', at: 250, expose: '{ things: () => things, place, strike, strokes, engine, rage, left: n => { left = n } }',
    state: (g, e) => ({ things: g.things().map(({ name, x, y, vx, vy, r, depth, safe }) => [name, x, y, vx, vy, r, depth, safe]), score: e.hud.score, over: e.over }),
    start: g => g.rage(),
    play: (g, i) => {
      const now = performance.now() / 1000, ready = g.things().filter(t => t.safe <= 0 && !t.depth && t.name !== 'bomb' && t.vy < 2.4 && t.y > -2.4)
      g.left(50)
      if (!g.swing && ready.length > 2 && i % 90 > 30) { const x0 = Math.min(...ready.map(t => t.x - t.r)) - .8, x1 = Math.max(...ready.map(t => t.x + t.r)) + .8, y = ready.reduce((n, t) => n + t.y, 0) / ready.length, tilt = ((i * 37) % 10 - 5) * .16; g.swing = { x0: i % 2 ? x0 : x1, x1: i % 2 ? x1 : x0, y, tilt, at: 0, points: [], cut: new Set() } }
      const s = g.swing
      if (!s) return
      for (let k = 0; k < 3; k++) { const t = (s.at + k / 3) / 9, x = s.x0 + (s.x1 - s.x0) * t, y = s.y + s.tilt * (t - .5) * 4, [px, py] = g.place(x, y); s.points.push({ x: px, y: py, t: now }); for (const o of g.things()) if (!s.cut.has(o) && !o.depth && o.safe <= 0 && o.name !== 'bomb' && Math.hypot(o.x - x, o.y - y) < o.r) { s.cut.add(o); const w = Math.hypot(s.x1 - s.x0, s.tilt * 4); g.strike(o, (s.x1 - s.x0) / w, s.tilt * 4 / w, (y - o.y) / o.r * .5) } }
      g.strokes.set(1, { points: s.points.slice(-26) })
      if (++s.at > 9) g.swing = null
    },
  },
  nova: {
    kind: 'classic', at: 560,
    play: (run, i) => {
      if (run.phase === 'countdown') return
      const f = run.sim, next = f.items.slice(f.cursor).filter(o => o.at - f.distance > 60 && o.at - f.distance < 2600), here = Math.round(f.x / 100)
      if (i % 9) return
      const cost = lane => next.reduce((n, o) => n + (o.lane !== lane ? 0 : o.kind === 'rock' ? 900 / (1 + (o.at - f.distance) * .002) : -60), Math.abs(lane - here) * 4), best = [-2, -1, 0, 1, 2].sort((a, b) => cost(a) - cost(b))[0]
      if (best !== here) run.action(Math.sign(best - here))
    },
  },
  stack: { kind: 'classic', at: 760, play: run => { const s = run.sim, b = s.moving, ok = Math.abs(b[s.axis] - s.top[s.axis]) < (s.height % 4 === 3 ? 90 : 26); if (ok && s.tick - s.lastDrop > 24 && s.height < 14) run.action(1) } },
  reef: { kind: 'classic', at: 300, play: (run, i) => { if (i % 75 !== 20) return; const s = run.sim; let best = 0, size = 0; for (let c = 0; c < s.board.length; c++) { const n = s.group(c).length; if (n > size) { size = n; best = c } } run.action(best + 1) } },
  beat: { kind: 'classic', at: 620, play: run => { const s = run.sim, n = s.notes[s.cursor]; if (run.phase === 'playing' && n && s.tick + 1 >= n.at - 1) run.action(n.lane + 1) } },
  hoops: { kind: 'classic', at: 262, play: run => { const s = run.sim; run.aiming = s.ready; if (s.ready) { run.aim = Math.round(s.rim); if (s.tick - s.released > 84) run.action(run.aim + 461) } } },
}
const maker = (at, more = {}) => ({ kind: 'maker', at, ...more })
export const makers = {
  'made-kart': maker(330), 'made-hopper': maker(200), 'made-golf': maker(60), 'made-rush': maker(260), 'made-doom': maker(200),
  'made-jump': maker(420), 'made-boss': maker(240), 'made-survivor': maker(420), 'made-skate': maker(300), 'made-space': maker(300), 'made-maze': maker(300), 'made-flap': maker(260),
  'made-bomber': maker(300), 'made-brick': maker(260), 'made-sling': maker(180), 'made-whack': maker(260), 'made-catch': maker(260), 'made-flip': maker(260),
}
