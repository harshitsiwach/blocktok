import type { Creation } from './maker/doc.ts'
import { inkKey, inks, PIX } from './maker/doc.ts'
import { isSticker } from './maker/stickers.ts'

// Something a creator sells or gives away in a game. On Solana each one is an NFT, so its owner can keep it, resell it or give it to a friend.
export const perks = {
  none: ['Just to collect', 'No effect in the game. Some things are nice to own.'],
  look: ['New look', 'You play as the picture on the item.'],
  life: ['Extra life', 'Start every round with one more life.'],
  jump: ['Extra jump', 'Jump once more in the air.'],
  swift: ['Faster', 'Move noticeably faster.'],
  shield: ['Shield', 'Start every round protected from one hit.'],
  blaster: ['Blaster', 'Shoot, even if the game has no weapon.'],
  boost: ['More tokens', 'Earn 25% more of the game’s token.'],
} as const
export type Perk = keyof typeof perks
export const BOOST = .25

export interface Item { id: string; game: number; title: string; name: string; about: string; art: string; tint: string; price: number; supply: number; sold: number; perk: Perk; need: number; selling: boolean; mine: boolean; by: string; owned: number }
export interface Gear { perk: Perk; art: string }

export const isDrawing = (art: unknown): art is string => typeof art === 'string' && art.length === PIX * PIX && [...art].every(c => c === '.' || (inks as readonly string[]).some((_, i) => inkKey(i) === c))
export const isArt = (art: unknown): art is string => isSticker(art) || isDrawing(art)

// Changes the game's own document, so the round on the server is played with exactly the same advantages.
export function equip(doc: Creation, gear: Gear[]): Creation {
  if (!gear.length) return doc
  const has = (perk: Perk) => gear.some(g => g.perk === perk), hero = { ...doc.hero }, look = gear.find(g => g.perk === 'look'), next = { ...doc, hero }
  if (has('life')) hero.lives = Math.min(9, hero.lives + 1)
  if (has('jump') && hero.jumps) hero.jumps = Math.min(3, hero.jumps + 1)
  if (has('swift')) hero.speed = Math.min(10, hero.speed + 1)
  if (has('blaster') && hero.power === 'none') hero.power = 'shoot'
  if (has('shield')) next.rules = [...doc.rules, { when: 'start', thing: 0, n: 0, then: [{ do: 'shield', thing: 0, n: 1, text: '' }] }]
  if (look && isSticker(look.art)) hero.art = look.art
  else if (look && isDrawing(look.art) && doc.pixels.length < 10) { hero.art = `p${doc.pixels.length}`; next.pixels = [...doc.pixels, look.art] }
  return next
}
