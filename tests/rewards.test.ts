import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import { Keypair, SystemInstruction, Transaction as SolanaTransaction } from '@solana/web3.js'
import bs58 from 'bs58'
import { Transaction, Wallet, parseEther } from 'ethers'
import { baseTreasury, solanaTreasury, type Treasuries } from '../server/treasury.ts'
import { newGame } from '../shared/arcade.ts'
import { gameIds } from '../shared/catalog.ts'
import { replay } from '../shared/flight.ts'
import { TICKET_SCORE, type Input } from '../shared/tape.ts'
import { fixture as setup } from './fixture.ts'

// These are timed inputs from the opening turns. The server supplies the course seed.
const tape = [[189, 1], [257, -1], [325, -1], [426, 2]]

async function fixture(t: TestContext, treasuries: Treasuries = {}, db = new DatabaseSync(':memory:')) {
  const { player, advance } = await setup(t, treasuries, db)
  let current = player()
  const request = (...args: Parameters<typeof current>) => current(...args)
  async function fly() {
    const { id } = await request('start', {})
    advance(100_000)
    await request('finish', { id, tape, name: 'Pilot' })
  }
  return { request, fly, advance, newPilot: () => { current = player() } }
}

test('scores require time and a unique server run; client score fields cannot mint tickets', async t => {
  const { request, advance, fly } = await fixture(t)
  const { id, seed } = await request('start', {})
  const submission = { id, name: 'Sky', tape: [], score: 9_999_999 }
  await request('finish', submission, 400)
  advance(90_000)
  await request('finish', { ...submission, tape: [[1, 8]] }, 400)
  const result = await request('finish', submission)
  assert.equal(result.score, replay(seed, []).score)
  await request('finish', submission, 409)
  assert.equal((await request('rewards')).tickets, 0)
  await fly()
  const status = await request('rewards')
  assert.equal(status.tickets, 1)
  assert.equal(status.availability.base, 'offline')
  assert.equal((await request('leaderboard')).length, 1)
  await request('challenge', { network: 'base', address: Wallet.createRandom().address }, 503)
})

test('existing runs survive the arcade upgrade and remain on the Nova Rush board', async t => {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE runs(id TEXT PRIMARY KEY, pilot TEXT, seed INTEGER, started INTEGER, finished INTEGER, score INTEGER, name TEXT);
    INSERT INTO runs VALUES ('legacy','pilot',42,0,30000,3875,'Sky');
  `)
  const { request } = await fixture(t, {}, db)
  assert.deepEqual(await request('leaderboard'), [{ name: 'Sky', score: 3875, me: false }])
  assert.deepEqual(await request('leaderboard?game=reef'), [])
})

test('verified arcade runs share a ticket pool, not a leaderboard or input format', async t => {
  const { request, advance, fly } = await fixture(t)
  await request('start', { game: 'unknown' }, 400)
  await request('leaderboard?game=unknown', undefined, 400)
  await fly()
  const scores = new Map()
  for (const game of gameIds.slice(1)) {
    const { id, seed } = await request('start', { game })
    const sim = newGame(game,seed)
    const recording: Input[] = []
    let prev = 0
    while (!sim.over) {
      let action = 0
      switch (sim.kind) {
        case 'stack':
          if (Math.abs(sim.moving[sim.axis]-sim.top[sim.axis]) <= 41) action = 1
          break
        case 'reef':
          if (sim.tick%45 === 0) action = 1 + sim.board.findIndex((_,i) => sim.group(i).length > 1)
          break
        case 'beat':
          if (sim.notes[sim.cursor]?.at === sim.tick+1) action = sim.notes[sim.cursor].lane+1
          break
        case 'hoops': {
          const lead = (sim.rim-prev)*44
          if (sim.ready) action = 461 + Math.max(-460, Math.min(460,sim.rim+lead))
          prev = sim.rim
          break
        }
      }
      if (action) recording.push([sim.tick,action])
      sim.step(action)
    }
    assert.ok(sim.score >= TICKET_SCORE, game)
    const input = { id, name: game, tape: recording }
    await request('finish',input,400)
    advance(sim.tick*1000/60+1)
    if (game === 'stack') await request('finish',{ ...input, game: 'hoops', tape: [[0,461]] },400)
    const { score } = await request('finish',input)
    assert.equal(score,sim.score)
    await request('finish',input,409)
    scores.set(game, score)
  }
  for (const [game, score] of scores) {
    assert.deepEqual(await request(`leaderboard?game=${game}`), [{ name: game, score, me: true }])
  }
  assert.equal((await request('rewards')).tickets,5)
  assert.equal((await request('leaderboard'))[0].name,'Pilot')
})

test('Base signatures are bound to recipient and expiry; redemption survives retries and enforces daily limits', async t => {
  const issuer = new Wallet(Wallet.createRandom().privateKey)
  const player = Wallet.createRandom()
  const sent: Transaction[] = []
  const rpc = async <T>(method: string, params: unknown[] = []) => {
    if (method === 'eth_sendRawTransaction') {
      const tx = Transaction.from(String(params[0]))
      sent.push(tx)
      return tx.hash as T
    }
    const replies = new Map<string, unknown>([
      ['eth_chainId','0x14a34'], ['eth_getBalance', '0x8ac7230489e80000'],
      ['eth_getTransactionCount', '0x2'], ['eth_gasPrice','0x1000000'], ['eth_estimateGas','0x5208'],
      ['eth_getTransactionReceipt', { status: '0x1' }],
    ])
    return replies.get(method) as T
  }
  const { request, advance, fly, newPilot } = await fixture(t, { base: baseTreasury(issuer, rpc) })
  const wallet = { network: 'base', address: player.address }
  await request('challenge', wallet, 403)
  await fly()
  await fly()
  const old = await request('challenge', wallet)
  advance(305_000)
  await request('claim', { nonce: old.nonce, signature: await player.signMessage(old.message) }, 409)
  const { nonce, message } = await request('challenge', wallet)
  await request('claim', { nonce, signature: await issuer.signMessage(message) }, 403)
  const claim = { nonce, signature: await player.signMessage(message) }
  await request('claim', claim)
  await request('claim', claim, 409)
  await request('challenge', { ...wallet, address: issuer.address }, 409)
  const status = await request('rewards')
  assert.equal(status.tickets, 1)
  assert.equal(status.recent.status, 'confirmed')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].from, issuer.address)
  assert.equal(sent[0].to, player.address)
  assert.equal(sent[0].chainId, 84532n)
  assert.equal(sent[0].value, parseEther('0.0001'))
  newPilot()
  await fly()
  await request('challenge', wallet, 409)
  advance(86_400_000)
  await request('challenge', wallet)
})

test('Solana validates Ed25519 ownership and pays only the signed address; a failed receipt restores the ticket', async t => {
  const issuer = Keypair.generate()
  const player = generateKeyPairSync('ed25519')
  const address = bs58.encode(player.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32))
  const sent: SolanaTransaction[] = []
  let failed = false
  const rpc = async <T>(method: string, params: unknown[] = []) => {
    if (method === 'sendTransaction') {
      const tx = SolanaTransaction.from(Buffer.from(String(params[0]), 'base64'))
      sent.push(tx)
      return bs58.encode(tx.signature!) as T
    }
    const replies: Record<string, unknown> = {
      getGenesisHash: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG',
      getBalance: { value: 200000000 },
      getLatestBlockhash: { value: { blockhash: issuer.publicKey.toBase58() } },
      getSignatureStatuses: { value: [failed ? { confirmationStatus: 'finalized', err: 'failure' } : null] },
    }
    return replies[method] as T
  }
  const { request, fly } = await fixture(t, { solana: solanaTreasury(issuer, rpc) })
  await fly()
  const { nonce, message } = await request('challenge', { network: 'solana', address })
  await request('claim', { nonce, signature: 'invalid' }, 403)
  const signature = bs58.encode(sign(null, Buffer.from(message), player.privateKey))
  await request('claim', { nonce, signature, to: issuer.publicKey.toBase58(), amount: 99 })
  assert.equal(sent.length, 1)
  assert.ok(sent[0].verifySignatures())
  const tx = SystemInstruction.decodeTransfer(sent[0].instructions[0])
  assert.equal(tx.lamports, 10_000_000n)
  assert.equal(tx.toPubkey.toBase58(), address)
  assert.ok(tx.fromPubkey.equals(issuer.publicKey))
  assert.equal((await request('rewards')).tickets, 0)
  failed = true
  const status = await request('rewards')
  assert.equal(status.recent.status, 'failed')
  assert.equal(status.tickets, 1)
  assert.equal(status.claimedToday, false)
})

test('treasuries refuse mainnet even with a configured signer', async () => {
  const base = baseTreasury(new Wallet(Wallet.createRandom().privateKey), async <T>() => '0x2105' as T)
  const solana = solanaTreasury(Keypair.generate(), async <T>() => '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d' as T)
  await assert.rejects(base.prepare(Wallet.createRandom().address), /Not Base Sepolia/)
  await assert.rejects(solana.prepare(Keypair.generate().publicKey.toBase58()), /Not Solana Devnet/)
})
