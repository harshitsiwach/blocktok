import { inkKey, inks, PIX } from '../../../shared/maker/doc.ts'
import { rgb, sheet } from './art.ts'

const palette = inks.map(rgb), S = PIX * 8
const near = (a: number[], b: number[]) => { const r = (a[0] + b[0]) / 2; return (2 + r / 256) * (a[0] - b[0]) ** 2 + 4 * (a[1] - b[1]) ** 2 + (2 + (255 - r) / 256) * (a[2] - b[2]) ** 2 }

// Turns any picture into one of the maker's own drawings: 16 squares across, in the maker's colours. The picture itself never leaves the device.
export async function drawingFrom(file: File): Promise<string> {
  if (file.size > 20_000_000) throw Error('That picture is too big.')
  const image = await createImageBitmap(file).catch(() => { throw Error('That file is not a picture.') }), [, c] = sheet(S), k = S / Math.max(image.width, image.height)
  c.imageSmoothingQuality = 'high'
  c.drawImage(image, (S - image.width * k) / 2, (S - image.height * k) / 2, image.width * k, image.height * k)
  const shot = c.getImageData(0, 0, S, S), d = shot.data, at = (x: number, y: number) => (y * S + x) * 4
  // A plain backdrop is not part of the hero. Peel it off from the edges inwards.
  const x0 = Math.ceil((S - image.width * k) / 2), y0 = Math.ceil((S - image.height * k) / 2), corners = [[x0 + 1, y0 + 1], [S - x0 - 2, y0 + 1], [x0 + 1, S - y0 - 2], [S - x0 - 2, S - y0 - 2]].map(([x, y]) => [...d.slice(at(x, y), at(x, y) + 4)])
  if (corners.every(p => p[3] > 200 && near(p, corners[0]) < 2600)) {
    const queue: [number, number][] = [], seen = new Uint8Array(S * S)
    for (let i = 0; i < S; i++) queue.push([i, y0], [i, S - y0 - 1], [x0, i], [S - x0 - 1, i])
    while (queue.length) {
      const [x, y] = queue.pop()!
      if (x < 0 || y < 0 || x >= S || y >= S || seen[y * S + x]) continue
      const i = at(x, y)
      if (d[i + 3] > 10 && near([d[i], d[i + 1], d[i + 2]], corners[0]) > 3600) continue
      seen[y * S + x] = 1
      d[i + 3] = 0
      queue.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    }
  }
  let left = S, right = 0, top = S, low = 0
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d[at(x, y) + 3] > 90) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); low = Math.max(low, y) }
  if (right - left < 4 || low - top < 4) throw Error('That picture looks empty. Try one with a clear subject.')
  const size = Math.max(right - left, low - top) + 1, ox = (left + right + 1 - size) / 2, oy = (top + low + 1 - size) / 2
  let out = ''
  for (let py = 0; py < PIX; py++) for (let px = 0; px < PIX; px++) {
    // The colour most of a square agrees on, so edges stay crisp instead of turning to mud.
    const votes = new Map<number, number>()
    let solid = 0, all = 0
    for (let y = Math.floor(oy + py * size / PIX); y < oy + (py + 1) * size / PIX; y++) for (let x = Math.floor(ox + px * size / PIX); x < ox + (px + 1) * size / PIX; x++) {
      all++
      const i = at(x, y)
      if (x < 0 || y < 0 || x >= S || y >= S || d[i + 3] < 110) continue
      solid++
      const colour = [d[i], d[i + 1], d[i + 2]], ink = palette.reduce((best, p, n) => near(p, colour) < near(palette[best], colour) ? n : best, 0)
      votes.set(ink, (votes.get(ink) ?? 0) + 1)
    }
    out += solid * 2 < all ? '.' : inkKey([...votes].sort((a, b) => b[1] - a[1])[0][0])
  }
  if (!/[^.]/.test(out)) throw Error('That picture looks empty. Try one with a clear subject.')
  return out
}
