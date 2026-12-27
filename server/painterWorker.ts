import { createCanvas, GlobalFonts, Image, Path2D, type SKRSContext2D } from '@napi-rs/canvas'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parentPort } from 'node:worker_threads'
import type { Creation } from '../shared/maker/doc.ts'
import type { Picture } from './painter.ts'

// The maker's own drawing code, given just enough of a browser to run here. Pictures are always drawn from checked game data, never uploaded.
const root = [resolve(import.meta.dirname, '../dist'), resolve(import.meta.dirname, '../client/public')].find(dir => existsSync(join(dir, 'stickers')))!
const load = Object.getOwnPropertyDescriptor(Image.prototype, 'src')!.set!
class LocalImage extends Image {
  constructor() {
    super()
    Object.defineProperty(this, 'src', { set: (from: string) => load.call(this, readFileSync(join(root, from.replace(/^\//, '')))) })
  }
}
Object.assign(globalThis, { document: { createElement: () => createCanvas(1, 1) }, Image: LocalImage, Path2D, devicePixelRatio: 1 })
for (const face of ['italic', 'normal']) { const file = resolve(import.meta.dirname, `../node_modules/@fontsource-variable/exo-2/files/exo-2-latin-wght-${face}.woff2`); if (existsSync(file)) GlobalFonts.registerFromPath(file, 'Exo') }

const { preload, pixelCanvas } = await import('../client/src/maker/art.ts'), { FlatView } = await import('../client/src/maker/flat.ts'), { highlight } = await import('../client/src/maker/highlight.ts')
const { World } = await import('../shared/maker/engine.ts'), { pilot } = await import('../shared/maker/pilot.ts')

const picture = async (art: string) => {
  if (art.length > 100) return pixelCanvas(art) as unknown as Image
  const image = new LocalImage()
  image.src = `/stickers/${art}.webp`
  if (!image.complete) await image.decode()
  return image
}
async function scene(c: SKRSContext2D, doc: Creation, w: number, h: number) {
  const flat = { ...doc, view: 'flat' as const, more: [] }, canvas = Object.assign(createCanvas(w, h), { clientWidth: w, clientHeight: h })
  await preload([...new Set([doc.hero.art, doc.hero.shot, 'bomb', ...doc.things.map(t => t.art)])])
  const view = new FlatView(canvas as unknown as HTMLCanvasElement, { still: true }), world = new World(flat, 11), until = highlight(flat)
  for (let i = 0; i <= until; i++) { world.step(pilot(world)); world.moments.length = 0 }
  world.dark = false
  for (let i = 0; i < 3; i++) view.frame(world, .05)
  c.drawImage(canvas, 0, 0, w, h)
}
function fit(c: SKRSContext2D, text: string, size: number, room: number) {
  do c.font = `italic 900 ${size}px Exo`; while (c.measureText(text).width > room && (size -= 4) > 26)
}
async function cover({ title, by, doc, image }: Extract<Picture, { kind: 'cover' }>) {
  const w = 1200, h = 630, canvas = createCanvas(w, h), c = canvas.getContext('2d')
  if (doc) await scene(c, doc, w, h)
  else if (image) {
    const art = new LocalImage()
    art.src = image
    if (!art.complete) await art.decode()
    const s = Math.max(w / art.width, h / art.height)
    c.drawImage(art, (w - art.width * s) / 2, (h - art.height * s) / 2, art.width * s, art.height * s)
  }
  const shade = c.createLinearGradient(0, h * .36, 0, h)
  shade.addColorStop(0, '#06081400'); shade.addColorStop(1, '#060814ee')
  c.fillStyle = shade
  c.fillRect(0, 0, w, h)
  c.fillStyle = '#ffffff'
  c.shadowColor = '#000a'; c.shadowBlur = 18
  fit(c, title, 104, w - 120)
  c.fillText(title, 56, h - 100)
  c.shadowBlur = 0
  c.font = 'italic 700 34px Exo'
  c.fillStyle = '#ffd34d'
  c.fillText(`Play it on BlockTok${by ? `  /  by ${by}` : ''}`, 58, h - 46)
  return canvas.encode('png')
}
async function badge({ art, tint, shape, size: s = 512 }: Extract<Picture, { kind: 'badge' }>) {
  const canvas = createCanvas(s, s), c = canvas.getContext('2d'), glow = c.createRadialGradient(s * .36, s * .28, 10, s / 2, s / 2, s * .74)
  glow.addColorStop(0, '#ffffff'); glow.addColorStop(.12, tint); glow.addColorStop(1, '#14162a')
  c.fillStyle = shape === 'coin' ? '#0000' : glow
  c.fillRect(0, 0, s, s)
  if (shape === 'coin') for (const [r, colour] of [[.49, tint], [.42, '#0004'], [.4, tint], [.39, '#0006']] as const) { c.fillStyle = colour; c.beginPath(); c.arc(s / 2, s / 2, s * r, 0, 7); c.fill() }
  c.imageSmoothingEnabled = art.length < 100
  c.shadowColor = '#0008'; c.shadowBlur = 24; c.shadowOffsetY = 12
  const size = s * (shape === 'coin' ? .5 : .66)
  c.drawImage(await picture(art), (s - size) / 2, (s - size) / 2, size, size)
  return canvas.encode('png')
}
parentPort!.on('message', async (job: Picture) => {
  try { parentPort!.postMessage({ value: job.kind === 'cover' ? await cover(job) : await badge(job) }) } catch (e) { parentPort!.postMessage({ error: e instanceof Error ? e.message : 'failed' }) }
})
