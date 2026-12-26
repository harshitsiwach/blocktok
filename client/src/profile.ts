import type { Draft, PilotAccount } from '../../shared/api.ts'
import { gameIds, games, type GameId } from '../../shared/catalog.ts'
import { guestProgress, newProgress, type Progress } from '../../shared/progress.ts'

const SAVE_KEY = 'nova-rush-v1'
export const format = (n: number) => n.toLocaleString('en-US')
export const level = (xp: number) => 1 + Math.floor(xp / 1000)
export const panels = {
  inbox: 'Inbox', club: 'Club',
  profile: 'Pilot profile', missions: 'Daily missions', leaderboard: 'Leaderboard',
  rewards: 'Testnet rewards', wallet: 'Connect wallet', settings: 'Settings',
  controls: 'How to play', hangar: 'Ship hangar',
  picks: 'For you', studio: 'Creator studio', duels: 'Duels', cup: 'Weekly Cup', auth: 'Player account',
  player: 'Public profile', discover: 'Discover', comments: 'Comments', share: 'Share game', game: 'Game options',
}
export type Panel = keyof typeof panels
export type OpenPanel = (panel: Panel | null, target?: string) => void

export interface Profile extends Progress {
  name: string
  sound: boolean
  music: boolean
  motion: boolean
  draft: Draft | null
}

const storageKey = (handle?: string) => handle ? `${SAVE_KEY}:${handle}` : SAVE_KEY

export function load(player: PilotAccount | null): Profile {
  const base: Profile = { ...player?.progress ?? newProgress(), name: player?.name ?? 'Guest Pilot',
    music: true, sound: true, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, draft: null }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(player?.handle)) || 'null')
    if (player && saved) {
      const { music, sound, motion, draft } = saved
      return { ...base, music, sound, motion, draft }
    }
    if (saved?.owned?.includes(saved.ship) && saved?.daily?.claimed) {
      return { ...base, ...saved, ...guestProgress({ ...saved, bests: { nova: saved.best ?? 0, ...saved.bests } }) }
    }
  } catch { /* Private browsing can disable storage. */ }
  return base
}

export function save(p: Profile, handle?: string) {
  const { music, sound, motion, draft } = p
  try { localStorage.setItem(storageKey(handle), JSON.stringify(handle ? { music, sound, motion, draft } : p)) }
  catch { /* Keep playing in memory. */ }
}

const related: Record<GameId, GameId[]> = {
  nova: ['beat', 'hoops'], stack: ['hoops', 'reef'], reef: ['stack'], beat: ['nova'], hoops: ['stack', 'nova'],
}

export function picks(p: Pick<Profile, 'recent' | 'favorites' | 'bests'>) {
  // Raw scores are on different scales, so rank by play history, not points.
  const interest = (id: GameId) => p.recent.filter(g => g === id).length + (p.favorites.includes(id) ? 6 : 0)
  return gameIds.map(id => {
    const other = related[id].reduce((a,b) => interest(a) >= interest(b) ? a : b)
    const fresh = !p.recent.includes(id) && !p.bests[id]
    const favorite = p.favorites.includes(id)
    const weight = (favorite ? 100 : 0) + Math.min(12, interest(id)*2) + Math.min(8, interest(other)*2)
      + (fresh ? 5 : 0) - (id === p.recent[0] ? 8 : 0)
    const reason = favorite ? 'In your bookmarks'
      : interest(other) && fresh ? `Similar to ${games[other].name}`
        : fresh ? 'New to you' : interest(id) >= 3 ? 'Often played' : `Best: ${format(p.bests[id])}`
    return { id, reason, weight }
  }).sort((a, b) => b.weight - a.weight)
}
