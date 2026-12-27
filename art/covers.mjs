import { writeFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

// Bakes a cover for every maker template from a few seconds of self-played gameplay:
//   node art/covers.mjs [made-boss ...]
const vite = await createServer({
  logLevel: 'error', cacheDir: resolve('.preview/covers-cache'), server: { port: 5198, fs: { allow: [resolve('.')] } },
  plugins: [{ name: 'blank', configureServer: server => void server.middlewares.use('/covers.html', (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>Covers</title>') }) }],
})
await vite.listen()
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage()
  await page.goto('http://localhost:5198/covers.html')
  const covers = await page.evaluate(async ([library, only]) => {
    const [{ samples, sampleOf }, { poster }] = await Promise.all([import(library), import('/src/maker/Cover.tsx')]), out = {}
    for (const id of Object.keys(samples).filter(id => !only.length || only.includes(id))) {
      const blob = await (await fetch(await poster(sampleOf(id), id, 800))).blob(), reader = new FileReader()
      out[id] = await new Promise(done => { reader.onload = () => done(reader.result.split(',')[1]); reader.readAsDataURL(blob) })
    }
    return out
  }, ['/@fs/' + resolve('shared/official.ts').replaceAll(sep, '/'), process.argv.slice(2)])
  for (const [id, data] of Object.entries(covers)) await writeFile(`client/public/arcade/${id}.webp`, Buffer.from(data, 'base64'))
  console.log(`${Object.keys(covers).length} covers`)
} finally { await browser.close(); await vite.close() }
