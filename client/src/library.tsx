import { createContext, useContext } from 'react'
import type { GameId } from '../../shared/catalog.ts'
import type { Creation } from '../../shared/maker/doc.ts'
import { isSample, official, sampleOf, samples } from '../../shared/official.ts'
import type { Game, Tally } from './maker/api.ts'
import type { Token } from './postCredentials.ts'
import type { Session } from './session.tsx'
import type { WalletPort } from './sol.ts'

export interface Entry { target: string; title: string; by: string; genre: string; about: string; cover?: string; doc?: Creation; made?: Game }

export function genreOf({ control, view, side, hero, things }: Creation): string {
  switch (control) {
    case 'run': return 'Platformer'
    case 'dash': return 'Endless runner'
    case 'fly': return 'Flying'
    case 'walk': return view === 'eyes' ? 'First person' : hero.power === 'none' ? 'Adventure' : 'Action'
    case 'step': return 'Hopper'
    case 'drive': return 'Racing'
    case 'slide': return things.some(t => t.move === 'ball') ? 'Brick breaker' : hero.power === 'none' ? 'Arcade' : 'Shooter'
    case 'aim': return side ? 'Physics' : 'Sports'
    case 'tap': return 'Reflex'
  }
}

const shelf = new Map<string, Entry>()
export function originalOf(target: string): Entry | undefined {
  let entry = shelf.get(target)
  if (entry) return entry
  if (isSample(target)) {
    const doc = sampleOf(target)
    entry = { target, title: doc.title, by: 'BlockTok', genre: samples[target].type, about: doc.about, cover: `/arcade/${target}.webp`, doc }
  } else if (Object.hasOwn(official, target)) {
    const { name, genre, about } = official[target as GameId]
    entry = { target, title: name, by: 'BlockTok', genre, about, cover: target === 'nova' ? '/orbit.webp' : `/arcade/${target}.webp` }
  } else return
  shelf.set(target, entry)
  return entry
}
const made = new Map<number, Entry>()
export function entryOf(game: Game): Entry {
  const old = made.get(game.id)
  // Keep the same object while the game itself is unchanged, so covers do not restart on every refresh.
  // Lists read before the wallet is confirmed cannot say what is yours. Once known, it stays known until sign-out.
  if (old?.made && old.made.coin?.id === game.coin?.id && old.made.items === game.items && (old.made.mine || !game.mine) && JSON.stringify(old.made.doc) === JSON.stringify(game.doc)) return old
  const entry = { target: String(game.id), title: game.title, by: game.author, genre: genreOf(game.doc), about: game.doc.about, doc: game.doc, made: game }
  made.set(game.id, entry)
  return entry
}
export const forgetEntries = () => made.clear()
export const tallyOf = (g: Game | Tally): Tally => ({ target: 'target' in g ? g.target : String(g.id), likes: g.likes, liked: g.liked, players: g.players, comments: g.comments })

const BESTS = 'blocktok:bests'
export function bests(): Record<string, { score: number; title: string }> {
  try { return JSON.parse(localStorage.getItem(BESTS) || '{}') } catch { return {} }
}
export function keepBest({ target, title }: Entry, score: number) {
  const all = bests()
  if (all[target] && all[target].score >= score) return
  try { localStorage.setItem(BESTS, JSON.stringify({ ...all, [target]: { score, title } })) } catch { /* Private browsing. */ }
}

export const compact = (n: number) => n < 1000 ? String(n) : Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
// Facts the server writes into the page, like its public address.
export const meta = (name: string) => document.querySelector<HTMLMetaElement>(`meta[name=blocktok-${name}]`)?.content ?? ''
const home = () => { const origin = meta('origin'); return origin.startsWith('https://') ? origin : location.origin }
export const playLink = (target: string) => `${home()}/play/${target}`

export interface Social {
  session: Session
  // True where nobody can sign in, like a game framed on another site.
  plain: boolean
  token: Token
  wallet?: WalletPort
  launching: boolean
  // Goes up whenever something was launched, bought or sold, so lists know to look again.
  changed: number
  touch: () => void
  mint: (entry: Entry) => void
  stock: (entry: Entry) => void
  shop: (entry: Entry) => void
  wallets: () => void
  open: (hash: string) => void
  tallies: Record<string, Tally>
  note: (items: (Game | Tally)[]) => void
  attempt: (run: () => Promise<void>) => Promise<boolean>
  like: (target: string, on?: boolean) => void
  say: (text: string) => void
  share: (entry: Entry) => void
  play: (entry: Entry, from?: { clientX: number; clientY: number }) => void
  remix: (entry: Entry) => void
  discuss: (entry: Entry) => void
}
export const SocialContext = createContext<Social | null>(null)
export const useSocial = () => useContext(SocialContext)!
