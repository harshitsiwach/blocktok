import type express from 'express'
import { rateLimit } from 'express-rate-limit'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import bs58 from 'bs58'
import { ChainError, type Chain, type Outcome, type Prepared } from './chainTypes.ts'
import { identity, personOf, proven } from './identity.ts'

export class Refused extends Error {
  readonly status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
// `mark` carries whatever this kind of deal needs to finish: the claim being paid, the details that were agreed.
export interface Ticket { kind: string; id: string; actor: string; wallet: string; tx: string; last: number; mark: string }
export interface Kind {
  // Accounts only this server can sign for, added after the player has signed.
  keys?: (t: Ticket) => string[]
  // Already sent, or already finished? Then there is no need to send it again.
  known?: (t: Ticket) => Promise<{ signature: string; done: boolean } | undefined>
  before?: (t: Ticket, signature: string) => Promise<void>
  undo?: (t: Ticket) => Promise<unknown>
  after?: (t: Ticket, outcome: Outcome) => Promise<unknown>
}
export type Run = (req: express.Request, res: express.Response, actor: string, wallet: string) => Promise<unknown>
export interface Desk {
  guard: express.RequestHandler
  on: (run: Run) => express.RequestHandler
  offer: <T extends Prepared>(kind: string, id: string, actor: string, wallet: string, prepared: T, mark?: string) => Omit<T, 'lastBlock'> & { ticket: string }
  kinds: Map<string, Kind>
  send: express.RequestHandler[]
}
// Remembers the first wallet a login played with. Anyone can make a thousand wallets, so without this one person could be a thousand players.
export type Bind = (person: string, actor: string) => Promise<string>
export interface DeskOptions { chain?: Chain; secret: string; ready: boolean; authenticate?: typeof identity; prove?: typeof proven; person?: typeof personOf; bind?: Bind; patience?: number }

export const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, ID = /^[1-9A-HJ-NP-Za-km-z]{8,16}$/
export const fresh = () => bs58.encode(randomBytes(8))
export const today = () => new Date().toISOString().slice(0, 10)
export const clean = (text: unknown) => typeof text === 'string' ? text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim() : ''
export const whole = (n: unknown, low: number, high: number) => typeof n === 'number' && Number.isSafeInteger(n) && n >= low && n <= high ? n : undefined
export const short = (address: unknown) => { const a = String(address); return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-5)}` : a }
const wait = (ms: number) => new Promise(done => setTimeout(done, ms))

// Everything that touches Solana goes the same way: prepare here, approve in the player's wallet, check, send, wait, settle.
export function openDesk({ chain, secret, ready, authenticate = identity, prove = proven, person = personOf, bind, patience = 12_000 }: DeskOptions): Desk {
  const kinds = new Map<string, Kind>(), known = new Map<string, string>(), mac = (body: string) => createHmac('sha256', `${secret} ticket`).update(body).digest()
  const seal = (t: Ticket) => { const body = Buffer.from(JSON.stringify(t)).toString('base64url'); return `${body}.${mac(body).toString('base64url')}` }
  function unseal(text: unknown, actor: string): Ticket {
    const [body, stamp = ''] = String(text ?? '').split('.'), given = Buffer.from(stamp, 'base64url'), real = mac(body)
    if (given.length === real.length && timingSafeEqual(given, real)) { const t = JSON.parse(Buffer.from(body, 'base64url').toString()) as Ticket; if (t.actor === actor) return t }
    throw new Refused(400, 'That request could not be verified. Start again.')
  }
  const on = (run: Run): express.RequestHandler => async (req, res) => {
    try { const data = await run(req, res, res.locals.actor, res.locals.wallet); if (!res.headersSent) res.json(data) } catch (e) {
      if (e instanceof Refused) return void res.status(e.status).json({ error: e.message })
      if (e instanceof ChainError) return void res.status(e.unsent ? 409 : 503).json({ error: e.message })
      console.error('Tokens:', e instanceof Error ? e.message : e)
      res.status(503).json({ error: 'This is temporarily unavailable. Try again in a moment.' })
    }
  }
  return {
    kinds, on,
    guard: async (req, res, next) => {
      if (!ready || !chain) return void res.status(503).json({ error: 'Tokens and items are not switched on for this server yet.' })
      const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? '', other = req.get('X-Wallet-Proof'), actor = await authenticate(bearer, undefined, req.get('X-Post-Proof')) ?? ''
      // People stay who they are and may pay and get paid with another wallet, once they have shown it is theirs.
      const wallet = (other ? await prove(bearer, undefined, other) : actor) ?? ''
      if ((!actor || !wallet) && req.method !== 'GET') return void res.status(401).json({ error: 'Connect your wallet again to do that.' })
      if (bind && actor && req.method !== 'GET') try {
        const who = await person(bearer) ?? '', first = known.get(who) ?? await bind(who, actor)
        if (known.size > 20_000) known.clear()
        known.set(who, first)
        if (first !== actor) return void res.status(403).json({ error: `This login already plays with ${short(first)}. One wallet per player keeps rewards fair.` })
      } catch { return void res.status(503).json({ error: 'This is temporarily unavailable. Try again in a moment.' }) }
      Object.assign(res.locals, { actor, wallet })
      next()
    },
    offer: (kind, id, actor, wallet, { lastBlock, ...rest }, mark = '') => ({ ...rest, ticket: seal({ kind, id, actor, wallet, tx: rest.tx, last: lastBlock, mark }) }),
    // Sends what someone just signed and stays until Solana has decided. Asking again with the same body simply keeps waiting.
    send: [rateLimit({ windowMs: 60_000, limit: 60 }), on(async (req, res, actor) => {
      const t = unseal(req.body?.ticket, actor), signed = String(req.body?.tx ?? ''), kind = kinds.get(t.kind)
      if (!kind || signed.length > 2400) throw new Refused(400, 'That transaction could not be read.')
      const known = await kind.known?.(t)
      if (known?.done) return { state: 'done', signature: known.signature }
      let signature = known?.signature ?? '', named = false
      if (!signature) try {
        signature = await chain!.send({ signed, tx: t.tx, keys: kind.keys?.(t) ?? [], before: async name => { await kind.before?.(t, name); named = true } })
      } catch (e) {
        // Only the request that put this on its way may call it back.
        if (named && e instanceof ChainError && e.unsent) await kind.undo?.(t)
        throw e
      }
      let outcome = await chain!.outcome(signature, t.last)
      for (const end = Date.now() + patience; outcome === 'pending' && Date.now() < end;) { await wait(900); outcome = await chain!.outcome(signature, t.last).catch(() => 'pending' as const) }
      if (outcome === 'pending') return void res.status(202).json({ state: outcome, signature })
      await kind.after?.(t, outcome)
      if (outcome !== 'done') throw new Refused(409, outcome === 'expired' ? 'Solana Devnet was too busy and the transaction expired. Nothing was spent. Try again.' : 'Solana Devnet refused that transaction. Nothing changed. Try again.')
      return { state: outcome, signature }
    })],
  }
}
