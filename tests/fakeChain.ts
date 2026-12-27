import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { ChainError, type Chain, type Outcome } from '../server/chainTypes.ts'
import type { Market } from '../shared/coin.ts'

export const market: Market = { price: 3e-10, cap: .3, sold: .1, raised: .03, complete: false, pool: false, base: 973e12, quote: 330832477, fee: 125 }

// How a transaction looks on paper. Server tests use plain words, the browser test uses real ones that wallets can show and sign.
export interface Paper { write(n: number, payer: string): string; signs(signed: string, tx: string): boolean }
export const words: Paper = { write: n => `tx${n}`, signs: (signed, tx) => signed === `signed ${tx}` }
const open = (tx: string) => VersionedTransaction.deserialize(Buffer.from(tx, 'base64')), steps = (tx: VersionedTransaction) => TransactionMessage.decompile(tx.message).instructions.map(i => `${i.programId} ${i.data.toString('hex')}`)
export const solana: Paper = {
  write(n, payer) {
    const key = new PublicKey(payer), tx = new VersionedTransaction(new TransactionMessage({ payerKey: key, recentBlockhash: Keypair.generate().publicKey.toBase58(), instructions: [SystemProgram.transfer({ fromPubkey: key, toPubkey: Keypair.generate().publicKey, lamports: n })] }).compileToV0Message())
    return Buffer.from(tx.serialize()).toString('base64')
  },
  // Outside wallets may add steps of their own, as long as ours are still there.
  signs(signed, tx) { const got = open(signed), have = steps(got); return got.signatures[0].some(Boolean) && steps(open(tx)).every(s => have.includes(s)) },
}

// Stands in for Solana. `verdict` decides what the network says about everything sent to it.
export function fakeChain(paper = words) {
  const held = new Map<string, number>(), wallets = new Map<string, number>(), made = new Set<string>(), jobs = new Map<string, () => void>(), landed = new Set<string>(), shops = new Set<string>(), assets = new Map<string, { owner: string; game: number }>(), paid: [to: string, amount: number][] = []
  const add = (book: Map<string, number>, key: string, n: number) => book.set(key, (book.get(key) ?? 0) + n)
  let n = 0
  const offer = (payer: string, land: () => void) => { const tx = paper.write(++n, payer); jobs.set(tx, land); return { tx, lastBlock: 100 } }
  const chain: Chain & { verdict: Outcome; delay: number; broke: boolean } = {
    verdict: 'done', delay: 0, broke: false,
    mintOf: id => `mint${id}`, price: async amount => amount / 1e6,
    launch: async ({ id, creator, amount }) => ({ ...offer(creator, () => { made.add(`mint${id}`); held.set(id, amount) }), cost: 1, total: 2 }),
    deposit: async ({ id, from, amount }) => offer(from, () => { add(held, id, amount); add(wallets, `${from} mint${id}`, -amount) }),
    payout: async ({ id, to, amount }) => { if (chain.broke) throw new ChainError('You do not have enough test SOL for this.'); return offer(to, () => { add(held, id, -amount); add(wallets, `${to} mint${id}`, amount) }) },
    trade: async ({ user, mint, side, amount }) => ({ ...offer(user, () => add(wallets, `${user} ${mint}`, side === 'buy' ? 5e6 : -amount)), out: 5e6, min: 4e6 }),
    graduate: async ({ user }) => offer(user, () => {}), collect: async ({ creator }) => offer(creator, () => {}),
    send: async ({ signed, tx, before }) => {
      if (!paper.signs(signed, tx)) throw new ChainError('That is not the transaction we prepared. Start again.')
      const name = `sig-${tx.slice(-24)}`
      await before?.(name)
      await new Promise(done => setTimeout(done, chain.delay))
      if (chain.verdict === 'done' && !landed.has(tx)) { landed.add(tx); jobs.get(tx)!() }
      return name
    },
    outcome: async () => chain.verdict,
    markets: async mints => new Map(mints.filter(m => made.has(m)).map(m => [m, market])),
    pool: async id => held.get(id) ?? 0, held: async (who, mints) => new Map(mints.map(m => [m, wallets.get(`${who} ${m}`) ?? 0])), fees: async () => 9,
    // Asset names are padded to look like addresses, which is what the server accepts.
    shopOf: game => `shop${game}`.padEnd(40, 'x'), itemOf: (item, serial) => `${item}N${serial}`.padEnd(40, 'x'),
    shop: async ({ game, payer }) => offer(payer, () => shops.add(chain.shopOf(game))),
    sell: async ({ game, item, serial, buyer, payee, price }) => { if (chain.broke) throw new ChainError('You do not have enough test SOL for this.'); return offer(buyer, () => { assets.set(chain.itemOf(item, serial), { owner: buyer, game }); if (price) paid.push([payee, price]) }) },
    give: async ({ address, from, to }) => offer(from, () => { assets.get(address)!.owner = to }),
    exists: async address => shops.has(address), items: async (owner, game) => [...assets].filter(([, a]) => a.owner === owner && (game === undefined || a.game === game)).map(([address]) => address),
    starter: 'starter', welcome: async () => chain.broke ? undefined : 'sig-welcome',
  }
  return { chain, held, assets, paid }
}
