import { inkOf, PIX, type Style } from '../../../shared/maker/doc.ts'

export type RGB = [number, number, number]
export const rgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB
export const css = ([r, g, b]: RGB, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`
export const mix = (a: string, b: string, t: number) => {
  const from = rgb(a), to = rgb(b)
  return `#${from.map((n, i) => Math.round(n + (to[i] - n) * t).toString(16).padStart(2, '0')).join('')}`
}
export const lighten = (hex: string, t: number) => mix(hex, '#ffffff', t)
export const darken = (hex: string, t: number) => mix(hex, '#05060f', t)
export const luma = (hex: string) => { const [r, g, b] = rgb(hex); return (r * .299 + g * .587 + b * .114) / 255 }
export const lcdShades = (ground: string) => [mix(ground, '#0a140c', .84), mix(ground, '#0a140c', .5), mix(ground, '#ffffff', .12), mix(ground, '#ffffff', .52)]

export function sheet(w: number, h = w) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!] as const
}

const images = new Map<string, HTMLImageElement>()
function sticker(id: string) {
  let image = images.get(id)
  if (!image) {
    image = new Image()
    image.src = `/stickers/${id}.webp`
    images.set(id, image)
  }
  return image.complete && image.naturalWidth ? image : null
}
export const preload = (ids: string[]) => Promise.all(ids.filter(id => !/^p\d$/.test(id)).map(id => {
  if (sticker(id)) return
  const image = images.get(id)!
  return image.complete ? undefined : new Promise<void>(done => { image.addEventListener('load', () => done(), { once: true }); image.addEventListener('error', () => done(), { once: true }) })
}))

export function pixelCanvas(data: string) {
  const [canvas, c] = sheet(PIX)
  for (let i = 0; i < data.length; i++) if (data[i] !== '.') { c.fillStyle = inkOf(data[i]); c.fillRect(i % PIX, i / PIX | 0, 1, 1) }
  return canvas
}

export interface Sprite { image: HTMLCanvasElement; ghost: HTMLCanvasElement; tint: string; crisp: boolean; left: boolean; pad: number }
const leftFacing = new Set(['racer', 'car', 'taxi', 'police', 'bus', 'fireengine', 'truck', 'tractor', 'motorbike', 'helicopter', 'speedboat', 'train', 'scooter', 'runner', 'snowboarder', 'surfer', 'trex', 'dino', 'croc', 'snake', 'shark', 'fish', 'dolphin',
  'whale', 'duck', 'chicken', 'turtle', 'snail', 'hedgehog', 'eagle', 'blowfish', 'bee', 'dragon', 'unicorn'])
const sprites = new Map<string, Sprite>()

// The strongest hue, not the mean: a red car with blue windows should read as red.
function average(data: Uint8ClampedArray): string {
  const bins = Array.from({ length: 13 }, () => [0, 0, 0, 0])
  for (let i = 0; i < data.length; i += 16) if (data[i + 3] > 120) {
    const r = data[i], g = data[i + 1], b = data[i + 2], top = Math.max(r, g, b), span = top - Math.min(r, g, b)
    const hue = span < 26 ? 12 : Math.floor(((top === r ? (g - b) / span + 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4) % 6) * 2), weight = span < 26 ? 9 : span
    const bin = bins[hue]
    bin[0] += r * weight; bin[1] += g * weight; bin[2] += b * weight; bin[3] += weight
  }
  const [r, g, b, weight] = bins.sort((a, b) => b[3] - a[3])[0]
  return weight ? `#${[r, g, b].map(n => Math.round(n / weight).toString(16).padStart(2, '0')).join('')}` : '#9aa6d0'
}
const vivid = (hex: string) => {
  const c = rgb(hex), top = Math.max(...c, 1), low = Math.min(...c)
  return `#${c.map(n => Math.round(Math.min(255, ((n - low * .75) / (top - low * .75 || 1)) * 255)).toString(16).padStart(2, '0')).join('')}`
}

function outlined(source: HTMLCanvasElement, grow: number, colour: string, c2?: string) {
  const [canvas, c] = sheet(source.width + grow * 2, source.height + grow * 2), [shape, s] = sheet(canvas.width, canvas.height)
  s.drawImage(source, grow, grow)
  s.globalCompositeOperation = 'source-in'
  s.fillStyle = colour
  s.fillRect(0, 0, shape.width, shape.height)
  const steps = grow < 2 ? 8 : 20
  for (let i = 0; i < steps; i++) c.drawImage(shape, Math.cos(i / steps * 6.2832) * grow, Math.sin(i / steps * 6.2832) * grow)
  if (c2) { c.globalCompositeOperation = 'source-in'; c.fillStyle = c2; c.fillRect(0, 0, canvas.width, canvas.height); c.globalCompositeOperation = 'source-over' }
  return [canvas, c] as const
}

function shrink(source: CanvasImageSource, from: number, size: number) {
  let current: CanvasImageSource = source, width = from
  while (width / 2 > size) {
    const [half, h] = sheet(Math.round(width / 2))
    h.drawImage(current, 0, 0, half.width, half.height)
    current = half
    width = half.width
  }
  const [out, o] = sheet(size)
  o.drawImage(current, 0, 0, size, size)
  return [out, o] as const
}

function process(base: HTMLCanvasElement, style: Style, ground: string, drawn: boolean): Omit<Sprite, 'left' | 'ghost'> {
  const size = base.width, bc = base.getContext('2d')!, tint = average(bc.getImageData(0, 0, size, size).data)
  if (style === 'pixel' || style === 'lcd') {
    const n = drawn ? PIX : style === 'pixel' ? 22 : 18, [small, s] = drawn ? sheet(PIX) : shrink(base, size, n)
    if (drawn) s.drawImage(base, 0, 0, PIX, PIX)
    const pixels = s.getImageData(0, 0, n, n), d = pixels.data, shades = lcdShades(ground).map(rgb)
    for (let i = 0; i < d.length; i += 4) {
      d[i + 3] = d[i + 3] > 118 ? 255 : 0
      if (style === 'pixel') { if (!drawn) for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, Math.round((d[i + k] * 1.1 - 8) / 36) * 36) }
      else {
        const l = (d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114) / 255, x = i / 4 % n, y = i / 4 / n | 0
        const shade = shades[Math.max(0, Math.min(3, Math.floor(l * 3.7 + ((x + y) % 2 ? .22 : -.1))))]
        d[i] = shade[0]; d[i + 1] = shade[1]; d[i + 2] = shade[2]
      }
    }
    s.putImageData(pixels, 0, 0)
    const [image, c] = outlined(small, 1, style === 'lcd' ? lcdShades(ground)[0] : '#171325')
    c.drawImage(small, 1, 1)
    return { image, tint, crisp: true, pad: 1 / n }
  }
  const big = drawn ? 128 : 144, [large, l] = sheet(big)
  l.imageSmoothingEnabled = !drawn
  l.drawImage(base, 0, 0, big, big)
  if (style === 'toy') return { image: large, tint, crisp: false, pad: 0 }
  if (style === 'paper') {
    const [image, c] = outlined(large, 8, '#ffffff', '#fffdf6')
    c.drawImage(large, 8, 8)
    return { image, tint, crisp: false, pad: 8 / big }
  }
  const pixels = l.getImageData(0, 0, big, big), d = pixels.data, light = new Float32Array(big * big)
  for (let i = 0; i < light.length; i++) light[i] = d[i * 4 + 3] < 90 ? -1 : (d[i * 4] * .299 + d[i * 4 + 1] * .587 + d[i * 4 + 2] * .114) / 255
  const glow = rgb(vivid(tint)), hue = rgb(lighten(vivid(tint), .25))
  for (let y = 0; y < big; y++) for (let x = 0; x < big; x++) {
    const i = y * big + x
    if (light[i] < 0) { d[i * 4 + 3] = 0; continue }
    const edge = Math.min(1, (Math.abs((light[i + 2] ?? 0) - light[i]) + Math.abs((light[i + big * 2] ?? 0) - light[i])) * (style === 'neon' ? 2.6 : 3.4))
    d[i * 4 + 3] = 255
    if (style === 'neon') for (let k = 0; k < 3; k++) d[i * 4 + k] = d[i * 4 + k] * .34 + glow[k] * .06 + edge * (glow[k] * .7 + 70)
    else {
      const v = light[i], step = v > .78 ? 1.32 : v > .5 ? 1.12 : v > .24 ? .84 : .5, dots = v < .5 && v > .2 && (x + (y >> 2 & 1) * 4) % 8 < 4 && y % 8 < 4
      const grey = v * 255, dark = edge > .8 || v < .1
      for (let k = 0; k < 3; k++) d[i * 4 + k] = dark ? 20 : Math.max(0, Math.min(255, (grey + (d[i * 4 + k] - grey) * 1.45) * step * (dots ? .62 : 1)))
    }
  }
  l.putImageData(pixels, 0, 0)
  if (style === 'ink') {
    const [image, c] = outlined(large, 5, '#141218')
    c.drawImage(large, 5, 5)
    return { image, tint, crisp: false, pad: 5 / big }
  }
  const [image, c] = outlined(large, 3, css(hue))
  const [final, f] = sheet(image.width + 36)
  f.shadowColor = css(glow)
  f.shadowBlur = 16
  f.drawImage(image, 18, 18)
  f.drawImage(image, 18, 18)
  f.shadowBlur = 0
  c.clearRect(0, 0, 1, 1)
  f.drawImage(large, 21, 21)
  return { image: final, tint: css(glow), crisp: false, pad: 21 / big }
}

export function sprite(art: string, style: Style, ground: string, pixels: string[]): Sprite | null {
  const drawn = /^p\d$/.test(art), data = drawn ? pixels[Number(art[1])] : ''
  if (drawn && !data) return null
  const key = `${style}|${style === 'lcd' ? ground : ''}|${drawn ? data : art}`
  let found = sprites.get(key)
  if (found) return found
  let base: HTMLCanvasElement
  if (drawn) base = pixelCanvas(data)
  else {
    const image = sticker(art)
    if (!image) return null
    const [canvas, c] = sheet(192)
    c.drawImage(image, 0, 0, 192, 192)
    base = canvas
  }
  const made = process(base, style, ground, drawn), [ghost, g] = sheet(made.image.width, made.image.height)
  g.drawImage(made.image, 0, 0)
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, ghost.width, ghost.height)
  found = { ...made, ghost, left: leftFacing.has(art) }
  if (sprites.size > 400) sprites.clear()
  sprites.set(key, found)
  return found
}
