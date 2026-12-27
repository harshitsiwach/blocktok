// Records everything the launch film shows, straight from the app: gameplay, one exact 60th of a second at a time so slow frames never show,
// and the pictures its screens are built from.
//   node art/film/capture.mjs OUT_DIR [assets | clip ...]
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { arcade, assets, made } from './clips.mjs'
import { painter } from '../../server/painter.ts'

const [out = '.preview/film/assets', ...only] = process.argv.slice(2), size = { width: 720, height: 1280 }, ffmpeg = process.env.FFMPEG || 'ffmpeg', root = `/@fs/${resolve('.').split(sep).join('/')}`
mkdirSync(out, { recursive: true })
const page0 = body => `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><style>html,body,#root,body>canvas{height:100%;width:100%;margin:0;display:block}.mk-pad,.mk-stick,.mk-hud,.ar-banner,.ar-weapon,.ar-ticket,.ar-feed{display:none!important}</style>${body}`
const main = id => `import { createRoot } from 'react-dom/client'; import '/src/style.css'; import '/src/shell.css'; import { Frame } from '/src/play/Frame.tsx'
createRoot(document.getElementById('root')).render(<div style={{ position: 'fixed', inset: 0 }}><Frame id=${JSON.stringify(id)} auto best={0} exit={() => {}} onResult={() => {}}/></div>)`
// The games keep their state to themselves. For filming only, each hands over what its clip needs.
const vite = await createServer({
  logLevel: 'error', cacheDir: resolve('.preview/film/vite'), server: { port: 5195, host: '127.0.0.1', hmr: false },
  plugins: [{
    name: 'film', enforce: 'pre', resolveId: id => /^\/film-\w+\.tsx$/.test(id) ? resolve(`client${id}`) : undefined, load: id => { const name = id.match(/film-(\w+)\.tsx$/)?.[1]; return name && main(name) },
    transform: (code, id) => { const clip = arcade[id.match(/\/play\/(\w+)\.ts/)?.[1]]; return clip && code.replace(/\n {2}resize\(\)\n {2}return engine\n/, `\n  ;(window as any).game = ${clip.expose}\n  resize()\n  return engine\n`) },
    configureServer: server => void server.middlewares.use((req, res, next) => {
      const name = req.url.match(/^\/film\/(\w+)$/)?.[1]
      if (!name) return next()
      res.setHeader('Content-Type', 'text/html')
      res.end(page0(arcade[name] ? `<div id=root></div><script type=module src=/film-${name}.tsx></script>` : '<canvas></canvas>'))
    }),
  }],
})
await vite.listen()
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
// Time only moves when the camera says so.
const clock = () => {
  let now = 1000, calls = []
  performance.now = () => now
  window.requestAnimationFrame = run => (calls.push(run), calls.length)
  window.advance = () => { now += 1000 / 60; const due = calls; calls = []; for (const run of due) run(now) }
}
async function film(name, seconds, open, step) {
  const page = await (await browser.newContext({ viewport: size, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true })).newPage(), file = resolve(out, `${name}.mp4`)
  page.on('pageerror', e => console.log(name, e.message.slice(0, 200)))
  await open(page)
  const pipe = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '60', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '13', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709', '-r', '60', file], { stdio: ['pipe', 'inherit', 'inherit'] })
  for (let i = 0; i < seconds * 60; i++) {
    await step(page, i)
    if (!pipe.stdin.write(await page.screenshot({ type: 'jpeg', quality: 96 }))) await once(pipe.stdin, 'drain')
  }
  pipe.stdin.end()
  await once(pipe, 'close')
  await page.context().close()
  console.log(`${name}: ${seconds}s`)
}
// Cards, stickers and scenery exactly as the maker shows them, cut to size with their corners already round.
async function pictures() {
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:5195/film/assets')
  const made = await page.evaluate(async ([root, { covers, stickers, scenes, glows }]) => {
    const [{ backdrop }, { colours }, { marks }] = await Promise.all(['/src/maker/paint.ts', `${root}/shared/maker/doc.ts`, '/src/Share.tsx'].map(path => import(path))), out = {}
    const image = async src => { const i = new Image(); i.src = src; await i.decode(); return i }
    const card = (w, h, radius, draw) => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h; if (radius) { x.beginPath(); x.roundRect(0, 0, w, h, radius); x.clip() } x.imageSmoothingQuality = 'high'; draw(x); return c.toDataURL('image/png').split(',')[1] }
    const fit = (x, i, w, h) => { const k = Math.max(w / i.width, h / i.height); x.drawImage(i, (w - i.width * k) / 2, (h - i.height * k) / 2, i.width * k, i.height * k) }
    for (const id of covers) { const i = await image(`/arcade/made-${id}.webp`); out[`kind-${id}`] = card(560, 350, 40, x => fit(x, i, 560, 350)) }
    for (const id of stickers) { const i = await image(`/stickers/${id}.webp`); out[`hero-${id}`] = card(256, 256, 0, x => fit(x, i, 256, 256)) }
    for (const scene of scenes) { const b = backdrop({ style: 'toy', scene, ground: colours[scene][0] }); out[`place-${scene}`] = card(560, 350, 40, x => { for (const layer of [b.sky, b.far, b.near]) x.drawImage(layer, layer.width * .18, 0, layer.width * .6, layer.height, 0, 0, 560, 350); x.fillStyle = colours[scene][0]; x.fillRect(0, 310, 560, 40) }) }
    const logo = await image('/blocktok.svg')
    out.logo = card(512, 512, 0, x => x.drawImage(logo, 0, 0, 512, 512))
    // Shade that keeps words readable over any game.
    out.shade = card(8, 512, 0, x => { const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#05060f00'); g.addColorStop(.55, '#05060fa8'); g.addColorStop(1, '#05060ff2'); x.fillStyle = g; x.fillRect(0, 0, 8, 512) })
    out.shadetop = card(8, 512, 0, x => { const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#05060fd9'); g.addColorStop(.5, '#05060f80'); g.addColorStop(1, '#05060f00'); x.fillStyle = g; x.fillRect(0, 0, 8, 512) })
    // A little noise keeps wide, dark gradients from showing steps once the film is compressed.
    for (const [name, colour] of Object.entries(glows)) out[`glow-${name}`] = card(640, 640, 0, x => {
      const pixels = x.createImageData(640, 640), rgb = [1, 3, 5].map(i => parseInt(colour.slice(i, i + 2), 16))
      for (let i = 0; i < 640 * 640; i++) { const far = Math.min(1, Math.hypot(i % 640 - 319.5, (i / 640 | 0) - 319.5) / 320), fall = (1 - far * far) ** 2; pixels.data.set([...rgb, Math.max(0, 24 * fall + (Math.random() - .5) * 1.6)], i * 4) }
      x.putImageData(pixels, 0, 0)
    })
    const send = ['M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z', 'M20.7 3.3 9.34 14.66']
    for (const place of ['x', 'reddit', 'telegram', 'whatsapp']) out[`to-${place}`] = card(192, 192, 0, x => {
      x.fillStyle = '#0c0f1de6'; x.beginPath(); x.arc(96, 96, 94, 0, 7); x.fill(); x.strokeStyle = '#ffffff40'; x.lineWidth = 3; x.stroke()
      x.translate(96, 96); x.scale(4.1, 4.1); x.translate(-12, -12); x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 2; x.lineCap = x.lineJoin = 'round'
      if (marks[place]) x.fill(new Path2D(marks[place])); else for (const line of send) x.stroke(new Path2D(line))
    })
    // The rim is just wide enough to cover the square corners of the picture behind it.
    out.bezel = card(580, 1000, 0, x => { x.fillStyle = '#23284a'; x.beginPath(); x.roundRect(0, 0, 580, 1000, 62); x.fill(); x.fillStyle = '#0d0f1c'; x.beginPath(); x.roundRect(3, 3, 574, 994, 59); x.fill(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.roundRect(20, 20, 540, 960, 42); x.fill() })
    return out
  }, [root, assets])
  for (const [name, data] of Object.entries(made)) writeFileSync(resolve(out, `${name}.png`), Buffer.from(data, 'base64'))
  const brush = painter()
  writeFileSync(resolve(out, 'coin.png'), await brush.paint('coin', { kind: 'badge', ...assets.coin, shape: 'coin', size: 512 }))
  await brush.close()
  await page.close()
  console.log(`${Object.keys(made).length + 1} pictures`)
}
try {
  if (!only.length || only.includes('assets')) await pictures()
  for (const [name, clip] of Object.entries(arcade)) if (!only.length || only.includes(name)) await film(name, clip.seconds, async page => {
    await page.addInitScript(clock)
    await page.goto(`http://127.0.0.1:5195/film/${name}`)
    await page.waitForFunction(() => window.game, undefined, { timeout: 90_000, polling: 100 })
    for (let i = 0; i < 30; i++) { await page.evaluate(() => window.advance()); await page.waitForTimeout(8) }
    await page.evaluate(clip.start)
    for (let i = 0; i < clip.warm; i++) await page.evaluate(run => { (0, eval)(`(${run})`)(window.game); window.advance() }, String(clip.play))
  }, (page, i) => page.evaluate(([run, i]) => { (0, eval)(`(${run})`)(window.game, i); window.advance() }, [String(clip.play), i]))
  for (const [name, clip] of Object.entries(made)) if (!only.length || only.includes(name)) await film(name, clip.seconds, async page => {
    await page.goto(`http://127.0.0.1:5195/film/${name}`)
    await page.evaluate(async ([root, clip]) => {
      const [{ sampleOf }, { levelsOf }, { World }, { pilot }, { openView, artOf }, { preload }, { wish }] = await Promise.all([`${root}/shared/official.ts`, `${root}/shared/maker/doc.ts`, `${root}/shared/maker/engine.ts`, `${root}/shared/maker/pilot.ts`, '/src/maker/Player.tsx', '/src/maker/art.ts', '/src/maker/drafts.ts'].map(path => import(path)))
      const doc = clip.wish ? wish(clip.wish).doc : levelsOf(sampleOf(clip.sample))[clip.level ?? 0]
      await preload(artOf(doc))
      const view = await openView(document.querySelector('canvas'), doc, {}), world = new World(doc, clip.seed ?? 5)
      window.tick = () => { if (!world.over) world.step(pilot(world)); for (const m of world.moments) view.burst(m, world); world.moments.length = 0; view.frame(world, 1 / 60) }
      for (let i = 0; i < (clip.warm ?? 0); i++) window.tick()
    }, [root, clip])
  }, page => page.evaluate(() => window.tick()))
} finally { await browser.close(); await vite.close() }
