// Shared by the server and the app. Coin amounts are whole numbers of the smallest unit: a supply of 1e15 is exact in a JS number.
export const DECIMALS = 6
export const UNIT = 10 ** DECIMALS
export const SUPPLY = 1_000_000_000 * UNIT
export const SLIPPAGE = 3
export const SOL = 1_000_000_000

export const NAME = 32, TICKER = 10
export const shares = [5, 10, 20] as const
export const spans = [7, 30, 90] as const
export const inkable = ['#ffca29', '#ff5f8f', '#51dffb', '#7dff9a', '#a58bff', '#ff9a3c'] as const
// Names people would mistake for real money.
const taken = new Set(['SOL', 'WSOL', 'USDC', 'USDT', 'USD', 'BTC', 'WBTC', 'ETH', 'WETH', 'BNB', 'XRP', 'PUMP', 'JUP', 'BONK', 'BLOCKTOK'])

export interface Market { price: number; cap: number; sold: number; raised: number; complete: boolean; pool: boolean; base: number; quote: number; fee: number }

// One choice, how many days the pool should last, sets every limit. Limits exist because a verified score can still come from a bot.
export interface Pace { day: number; player: number; round: number }
export function paceOf(total: number, days: number): Pace {
  const day = Math.floor(total / days), player = Math.floor(day / 20)
  return { day, player, round: Math.floor(player / 5) }
}
// How a finished round turns into tokens. Creators choose; everyone can read it on the token's page.
export const ways = {
  score: ['By score', 'Every point counts, up to the target score.'],
  win: ['By winning', 'Finish the game to earn the full reward.'],
  steps: ['In steps', 'Reach a score to unlock a bigger share.'],
  rules: ['Your own rules', 'Tokens are given out by the “Give tokens” rules you made in the game.'],
} as const
export type Way = keyof typeof ways
export interface EarnPlan { by: Way; steps: [number, number][]; first: number; owners: number; only: boolean }
export const simplePlan: EarnPlan = { by: 'score', steps: [], first: 0, owners: 0, only: false }
export interface Played { score: number; won: boolean; gifts: number }

export function readPlan(value: unknown): EarnPlan | undefined {
  const v = value as EarnPlan, extra = (n: unknown) => [0, 25, 50, 100].includes(n as number)
  if (!v || typeof v !== 'object' || !Object.hasOwn(ways, v.by) || !extra(v.first) || !extra(v.owners) || typeof v.only !== 'boolean' || !Array.isArray(v.steps) || v.steps.length > 5) return
  const steps = v.steps.map(s => Array.isArray(s) && s.length === 2 && s.every(n => Number.isSafeInteger(n) && n > 0) && s[1] <= 100 ? [s[0], s[1]] as [number, number] : undefined)
  if (steps.includes(undefined) || (v.by === 'steps' && !steps.length)) return
  return { by: v.by, steps: v.by === 'steps' ? (steps as [number, number][]).sort((a, b) => a[0] - b[0]) : [], first: v.first, owners: v.owners, only: v.only }
}
// The part of a full round that was earned, from 0 to 1, before bonuses.
export function shareOf({ by, steps }: EarnPlan, goal: number, { score, won, gifts }: Played): number {
  const part = by === 'win' ? Number(won) : by === 'steps' ? Math.max(0, ...steps.filter(([need]) => score >= need).map(([, percent]) => percent)) / 100 : by === 'rules' ? gifts / 100 : score / Math.max(1, goal)
  return Math.min(1, Math.max(0, part))
}
export const worth = (plan: EarnPlan, goal: number, round: number, played: Played, bonus = 0) => Math.floor(round * shareOf(plan, goal, played) * (1 + bonus))

export const crowds = { top: ['Top 10 players', 'More for higher places'], week: ['Everyone who played this week', 'Split equally'], all: ['Everyone who ever played', 'Split equally'] } as const
export type Crowd = keyof typeof crowds
const places = [22, 16, 13, 11, 9, 8, 7, 6, 4, 4]
export function splitDrop(who: Crowd, amount: number, people: string[]): [string, number][] {
  const weights = people.map((_, i) => who === 'top' ? places[i] ?? 1 : 1), all = weights.reduce((a, b) => a + b, 0)
  return people.map((p, i) => [p, Math.floor(amount * weights[i] / all)] as [string, number]).filter(([, n]) => n > 0)
}

export function tickerFrom(title: string): string {
  const words = title.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(' ').filter(Boolean), first = words[0] ?? 'GAME'
  const pick = first.length >= 3 && first.length <= 6 ? first : words.length > 1 ? words.map(w => w.slice(0, 2)).join('').slice(0, 6) : first.slice(0, 5)
  return taken.has(pick) || pick.length < 2 ? `${pick}G`.slice(0, 6) : pick
}
export function tickerProblem(ticker: string): string {
  if (!/^[A-Z0-9]{2,10}$/.test(ticker)) return 'Use 2 to 10 letters or numbers for the ticker.'
  return taken.has(ticker) ? `${ticker} is a well-known token. Pick another ticker.` : ''
}

export function coins(amount: number): string {
  const n = amount / UNIT
  if (n >= 1000) return Intl.NumberFormat('en-US', { notation: n >= 1e5 ? 'compact' : 'standard', maximumFractionDigits: n >= 1e5 ? 1 : 0 }).format(n)
  return n >= 1 ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : n > 0 ? '<1' : '0'
}
export function sols(lamports: number): string {
  const n = lamports / SOL
  return n === 0 ? '0' : n.toLocaleString('en-US', { maximumSignificantDigits: n >= 1 ? 4 : 3, maximumFractionDigits: 9 })
}

// The same constant product curve the program uses. For previews only: the program has the last word.
export function preview(side: 'buy' | 'sell', amount: number, { base, quote, fee }: Market): { out: number; impact: number } {
  if (!(amount > 0) || !base || !quote) return { out: 0, impact: 0 }
  const cut = 1 - fee / 10_000, input = side === 'buy' ? amount * cut : amount, [from, to] = side === 'buy' ? [quote, base] : [base, quote]
  const got = to * input / (from + input), out = side === 'buy' ? got : got * cut
  return { out: Math.floor(out), impact: input / (from + input) }
}
