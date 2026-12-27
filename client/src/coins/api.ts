import type { Crowd, EarnPlan, Market, Pace } from '../../../shared/coin.ts'
import type { Gear, Item, Perk } from '../../../shared/items.ts'
import { call } from '../maker/api.ts'
import type { Token } from '../postCredentials.ts'
import type { WalletPort } from '../sol.ts'

export interface Badge { id: string; name: string; symbol: string; art: string; tint: string }
export interface Coin extends Badge { game: number; title: string; mint: string; days: number; goal: number; plan: EarnPlan; mine: boolean; by: string; launched: string; market: Market | null }
export interface Purse { earned: number; unclaimed: number; moving: number }
export interface Holding extends Coin, Purse { held: number }
export interface CoinDetail extends Holding { items: number; fees: number; prices: [number, number][]; pool: Pace & { total: number; left: number } | null; board: { by: string; score: number; earned: number; mine: boolean }[] }
export interface Plan { par: { best: number; typical: number }; gives: boolean; costs: { percent: number; cost: number }[] }
export interface Round { coin: Badge; plan: EarnPlan; gear: Gear[]; bonus?: number; goal: number; round: number; player: number; left: number; run: string | null; seed?: number; today?: number; why?: string }
export interface Award { score: number; earned: number; why: string }
export interface Owned extends Item { serial: number; address: string }
export interface Drop { people: number; each: number; most: number }
export interface NewItem { game: number; name: string; about: string; art: string; tint: string; price: number; supply: number; perk: Perk; need: number }
interface Offer { ticket?: string; tx: string; done?: boolean; id?: string; amount?: number; out?: number; serial?: number; people?: number; item?: Item }

export const FAUCET = 'https://faucet.solana.com'
export const explore = (mint: string) => `https://explorer.solana.com/address/${mint}?cluster=devnet`

export const getCoin = (token: Token, id: string, owner = '', wallet = '') => call<CoinDetail>(token, `/api/coins/${id}?owner=${owner}&wallet=${wallet}`)
export const listCoins = (token: Token, sort: 'top' | 'new', page: number, find = '') => call<{ items: Coin[]; more: boolean }>(token, `/api/coins?sort=${sort}&page=${page}&q=${encodeURIComponent(find)}`)
export const holdings = (token: Token, address: string, wallet = '') => call<{ items: Holding[] }>(token, `/api/coins/wallet/${address}?wallet=${wallet}`)
export const itemsOf = (token: Token, game: number, wallet = '', owner = '') => call<{ items: Item[] }>(token, `/api/items?game=${game}&wallet=${wallet}&owner=${owner}`)
export const gearFor = (token: Token, game: number, wallet: string) => call<{ gear: Gear[] }>(token, `/api/items/gear/${wallet}/${game}`)
export const bagOf = (token: Token, wallet: string) => call<{ items: Owned[] }>(token, `/api/items/bag/${wallet}`)
export const setSelling = (token: Token, id: string, on: boolean) => call(token, `/api/items/${id}/selling`, 'POST', { on })
export const lookAtDrop = (token: Token, id: string, to: Crowd, amount: number) => call<Drop>(token, `/api/coins/${id}/drop`, 'POST', { to, amount, look: true })
export const welcome = (token: Token) => call<{ sent: number }>(token, '/api/coins/welcome', 'POST', {})
export const planFor = (token: Token, game: number) => call<Plan>(token, '/api/coins/plan', 'POST', { game })
export const startRound = (token: Token, game: number) => call<Round>(token, '/api/coins/runs', 'POST', { game }, { wait: 8000 })
export const finishRound = (token: Token, run: string, moves: string, flat: boolean) => call<Award>(token, `/api/coins/runs/${run}`, 'POST', { moves, flat })

export type Stage = '' | 'preparing' | 'signing' | 'sending'
export const stageText: Record<Stage, string> = { '': '', preparing: 'Preparing…', signing: 'Waiting for your wallet…', sending: 'Confirming on Solana…' }

// Everything on Solana goes the same way: the server prepares it, the player approves it in their wallet, the server sends it and waits.
export async function transact(token: Token, wallet: WalletPort | undefined, path: string, body: object, action: string, at: (stage: Stage) => void = () => {}): Promise<Offer> {
  // Guests are asked to log in here instead of being told about a wallet they do not have.
  if (!wallet) { await token(true); throw Error('Your wallet is still loading. Try again in a moment.') }
  try {
    at('preparing')
    const offer = await call<Offer>(token, path.startsWith('/items') ? `/api${path}` : `/api/coins${path}`, 'POST', body, { wait: 30_000 })
    if (offer.done) return offer
    at('signing')
    const tx = await wallet.approve(offer.tx, action)
    at('sending')
    // The same signed transaction can only ever happen once, so asking again after a lost connection is safe.
    for (let tries = 1; tries <= 6; tries++) try {
      const { state } = await call<{ state: string }>(token, '/api/coins/send', 'POST', { ticket: offer.ticket, tx }, { wait: 40_000 })
      if (state === 'done') return offer
    } catch (e) {
      if (!(e instanceof TypeError || (e instanceof Error && e.name === 'TimeoutError'))) throw e
      await new Promise(done => setTimeout(done, tries * 1000))
    }
    throw Error('Solana Devnet is slow right now. Check your balance in a minute before trying again.')
  } finally { at('') }
}
