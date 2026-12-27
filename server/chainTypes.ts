import type { Market } from '../shared/coin.ts'

// The message is safe to show to a player. `unsent` means the network certainly never received the transaction.
export class ChainError extends Error {
  readonly unsent: boolean
  constructor(message: string, unsent = true) { super(message); this.unsent = unsent }
}
export interface Prepared { tx: string; lastBlock: number }
export type Outcome = 'done' | 'failed' | 'expired' | 'pending'
export interface Trade { mint: string; user: string; side: 'buy' | 'sell'; amount: number }
export interface Chain {
  mintOf(id: string): string
  price(amount: number): Promise<number>
  launch(v: { id: string; creator: string; name: string; symbol: string; uri: string; amount: number }): Promise<Prepared & { cost: number; total: number }>
  deposit(v: { id: string; from: string; amount: number }): Promise<Prepared>
  payout(v: { id: string; to: string; amount: number }): Promise<Prepared>
  trade(v: Trade): Promise<Prepared & { out: number; min: number }>
  graduate(v: { mint: string; user: string }): Promise<Prepared>
  collect(v: { mint: string; creator: string }): Promise<Prepared>
  send(v: { signed: string; tx: string; keys: string[]; before?: (signature: string) => Promise<void> }): Promise<string>
  outcome(signature: string, lastBlock: number): Promise<Outcome>
  markets(mints: string[]): Promise<Map<string, Market>>
  pool(id: string): Promise<number>
  held(owner: string, mints: string[]): Promise<Map<string, number>>
  fees(creator: string, mint: string): Promise<number>
  shopOf(game: number): string
  itemOf(item: string, serial: number): string
  shop(v: { game: number; payer: string; name: string; uri: string }): Promise<Prepared>
  sell(v: { game: number; item: string; serial: number; buyer: string; payee: string; price: number; name: string; uri: string }): Promise<Prepared>
  give(v: { address: string; game: number; from: string; to: string }): Promise<Prepared>
  exists(address: string): Promise<boolean>
  items(owner: string, game?: number): Promise<string[]>
  readonly starter: string
  welcome(to: string, lamports: number): Promise<string | undefined>
}
