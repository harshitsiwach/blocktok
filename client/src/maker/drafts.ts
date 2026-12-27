import { CHUNK, colours, dress, LIMITS, readCreation, sideOnly, topOnly, loops, canSeeThroughEyes, type Creation, type Level, type Scene, type Style } from '../../../shared/maker/doc.ts'
import { remix, starterOf, starters } from '../../../shared/maker/starters.ts'

export interface Draft { id: string; starter: string; doc: Creation; edited: number; from?: string }

const KEY = 'blocktok:drafts'
export function loadDrafts(): Draft[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(saved) ? saved.flatMap((d: Draft) => { try { return [{ ...d, doc: readCreation(d.doc) }] } catch { return [] } }) : []
  } catch { return [] }
}
export function storeDrafts(drafts: Draft[]) {
  try { localStorage.setItem(KEY, JSON.stringify(drafts)); return true } catch { return false }
}
export function saveDraft(draft: Draft) { return storeDrafts([draft, ...loadDrafts().filter(d => d.id !== draft.id)].slice(0, 40)) }
export function dropDraft(id: string) { storeDrafts(loadDrafts().filter(d => d.id !== id)) }

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]
export const newDraft = (doc: Creation, starter = '', from?: string): Draft => ({ id: seed().toString(36), starter, doc, edited: Date.now(), ...(from ? { from } : {}) })
export function fromStarter(id: string): Draft { return newDraft(starterOf(id)!.make(seed()), id) }
// A finished game from a few choices, for people making their first one.
export interface Wish { kind: string; art: string; pixels?: string; scene: Scene; style: Style; hard: 0 | 1 | 2; title: string }
export function wish({ kind, art, pixels, scene, style, hard, title }: Wish): Draft {
  const base = starterOf(kind)!.make(seed()), [ground, block] = colours[scene], own = pixels ? `p${base.pixels.length}` : art, tapped = base.control === 'tap'
  const lives = tapped || base.control === 'aim' ? base.hero.lives + 1 - hard : [Math.min(9, base.hero.lives + 2), base.hero.lives, Math.max(1, base.hero.lives - 1)][hard], pace = (n: number) => Math.max(1, Math.min(10, n + hard - 1))
  return newDraft(readCreation({
    ...base, title: title.trim() || base.title, pixels: pixels ? [...base.pixels, pixels] : base.pixels, look: { ...base.look, scene, style, ground, block, dark: base.look.dark && base.view === 'eyes' }, hero: { ...base.hero, art: own, lives: Math.max(1, Math.min(9, lives)) },
    things: base.things.map((t, i) => ({ ...t, art: tapped && !i ? own : t.art, speed: t.touch === 'hurt' && t.move !== 'still' && t.move !== 'ball' ? pace(t.speed) : t.speed })),
  }), kind)
}
export function surprise(): Draft {
  const pool = starters.filter(s => !s.id.startsWith('blank')), pick = pool[seed() % pool.length], names = ['Turbo', 'Midnight', 'Tiny', 'Mega', 'Wobbly', 'Cosmic', 'Sneaky', 'Golden', 'Electric', 'Lost'], ends = ['Quest', 'Panic', 'Party', 'Rush', 'Trouble', 'Tales', 'Mayhem', 'Escape', 'Showdown', 'Club']
  const doc = remix(pick.make(seed()), seed())
  return newDraft({ ...doc, title: `${names[seed() % 10]} ${ends[seed() % 10]}` }, pick.id)
}

// One level of a game, dressed up as a game of its own so every editing tool works on it unchanged. The first level is the game itself.
export const viewLevel = (doc: Creation, at: number): Creation => { const level = at ? doc.more[at - 1] : undefined; if (!level) return doc; const { scene, ...rest } = level; return { ...doc, ...rest, look: dress(doc.look, scene) } }
const levelFrom = ({ w, h, map, start, places, look }: Creation): Level => ({ w, h, map, start, places, scene: look.scene })
export const putLevel = (doc: Creation, at: number, next: Creation): Creation => at ? { ...doc, more: doc.more.map((l, i) => i === at - 1 ? levelFrom(next) : l) } : { ...next, more: doc.more }
export const dropLevel = (doc: Creation, at: number): Creation => at ? { ...doc, more: doc.more.filter((_, i) => i !== at - 1) } : doc.more.length ? { ...viewLevel(doc, 1), more: doc.more.slice(1) } : doc
export const canGrow = (doc: Creation) => doc.goal.win !== 'endless' && doc.more.length < LIMITS.levels - 1
// The next level is a fresh layout when this kind of game can make one, and otherwise a copy to change.
export function addLevel(draft: Draft): Creation {
  const { doc } = draft, last = viewLevel(doc, doc.more.length), next = reshuffle({ ...draft, doc: last })
  return { ...doc, more: [...doc.more, levelFrom(next)] }
}

// A fresh layout of the same kind of level, keeping the look, hero and rules people already chose.
export function reshuffle(draft: Draft): Creation {
  const source = starterOf(draft.starter)?.make(seed())
  if (!source || source.control !== draft.doc.control) return draft.doc
  // Characters may have been renamed, reordered or deleted since, so match them up before placing any.
  const cast = draft.doc.things, now = source.things.map((t, i) => {
    const same = cast.findIndex(c => c.name === t.name)
    return same >= 0 ? same : cast[i]?.touch === t.touch ? i : -1
  })
  return { ...draft.doc, w: source.w, h: source.h, map: source.map, start: source.start, places: source.places.flatMap(([i, x, y]): [number, number, number][] => now[i] < 0 ? [] : [[now[i], x, y]]), loop: source.loop }
}

export function tidy(doc: Creation): Creation {
  const { control } = doc, side = sideOnly.includes(control) || (!topOnly.includes(control) && doc.side)
  const next: Creation = { ...doc, side, view: doc.view === 'eyes' && !canSeeThroughEyes(control) ? '3d' : doc.view, loop: loops.includes(control) ? doc.loop : 0 }
  if (next.hero.jumps === 0 && control !== 'dash') next.hero = { ...next.hero, jumps: 1 }
  // Repeating levels are built from pieces of one size.
  const even = (l: Creation) => next.loop && l.w % CHUNK ? resize(l, Math.min(LIMITS.maxW, Math.ceil(l.w / CHUNK) * CHUNK), l.h) : l
  return next.more.reduce((all, _, i) => putLevel(all, i + 1, even(viewLevel(all, i + 1))), even(next))
}

export function resize(doc: Creation, w: number, h: number): Creation {
  w = Math.max(LIMITS.minW, Math.min(LIMITS.maxW, w))
  h = Math.max(LIMITS.minH, Math.min(LIMITS.maxH, h))
  if (w * h > LIMITS.cells) return doc
  // Side views keep their floor, so rows are added and removed at the top.
  const shift = doc.side ? h - doc.h : 0, at = (x: number, y: number) => {
    const sy = y - shift
    if (sy < 0) return '.'
    if (x < doc.w && sy < doc.h) return doc.map[sy * doc.w + x]
    return doc.side ? sy < doc.h ? doc.map[sy * doc.w + doc.w - 1] : '#' : '.'
  }
  let map = ''
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) map += at(x, y)
  const inside = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h
  return { ...doc, w, h, map, start: [Math.min(w - 1, doc.start[0]), Math.max(0, Math.min(h - 1, doc.start[1] + shift))], places: doc.places.map(([i, x, y]): [number, number, number] => [i, x, y + shift]).filter(([, x, y]) => inside(x, y)) }
}

export function dropThing(doc: Creation, index: number): Creation {
  const move = (n: number) => n > index ? n - 1 : n, gone = (places: Creation['places']) => places.filter(([i]) => i !== index).map(([i, x, y]): [number, number, number] => [move(i), x, y])
  return {
    ...doc, things: doc.things.filter((_, i) => i !== index), places: gone(doc.places), more: doc.more.map(l => ({ ...l, places: gone(l.places) })),
    waves: doc.waves.filter(w => w.thing !== index).map(w => ({ ...w, thing: move(w.thing) })),
    rules: doc.rules.filter(r => !(['touch', 'zap', 'gone', 'half'].includes(r.when) && r.thing === index)).map(r => ({
      ...r, thing: r.thing === index ? 0 : move(r.thing), then: r.then.filter(t => !(['spawn', 'clear', 'turn'].includes(t.do) && (t.thing === index || (t.do === 'turn' && t.n === index)))).map(t => ({ ...t, thing: t.thing === index ? 0 : move(t.thing), n: t.do === 'turn' ? move(t.n) : t.n })),
    })),
  }
}

export function download(doc: Creation) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(doc)], { type: 'application/json' })), link = document.createElement('a')
  link.href = url
  link.download = `${doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game'}.blocktok.json`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export async function upload(file: File): Promise<Creation> {
  if (file.size > LIMITS.bytes * 2) throw new Error('That file is too big to be a BlockTok game.')
  let data: unknown
  try { data = JSON.parse(await file.text()) } catch { throw new Error('That is not a BlockTok game file.') }
  return readCreation(data)
}
