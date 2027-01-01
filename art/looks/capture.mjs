// Plays every game with the same seed and the same inputs, one exact 60th of a second at a time, and photographs it.
// Because nothing is left to chance, the same frame can be taken from two versions of the code, or with the look held back at any layer.
//   node art/looks/capture.mjs shots OUT_DIR [--root DIR] [--steps 0-9|3,4] [--size 1280x720] [--frames 90,200] [game ...]
//   node art/looks/capture.mjs trace OUT.json [--root DIR] [game ...]     what happened in the round, to prove two versions play the same
//   node art/looks/capture.mjs speed OUT.json [--size 1920x1080] [game ...]  how long a frame really takes
// `--root` points at another version, for example one made with: git worktree add .preview/before 04d38a1
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { builtIn, makers } from './games.mjs'

const [mode, out, ...rest] = process.argv.slice(2), options = {}, only = []
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) options[rest[i].slice(2)] = rest[++i]; else only.push(rest[i])
const base = resolve(options.root ?? '.'), root = `/@fs/${base.split(sep).join('/')}`, [width, height] = (options.size ?? '1280x720').split('x').map(Number), ratio = Number(options.ratio ?? 1)
const span = text => text.split(',').flatMap(part => { const [a, b = a] = part.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i) })
const steps = options.steps ? span(options.steps) : [9], layers = ['models', 'surfaces', 'sky', 'water', 'lamp', 'rain', 'mist', 'bloom', 'grade']
const names = [...Object.keys(builtIn), ...Object.keys(makers)].filter(name => !only.length || only.includes(name))

const blank = body => `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><style>html,body,#root{height:100%;margin:0;background:#000;overflow:hidden}body>canvas,#stage,#stage>canvas{position:absolute;inset:0;width:100%;height:100%;display:block}.hud,.mk-hud,.instruction,.drop-floor,.pads{visibility:hidden!important}.hud .field,.hud .scene3d{visibility:visible!important}</style>${body}`
const vite = await createServer({
  configFile: false, root: resolve(base, 'client'), logLevel: 'error', cacheDir: resolve(`.preview/looks/vite-${base === resolve('.') ? 'now' : 'old'}`), resolve: { dedupe: ['react', 'react-dom', 'three'] },
  server: { port: Number(options.port ?? (base === resolve('.') ? 5185 : 5186)), host: '127.0.0.1', hmr: false, fs: { allow: [resolve('.')] } }, optimizeDeps: { entries: [], include: ['react', 'react-dom/client', 'react/jsx-dev-runtime', 'lucide-react', 'three'] },
  plugins: [{
    name: 'looks', enforce: 'pre', resolveId: id => id === '/looks-classic.tsx' ? resolve(base, 'client/looks-classic.tsx') : undefined,
    load: id => id.endsWith('looks-classic.tsx') ? `import { createRoot } from 'react-dom/client'; import '/src/style.css'; import '/src/shell.css'; import Practice from '/src/Practice.tsx'
(window as any).open = (id: string) => createRoot(document.getElementById('root')!).render(<div style={{ position: 'fixed', inset: 0 }}><Practice id={id as never} best={0} exit={() => {}} retry={() => {}} onResult={() => {}} actions={null}/></div>)` : undefined,
    // The games keep their state to themselves. For the camera only, each hands over what its script needs.
    transform: (code, id) => {
      // three.js names every object by chance. That must not use up the game's own luck.
      if (code.includes('function generateUUID')) return code.replace(/Math\.random\(\) \* (0xffffffff|4294967295) \| 0/g, '(globalThis.spare = ((globalThis.spare ?? 7) * 16807 + 11) % 2147483647)')
      const name = id.match(/\/play\/(\w+)\.ts/)?.[1]
      for (const [was, now] of builtIn[name]?.settle ?? []) code = code.replace(was, now)
      if (builtIn[name]?.expose) return code.replace(/\r?\n {2}resize\(\)\r?\n {2}return engine\r?\n/, `\n  ;(window as any).game = ${builtIn[name].expose}\n  resize()\n  return engine\n`)
      if (id.includes('/src/Practice.tsx')) return code.replace('set(run)', 'set(run);(window as any).run=run')
    },
    configureServer: server => void server.middlewares.use((req, res, next) => {
      const kind = req.url.match(/^\/looks\/(\w+)/)?.[1]
      if (!kind) return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(blank(kind === 'classic' ? '<div id=root></div><script type=module src=/looks-classic.tsx></script>' : '<div id=stage><canvas></canvas></div>'))
    }),
  }],
})
await vite.listen()
const site = `http://127.0.0.1:${vite.config.server.port}`, browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', ...(mode === 'speed' ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])] })

// Time stands still until it is told to move, and chance always falls the same way.
const still = ([held, layers]) => {
  let now = 1000, calls = [], n = 1
  const real = performance.now.bind(performance)
  performance.now = () => now
  window.realTime = real
  window.requestAnimationFrame = run => (calls.push(run), calls.length)
  window.cancelAnimationFrame = () => { calls = [] }
  window.advance = () => { now += 1000 / 60; const due = calls; calls = []; for (const run of due) run(now) }
  window.pass = () => { now += 1000 / 60 }
  Math.random = () => { n = n + 0x6d2b79f5 | 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  window.chance = () => n
  // Building a scene may use chance in one version and not in another. The round starts from the same number in both.
  window.reseed = () => { n = 4242 }
  crypto.getRandomValues = list => { for (let i = 0; i < list.length; i++) list[i] = 77 + i; return list }
  // Everything up to the held layer is on, everything after it is off.
  window.stormLook = Object.fromEntries(layers.slice(1).map((name, i) => [name, i + 1 < held ? 1 : 0]))
}
async function open(name, held) {
  const game = builtIn[name] ?? makers[name], page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: ratio, ...(options.touch ? { isMobile: true, hasTouch: true } : {}) })).newPage()
  page.on('pageerror', e => console.log(`${name}: ${e.message.slice(0, 300)}`))
  page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|favicon|bigint|404|useProgram|too many errors|X4122|X4008|Multiple instances/.test(m.text())) console.log(`${name}: ${m.text().slice(0, 1600)}`) })
  await page.addInitScript(still, [held, layers])
  const classic = game.kind === 'classic'
  await page.goto(`${site}/looks/${classic ? 'classic' : 'stage'}`)
  if (classic) {
    await page.waitForFunction(() => window.open && document.getElementById('root'), undefined, { polling: 50 })
    await page.evaluate(id => window.open(id), name)
    await page.waitForFunction(() => window.run, undefined, { polling: 50, timeout: 60_000 })
    if (name !== 'nova' && base === resolve('.')) await page.waitForFunction(() => document.querySelector('.field.ready'), undefined, { polling: 50, timeout: 60_000 })
  } else if (game.kind === 'arcade') await page.evaluate(async name => {
    const quiet = new Proxy({}, { get: () => () => {} }), build = (await import(`/src/play/${name}.ts`))[name], root = document.getElementById('stage')
    window.engine = await build({ root, canvas: root.querySelector('canvas'), sound: quiet, touch: matchMedia('(pointer: coarse)').matches, calm: false })
    await window.engine.ready?.()
    // The title screen always comes before a round.
    window.engine.frame(1 / 60, 'demo')
    window.reseed()
    window.engine.begin()
  }, name)
  else await page.evaluate(async ([root, id, level, seed]) => {
    const [{ sampleOf }, { levelsOf }, { World }, { pilot }, { openView, artOf }, { preload }] = await Promise.all([`${root}/shared/official.ts`, `${root}/shared/maker/doc.ts`, `${root}/shared/maker/engine.ts`, `${root}/shared/maker/pilot.ts`, '/src/maker/Player.tsx', '/src/maker/art.ts'].map(path => import(path)))
    const doc = levelsOf(sampleOf(id))[level ?? 0]
    await preload(artOf(doc))
    const view = await openView(document.querySelector('canvas'), doc, {}), world = new World(doc, seed ?? 11)
    Object.assign(window, { view, world, tick: () => { if (!world.over) world.step(pilot(world)); for (const m of world.moments) view.burst(m, world); world.moments.length = 0; view.frame(world, 1 / 60) } })
  }, [root, name, game.level, game.seed])
  // Fonts, pictures and textures have to be there before the first frame counts.
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode().catch(() => {}))) })
  await page.waitForTimeout(500)
  await page.evaluate(([kind, start]) => { window.reseed(); if (kind !== 'maker' && start) (0, eval)(`(${start})`)(window.game ?? window.run) }, [game.kind, game.start && String(game.start)])
  return page
}
const play = (page, game, from, to) => page.evaluate(([kind, play, from, to]) => {
  const run = play && (0, eval)(`(${play})`)
  for (let i = from; i < to; i++) {
    if (kind === 'maker') { window.pass(); window.tick() }
    else if (kind === 'arcade') { run?.(window.game, i); window.pass(); window.engine.frame(1 / 60, 'live') }
    else { run?.(window.run, i); window.advance() }
  }
}, [game.kind, game.play && String(game.play), from, to])

const report = {}
try {
  for (const name of names) {
    const game = builtIn[name] ?? makers[name]
    if (mode === 'shots') for (const step of steps) {
      const page = await open(name, step), dir = resolve(out, name), frames = options.frames?.split(',').map(Number) ?? [game.at]
      mkdirSync(dir, { recursive: true })
      let at = 0
      for (const frame of frames) {
        await play(page, game, at, at = frame)
        await page.screenshot({ path: resolve(dir, `${options.label ?? step}${frames.length > 1 ? `-${frame}` : ''}.png`) })
      }
      await page.context().close()
    }
    if (mode === 'trace') {
      const page = await open(name, 9), rows = []
      for (let at = 0; at < game.at + 240; at += 30) {
        await play(page, game, at, at + 30)
        rows.push(await page.evaluate(([kind, state]) => {
          const plain = (_, v) => v && typeof v === 'object' && ('isObject3D' in v || v instanceof Node || 'isMaterial' in v) ? undefined : typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v instanceof Set ? [...v] : typeof v === 'function' ? undefined : v
          const now = kind === 'maker' ? (({ hero, actors, shots, total, tick }) => ({ hero, actors, shots, total, tick }))(window.world) : kind === 'classic' ? window.run.sim : (0, eval)(`(${state})`)(window.game, window.engine)
          return `${kind === 'maker' ? 0 : window.chance()} ${JSON.stringify(now, plain)}`
        }, [game.kind, game.state && String(game.state)]))
      }
      report[name] = rows
      await page.context().close()
    }
    if (mode === 'speed') {
      const page = await open(name, 9)
      await play(page, game, 0, game.at)
      report[name] = await page.evaluate(([kind, play, from, count]) => {
        const run = play && (0, eval)(`(${play})`), times = [], gls = [...document.querySelectorAll('canvas')].map(c => { try { return c.getContext('webgl2') } catch { return null } }).filter(Boolean), pixel = new Uint8Array(4)
        // Getting here drew hundreds of frames in one go. Let the graphics card catch up before the clock starts.
        const wait = () => { for (const gl of gls) { const was = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, was) } }
        wait()
        for (let i = from; i < from + count; i++) {
          const t = window.realTime()
          if (kind === 'maker') { window.pass(); window.tick() } else if (kind === 'arcade') { run?.(window.game, i); window.pass(); window.engine.frame(1 / 60, 'live') } else { run?.(window.run, i); window.advance() }
          const cpu = window.realTime() - t
          // Reading one pixel back waits for the graphics card to finish the whole frame.
          wait()
          times.push([window.realTime() - t, cpu])
        }
        const sorted = k => times.map(t => t[k]).sort((a, b) => a - b), pick = (list, p) => Math.round(list[Math.floor((list.length - 1) * p)] * 100) / 100, whole = sorted(0), cpu = sorted(1)
        return { median: pick(whole, .5), p95: pick(whole, .95), worst: pick(whole, 1), cpu: pick(cpu, .5) }
      }, [game.kind, game.play && String(game.play), game.at, 240])
      console.log(name.padEnd(14), JSON.stringify(report[name]))
      await page.context().close()
    }
    if (mode !== 'speed') console.log(name)
  }
  if (mode !== 'shots') writeFileSync(out, JSON.stringify(report))
} finally { await browser.close(); await vite.close() }
