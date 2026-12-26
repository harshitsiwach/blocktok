import type { GameId } from './catalog.ts'
import type { Layout } from './layout.ts'
import type { Progress } from './progress.ts'

export interface RunSeed { id: string; seed: number }
export interface Ranking { name: string; score: number; me: boolean; handle?: string }
export const MAX_NAME = 14
export const VALID_NAME = /^[a-zA-Z0-9][a-zA-Z0-9 _-]*$/
export const validName = (s: unknown): s is string =>
  typeof s === 'string' && s.length <= MAX_NAME && VALID_NAME.test(s.trim())
export const MAX_TITLE = 32
export const VALID_CODE = /^[0-9A-F]{10}$/
export const VALID_HANDLE = /^[a-z][a-z0-9_]{2,15}$/
export const MAX_BIO = 120
export const MAX_COMMENT = 280
export const MIN_PASSWORD = 10
export const pilotColors = ['Solar', 'Ember', 'Lagoon', 'Aurora', 'Comet'] as const

export interface Player {
  handle: string
  name: string
  bio: string
  color: number
}
export interface Save { progress: Progress; revision: number }
export interface PilotAccount extends Player, Save {}
export interface RunResult { score: number; save?: Save }
export interface Creator extends Player {
  followers: number
  following: number
  followed: boolean
  published: number
  me: boolean
}
export interface PublicPilot extends Creator {
  frame?:number
  country?:string
  banner?:GameId
  joined: number
  records: { game: GameId; best: number; runs: number }[]
}
export interface Directory { players: Creator[]; more: boolean }

export interface Draft {
  game: GameId
  title: string
  layout: Layout
}
export interface Remix extends Draft {
  code: string
  author: string
  handle?: string
  mine: boolean
  listed: boolean
  plays: number
  best: number
}
export interface RemixPage {
  remix: Remix
  leaders: Ranking[]
}
export interface Discovery {
  originals: { game: GameId; plays: number; active: number }[]
  remixes: (Remix & { active: number })[]
  more: boolean
}

export interface GameComment {
  id: number
  name: string
  handle?: string
  color: number
  body: string
  created: number
  mine: boolean
}
export interface Reactions {
  liked: boolean
  likes: number
  comments: number
  latest: GameComment | null
}
export interface CommentPage {
  game: GameId
  title: string
  reactions: Reactions
  items: GameComment[]
  more: boolean
}
export interface Highlight extends Omit<Player,'bio'> {
  score: number
  finished: number
}
export interface OriginalPost {
  repost?:string
  interest?: number
  game: GameId
  plays: number
  active: number
  highlight: Highlight | null
  reactions: Reactions
}
export interface ReleasePost {
  repost?:string
  remix: Remix
  color: number
  reactions: Reactions
}
export interface SocialFeed {
  originals: OriginalPost[]
  releases: ReleasePost[]
  more: boolean
}

export interface DuelPlayer {
  live?: number
  name: string
  me: boolean
  score: number | null
}
export interface Duel {
  tracks?:{host:boolean;scores:number[]}[]
  code: string
  game: GameId
  expires: number
  host: DuelPlayer
  guest: DuelPlayer | null
  status: 'open' | 'playing' | 'complete' | 'expired'
  winner: 'host' | 'guest' | 'draw' | null
}

export const podium = [3, 2, 1] as const
export type Units = typeof podium[number]
export interface CupEntry extends Ranking { place: number }
export interface Cup {
  week: number
  ends: number
  game: GameId
  leaders: CupEntry[]
  players: number
  mine: CupEntry | null
}
export interface Tournaments {
  current: Cup
  previous: Cup | null
  now: number
}
export interface Prize { place: number; units: Units; week: number; game: GameId }

export const networks = {
  base: { name: 'Base Sepolia', family: 'EVM', amount: '0.0001', symbol: 'ETH' },
  solana: { name: 'Solana Devnet', family: 'Solana', amount: '0.01', symbol: 'SOL' },
} as const
export type Network = keyof typeof networks
export function rewardAmount(network: Network, units: number) {
  const rate = networks[network].amount
  return (Number(rate)*units).toFixed(rate.split('.')[1].length)
}
export type PayoutState = 'pending' | 'confirmed' | 'failed'
export interface Receipt {
  network: Network
  address: string
  hash: string
  status: PayoutState
}
export interface Rewards {
  tickets: number
  prize: Prize | null
  claimedToday: boolean
  recent: Receipt | null
  availability: Record<Network, 'ready' | 'offline' | 'limit'>
}
export interface Challenge {
  nonce: string
  message: string
}
