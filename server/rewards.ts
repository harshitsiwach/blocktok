import { createPublicKey, randomUUID, verify } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { PublicKey } from '@solana/web3.js'
import bs58 from 'bs58'
import { getAddress, verifyMessage } from 'ethers'
import type { Router } from 'express'
import { networks, rewardAmount, type Challenge, type Network, type Receipt, type Rewards, type Units } from '../shared/api.ts'
import { games, isGame } from '../shared/catalog.ts'
import { TICKET_SCORE } from '../shared/tape.ts'
import { fail, pilot } from './requests.ts'
import type { Treasuries } from './treasury.ts'

const DAILY_BUDGET = 50
const utcDay = (t: number) => new Date(t).toISOString().slice(0,10)
interface Offer extends Challenge {
  address: string
  network: Network
  expires: number
  run: string
  units: Units
}

function recipient(network: Network, address: unknown) {
  if (typeof address !== 'string' || address.length > 48) return null
  try {
    if (network === 'base') return getAddress(address)
    const key = new PublicKey(address)
    if (PublicKey.isOnCurve(key)) return key.toBase58()
  } catch { /* Reject malformed public addresses. */ }
  return null
}

function signed(offer: Offer, signature: unknown) {
  if (typeof signature !== 'string' || signature.length > 140) return false
  try {
    if (offer.network === 'base') return verifyMessage(offer.message, signature) === offer.address
    // Node's Ed25519 verifier takes a SubjectPublicKeyInfo header and the 32-byte public key.
    const key = createPublicKey({
      key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), bs58.decode(offer.address)]),
      format: 'der', type: 'spki',
    })
    return verify(null, Buffer.from(offer.message), key, bs58.decode(signature))
  } catch { return false }
}

export function rewards(api: Router, db: DatabaseSync, now: () => number, treasuries: Treasuries) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS claims (
      run TEXT NOT NULL REFERENCES runs(id), pilot TEXT NOT NULL, network TEXT NOT NULL,
      address TEXT NOT NULL, day TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, status TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_receipt ON claims(run) WHERE status != 'failed';
    CREATE UNIQUE INDEX IF NOT EXISTS one_pilot ON claims(pilot, day) WHERE status != 'failed';
    CREATE UNIQUE INDEX IF NOT EXISTS one_wallet ON claims(network, address, day) WHERE status != 'failed';
  `)
  const offers = new Map<string, Offer>()
  const busy = new Set<Network>()
  const ticketQuery = db.prepare(`
    SELECT id, game, p.week, p.place, COALESCE(p.units, 1) AS units, COUNT(*) OVER () AS total
    FROM runs LEFT JOIN cup_prizes p ON p.run = runs.id
    WHERE pilot = ? AND remix IS NULL AND finished IS NOT NULL AND score >= ?
      AND (cup IS NULL OR p.run IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM claims WHERE claims.run = runs.id AND status != 'failed')
    ORDER BY p.run IS NOT NULL DESC, finished, runs.rowid LIMIT 1`)
  function nextTicket(owner: string) {
    const row = ticketQuery.get(owner, TICKET_SCORE)
    if (!row || !isGame(row.game)) return null
    const game = row.game, units = Number(row.units) as Units
    const prize = row.week === null ? null : { game, units, week: Number(row.week), place: Number(row.place) }
    return { id: String(row.id), game, total: Number(row.total), units, prize }
  }
  const redeemed = (owner: string) => !!db.prepare("SELECT 1 FROM claims WHERE pilot = ? AND day = ? AND status != 'failed'")
    .get(owner, utcDay(now()))
  function availability(network: Network, units: Units = 1) {
    if (!treasuries[network]) return 'offline'
    const row = db.prepare(`SELECT SUM(COALESCE(units, 1)) AS n FROM claims LEFT JOIN cup_prizes USING (run)
      WHERE network = ? AND day = ? AND status != 'failed'`)
      .get(network, utcDay(now()))!
    return Number(row.n) + units > DAILY_BUDGET ? 'limit' : 'ready'
  }

  api.get('/rewards', async (req, res) => {
    const owner = pilot(req)
    const recent = db.prepare('SELECT network, address, hash, status FROM claims WHERE pilot = ? ORDER BY rowid DESC LIMIT 1')
      .get(owner) as unknown as Receipt | undefined
    if (recent?.status === 'pending') {
      const treasury = treasuries[recent.network]
      if (treasury) {
        const state = await treasury.status(recent.hash).catch(() => 'pending' as const)
        if (state !== 'pending') {
          db.prepare("UPDATE claims SET status = ? WHERE hash = ? AND status = 'pending'").run(state, recent.hash)
          recent.status = state
        }
      }
    }
    const ticket = nextTicket(owner)
    const data: Rewards = {
      tickets: ticket?.total ?? 0, prize: ticket?.prize ?? null,
      claimedToday: redeemed(owner), recent: recent ?? null,
      availability: { base: availability('base', ticket?.units), solana: availability('solana', ticket?.units) },
    }
    res.json(data)
  })

  api.post('/challenge', (req, res) => {
    const owner = pilot(req)
    const { network, address } = req.body ?? {}
    if (network !== 'base' && network !== 'solana') return fail(res, 'Select a supported test network.')
    const to = recipient(network, address)
    if (!to) return fail(res, 'Invalid wallet address.')
    const ticket = nextTicket(owner)
    if (!ticket) return fail(res, 'Finish a qualifying run first.', 403)
    if (availability(network,ticket.units) !== 'ready') return fail(res, 'Testnet treasury unavailable.', 503)
    if (redeemed(owner) || db.prepare(`SELECT 1 FROM claims WHERE network = ? AND address = ? AND day = ? AND status != 'failed'`)
      .get(network, to, utcDay(now()))) return fail(res, 'Already redeemed today. Try again after 00:00 UTC.', 409)
    for (const [id, item] of offers) if (item.expires < now()) offers.delete(id)
    const nonce = randomUUID(), expires = now() + 5*60_000
    const chain = networks[network as Network]
    const source = ticket.prize
      ? `${games[ticket.game].name} Weekly Cup #${ticket.prize.place} (${utcDay(ticket.prize.week)}) prize`
      : `one ${games[ticket.game].name} ticket`
    const message = [
      'Orbital Arcade | Testnet reward', '',
      `Redeem ${source} for ${rewardAmount(network,ticket.units)} test ${chain.symbol} on ${chain.name}.`,
      'This message does not authorize spending or grant token approvals.',
      `Recipient: ${to}`, `Ticket: ${ticket.id}`, `Nonce: ${nonce}`, `Expires: ${new Date(expires).toISOString()}`,
    ].join('\n')
    offers.set(owner, { network, address: to, nonce, message, expires, run: ticket.id, units: ticket.units })
    res.json({ nonce, message })
  })

  api.post('/claim', async (req, res) => {
    const owner = pilot(req), offer = offers.get(owner)
    if (!offer || now() >= offer.expires || offer.nonce !== req.body?.nonce) {
      return fail(res, 'Claim expired. Request a new signature.', 409)
    }
    if (!signed(offer, req.body.signature)) return fail(res, 'Wallet signature did not match.', 403)
    const { network, address, run, units } = offer
    const pay = treasuries[network]
    if (!pay || availability(network, units) !== 'ready') return fail(res, 'Testnet payouts paused.', 503)
    if (busy.has(network)) return fail(res, 'Treasury busy. Try again shortly.', 409)
    offers.delete(owner)
    busy.add(network)
    try {
      const payout = await pay.prepare(address, units).catch(() => null)
      if (!payout) return fail(res, 'Treasury unavailable or low on test funds. Your ticket is safe.', 503)
      // Persist the signed transaction ID before broadcasting. A lost RPC response
      // must never cause a second transfer for the same ticket, pilot or wallet.
      const saved = db.prepare(`INSERT OR IGNORE INTO claims (run, pilot, network, address, day, hash, status)
        VALUES (?, ?, ?, ?, ?, ?, 'pending')`).run(run, owner, network, address, utcDay(now()), payout.hash)
      if (!saved.changes) return fail(res, 'Ticket or daily reward already used.', 409)
      try {
        await payout.send()
      } catch {
        // A timeout is ambiguous. The receipt endpoint reconciles it by transaction ID.
        console.warn(`Check ${network} testnet transaction ${payout.hash} before retrying.`)
      }
      res.json({ network, address, hash: payout.hash, status: 'pending' } satisfies Receipt)
    } finally {
      busy.delete(network)
    }
  })
}
