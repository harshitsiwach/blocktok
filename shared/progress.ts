import type { Simulation } from './arcade.ts'
import { gameIds, isGame, type GameId } from './catalog.ts'

export const shipCosts = [0, 120, 280, 500]
export const missions = [
  { key: 'shards', title: 'Crystal collector', goal: 50, reward: 25, detail: 'Collect 50 crystals' },
  { key: 'variety', title: 'Arcade explorer', goal: 3, reward: 35, detail: 'Score in 3 different games' },
  { key: 'score', title: 'High flyer', goal: 5000, reward: 50, detail: 'Score 5,000 in one run' },
] as const

export const dayKey = (time: number) => new Date(time).toISOString().slice(0,10)

function newDay(date: string) {
  return { date, shards: 0, played: [] as GameId[], variety: 0, score: 0, claimed: [] as number[] }
}

export function newProgress(time = Date.now()) {
  return {
    bests: { nova: 0, stack: 0, reef: 0, beat: 0, hoops: 0 }, xp: 0, shards: 0, runs: 0, wins: 0,
    streak: 0, lastPlayed: '', ship: 0, owned: [0], daily: newDay(dayKey(time)), favorites: [] as GameId[], recent: [] as GameId[], smartFeed: false,
  }
}
export type Progress = ReturnType<typeof newProgress>
export type ProgressAction =
  | { type: 'favorite'; game: GameId; liked: boolean }
  | { type: 'order'; smart: boolean }
  | { type: 'equip'; ship: number }
  | { type: 'collect'; mission: number }

// Only import private game progress. The public record and tickets come from verified runs.
export function guestProgress(saved: Partial<Progress> | undefined, time = Date.now()): Progress {
  const p = newProgress(time)
  if (!saved) return p
  const count = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : 0
  const ids = (list: unknown) => Array.isArray(list) ? list.filter(isGame) : []
  for (const key of ['xp', 'shards', 'runs', 'wins'] as const) p[key] = count(saved[key])
  for (const id of gameIds) p.bests[id] = count(saved.bests?.[id])
  if (Array.isArray(saved.owned)) p.owned = shipCosts.flatMap((_,i) => !i || saved.owned!.includes(i) ? [i] : [])
  if (p.owned.includes(count(saved.ship))) p.ship = count(saved.ship)
  p.favorites = [...new Set(ids(saved.favorites))]
  p.recent = ids(saved.recent).slice(0,20)
  p.smartFeed = saved.smartFeed === true
  if (saved.lastPlayed===dayKey(time) || saved.lastPlayed===dayKey(time-86400000)) {
    p.lastPlayed=saved.lastPlayed
    p.streak=count(saved.streak)
  }
  const day = saved.daily
  if (day?.date === p.daily.date) {
    p.daily.played = [...new Set(ids(day.played))]
    p.daily.variety = p.daily.played.length
    p.daily.shards = count(day.shards)
    p.daily.score = count(day.score)
    p.daily.claimed = missions.flatMap((_,i) => Array.isArray(day.claimed) && day.claimed.includes(i) ? [i] : [])
  }
  return p
}

export function refreshDaily<T extends Progress>(p: T, time = Date.now()): T {
  const date = dayKey(time)
  const streak = p.lastPlayed===date || p.lastPlayed===dayKey(time-86400000) ? p.streak : 0
  if (p.daily.date===date && streak===p.streak) return p
  return {...p, streak, lastPlayed:p.lastPlayed ?? '', daily:p.daily.date===date?p.daily:newDay(date)}
}

export function changeProgress<T extends Progress>(p: T, action: ProgressAction, time = Date.now()): T | null {
  p = refreshDaily(p, time)
  switch (action?.type) {
    case 'order':
      return typeof action.smart === 'boolean' ? { ...p, smartFeed: action.smart } : null
    case 'favorite': {
      if (!isGame(action.game) || typeof action.liked !== 'boolean') return null
      const favorites = p.favorites.filter(id => id !== action.game)
      if (action.liked) favorites.push(action.game)
      return { ...p, favorites }
    }
    case 'equip': {
      const { ship } = action
      if (!Number.isInteger(ship) || ship < 0 || ship >= shipCosts.length) return null
      if (p.owned.includes(ship)) return { ...p, ship }
      if (p.shards < shipCosts[ship]) return null
      return { ...p, ship, owned: [...p.owned, ship], shards: p.shards - shipCosts[ship] }
    }
    case 'collect': {
      const i = action.mission, mission = missions[i]
      if (!Number.isInteger(i) || !mission || p.daily.claimed.includes(i) || p.daily[mission.key] < mission.goal) return null
      return { ...p, shards: p.shards + mission.reward, daily: { ...p.daily, claimed: [...p.daily.claimed, i] } }
    }
    default: return null
  }
}

export function finishRun<T extends Progress>(p: T, f: Simulation, time = Date.now()): T {
  const { daily, streak, lastPlayed } = refreshDaily(p, time)
  const played: GameId[] = f.score && !daily.played.includes(f.kind) ? [...daily.played, f.kind] : daily.played
  return {
    ...p, streak:streak+Number(lastPlayed!==daily.date), lastPlayed:daily.date, bests: { ...p.bests, [f.kind]: Math.max(p.bests[f.kind], f.score) },
    recent: [f.kind, ...p.recent.slice(0,19)],
    runs: p.runs + 1, wins: p.wins + Number(f.cleared),
    xp: p.xp + Math.ceil(f.score / 12), shards: p.shards + f.shards,
    daily: {
      ...daily, shards: daily.shards + f.shards, played, variety: played.length,
      score: Math.max(daily.score, f.score),
    },
  }
}
