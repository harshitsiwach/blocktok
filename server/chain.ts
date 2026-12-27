import { createHmac, createPublicKey, verify } from 'node:crypto'
import BN from 'bn.js'
import bs58 from 'bs58'
import { ComputeBudgetProgram, Connection, Keypair, PublicKey, SendTransactionError, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { AccountLayout, createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, TOKEN_2022_PROGRAM_ID as TOKEN, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { bondingCurvePda, getBuyV3QuoteAmountFromTokenAmount, getBuyV3TokenAmountFromQuoteAmount, getSellSolAmountFromTokenAmount, newBondingCurve, OnlinePumpSdk, PUMP_SDK } from '@pump-fun/pump-sdk'
import { buyQuoteInput, canonicalPumpPoolPda, OnlinePumpAmmSdk, PUMP_AMM_SDK, sellBaseInput } from '@pump-fun/pump-sdk/swap'
import { DECIMALS, SLIPPAGE, type Market } from '../shared/coin.ts'
import { ChainError, type Chain } from './chainTypes.ts'

// Coins are created and traded by pump.fun's own programs, so supply, curve, fees and graduation are theirs and not a copy.
const DEVNET = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG', MAINNET = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d'
const MARGIN = 60

// Items are Metaplex Core assets, the NFT standard wallets and marketplaces on Solana already understand.
const CORE = new PublicKey('CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d')
const words = (text: string) => { const bytes = Buffer.from(text), size = Buffer.alloc(4); size.writeUInt32LE(bytes.length); return Buffer.concat([size, bytes]) }
const spot = (pubkey: PublicKey, isSigner = false, isWritable = false) => ({ pubkey, isSigner, isWritable })
const core = (keys: ReturnType<typeof spot>[], ...data: (Buffer | number[])[]) => new TransactionInstruction({ programId: CORE, keys, data: Buffer.concat(data.map(d => Buffer.from(d as number[]))) })
export const ROYALTY = 500
// A shop is a collection that belongs to the server's key for that game. The creator is written in as the one who earns from resales.
const openShop = (shop: PublicKey, authority: PublicKey, payer: PublicKey, payee: PublicKey, name: string, uri: string) => {
  const royalty = Buffer.alloc(2)
  royalty.writeUInt16LE(ROYALTY)
  return core([spot(shop, true, true), spot(authority), spot(payer, true, true), spot(SystemProgram.programId)],
    [21], words(name), words(uri), [1, 1, 0, 0, 0, 0], royalty, [1, 0, 0, 0], payee.toBuffer(), [100, 0, 0], [0])
}
const makeItem = (asset: PublicKey, shop: PublicKey, authority: PublicKey, payer: PublicKey, owner: PublicKey, name: string, uri: string) =>
  core([spot(asset, true, true), spot(shop, false, true), spot(authority, true), spot(payer, true, true), spot(owner), spot(CORE), spot(SystemProgram.programId), spot(CORE)], [20, 0], words(name), words(uri), [0, 0])

// Opening a trading pool and swapping in it need more room than the default allowance.
const room = ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 })
const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true, TOKEN)

// Wallets like Phantom add their own safety checks to a transaction before signing it. That is fine while everything prepared here is
// still there, in order and untouched, and nothing extra goes near an account that only the server can sign for.
const extras = new Set([ComputeBudgetProgram.programId.toBase58(), 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'])
export function faithful(ours: VersionedTransaction, theirs: VersionedTransaction): boolean {
  const read = ({ message: m }: VersionedTransaction) => {
    const keys = m.staticAccountKeys.map(k => k.toBase58())
    return { hash: m.recentBlockhash, tables: m.addressTableLookups.length, signers: keys.slice(0, m.header.numRequiredSignatures), steps: m.compiledInstructions.map(i => ({ program: keys[i.programIdIndex], accounts: i.accountKeyIndexes.map(k => keys[k]), data: Buffer.from(i.data).toString('hex') })) }
  }
  const a = read(ours), b = read(theirs), [payer, ...guarded] = a.signers, own = (steps: typeof a.steps) => JSON.stringify(steps.filter(s => !extras.has(s.program)))
  return a.hash === b.hash && !b.tables && b.signers[0] === payer && b.signers.length === a.signers.length && b.signers.every(k => a.signers.includes(k)) && own(a.steps) === own(b.steps)
    && b.steps.filter(s => extras.has(s.program)).every(s => !s.accounts.some(k => guarded.includes(k)))
}
const signedBy = (key: PublicKey, message: Uint8Array, signature: Uint8Array) => verify(null, message, createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(key.toBytes()).toString('base64url') } }), signature)

function explain(text: string): string {
  if (/insufficient (lamports|funds)|InsufficientFunds|no record of a prior credit|AccountNotFound|Custom":1[,}]/i.test(text)) return 'You do not have enough test SOL for this. Get some free from the Solana faucet.'
  if (/slippage|TooMuchSol|TooLittleSol|ExceededSlippage|NotEnoughTokensToBuy|BuySlippage|too (much|little)/i.test(text)) return 'The price just moved. Try again.'
  if (/BondingCurveComplete|already.*complete/i.test(text)) return 'This token just graduated. Refresh and try again.'
  if (/Blockhash not found|block height exceeded|expired/i.test(text)) return 'That took too long to sign. Try again.'
  return 'Solana Devnet refused that transaction. Try again in a moment.'
}

function remember<T>(ms: number, load: () => Promise<T>) {
  let value: Promise<T> | undefined, until = 0
  return () => {
    if (!value || Date.now() > until) {
      until = Date.now() + ms
      value = load().catch(e => { value = undefined; throw e })
    }
    return value
  }
}

export function openChain({ rpc, secret, genesis = DEVNET }: { rpc: string; secret: string; genesis?: string | null }): Chain {
  if (Buffer.byteLength(secret) < 32) throw Error('REWARD_SECRET must be at least 32 characters.')
  const connection = new Connection(rpc, { commitment: 'confirmed', disableRetryOnRateLimit: true, fetch: (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(15_000) }) })
  const pump = new OnlinePumpSdk(connection), amm = new OnlinePumpAmmSdk(connection)
  // Each coin's player pool has its own key, made from the server secret. It is also the coin's mint address, which has no powers once the coin exists.
  const own = (label: string) => Keypair.fromSeed(createHmac('sha256', secret).update(`blocktok ${label}`).digest()), keyOf = (id: string) => own(`coin ${id}`)
  const shopOf = (game: number) => own(`shop ${game}`).publicKey, keeper = (game: number) => own(`keeper ${game}`).publicKey, starter = own('starter')
  const safe = remember(Infinity, async () => { const found = await connection.getGenesisHash(); if (found === MAINNET || (genesis && found !== genesis)) throw new ChainError('Tokens only run on Solana Devnet in this version.') })
  const rates = remember(60_000, async () => { await safe(); return { global: await pump.fetchGlobal(), feeConfig: await pump.fetchFeeConfig() } })
  const latest = remember(1500, () => connection.getLatestBlockhash())

  async function prepare(payer: PublicKey, instructions: TransactionInstruction[]) {
    await safe()
    const { blockhash, lastValidBlockHeight } = await latest()
    let bytes: Uint8Array
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions }).compileToLegacyMessage())
    try { bytes = tx.serialize() } catch { throw new ChainError('That name is too long for one transaction. Shorten it a little.') }
    if (bytes.length > 1232) throw new ChainError('That name is too long for one transaction. Shorten it a little.')
    // Find problems before anyone is asked to sign.
    const { value } = await connection.simulateTransaction(tx, { sigVerify: false, commitment: 'confirmed', accounts: { encoding: 'base64', addresses: [payer.toBase58()] } })
    if (value.err) throw new ChainError(explain(JSON.stringify(value.err) + value.logs?.join('\n')))
    return { tx: Buffer.from(bytes).toString('base64'), lastBlock: lastValidBlockHeight, left: value.accounts?.[0]?.lamports ?? 0 }
  }

  async function curves(mints: string[]) {
    const infos = mints.length ? await connection.getMultipleAccountsInfo(mints.map(bondingCurvePda)) : []
    return new Map(mints.map((mint, i) => [mint, infos[i] ? PUMP_SDK.decodeBondingCurveNullable(infos[i]) : null]))
  }
  const swapState = (mint: string, user: PublicKey) => amm.swapSolanaState(canonicalPumpPoolPda(new PublicKey(mint)), user)
  const priced = (state: Awaited<ReturnType<typeof swapState>>) => ({
    baseReserve: state.poolBaseAmount, quoteReserve: state.poolQuoteAmount, virtualQuoteReserves: state.pool.virtualQuoteReserves, globalConfig: state.globalConfig, baseMintAccount: state.baseMintAccount,
    baseMint: state.baseMint, coinCreator: state.pool.coinCreator, creator: state.pool.creator, feeConfig: state.feeConfig, quoteMint: state.pool.quoteMint, isMayhemMode: state.pool.isMayhemMode, creatorFeeBps: state.pool.creatorFeeBps,
  })
  async function balances(accounts: PublicKey[]) {
    const infos = accounts.length ? await connection.getMultipleAccountsInfo(accounts) : []
    return infos.map(info => info && info.data.length >= AccountLayout.span ? Number(AccountLayout.decode(info.data.subarray(0, AccountLayout.span)).amount) : 0)
  }

  // The very first buy on a brand new curve.
  async function opening(amount: BN) {
    const { global, feeConfig } = await rates()
    return { cost: getBuyV3QuoteAmountFromTokenAmount({ global, feeConfig, mintSupply: global.tokenTotalSupply, bondingCurve: newBondingCurve(global), amount, curveBaseTokenBalance: global.tokenTotalSupply }) }
  }

  return {
    mintOf: id => keyOf(id).publicKey.toBase58(),
    price: async amount => (await opening(new BN(amount))).cost.toNumber(),

    // One signature creates the coin, makes the first buy and hands all of it to the player pool. It all happens or none of it does.
    async launch({ id, creator, name, symbol, uri, amount }) {
      const user = new PublicKey(creator), mint = keyOf(id).publicKey, tokens = new BN(amount), { cost } = await opening(tokens)
      const before = await connection.getBalance(user), mine = ata(mint, user), pool = ata(mint, mint)
      const { left, ...prepared } = await prepare(user, [
        await PUMP_SDK.createV2Instruction({ mint, name, symbol, uri, creator: user, user, mayhemMode: false }),
        createAssociatedTokenAccountIdempotentInstruction(user, mine, user, mint, TOKEN),
        await PUMP_SDK.getBuyV3InstructionRaw({ user, mint, amount: tokens, quoteAmount: cost.muln(101).divn(100), tokenProgram: TOKEN }),
        createAssociatedTokenAccountIdempotentInstruction(user, pool, mint, mint, TOKEN),
        createTransferCheckedInstruction(mine, mint, pool, user, amount, DECIMALS, [], TOKEN),
      ])
      return { ...prepared, cost: cost.toNumber(), total: before - left }
    },

    async deposit({ id, from, amount }) {
      const user = new PublicKey(from), mint = keyOf(id).publicKey, pool = ata(mint, mint)
      return prepare(user, [createAssociatedTokenAccountIdempotentInstruction(user, pool, mint, mint, TOKEN), createTransferCheckedInstruction(ata(mint, user), mint, pool, user, amount, DECIMALS, [], TOKEN)])
    },

    // The player pays the network fee and opens their own token account, so nobody can farm rent from the pool.
    async payout({ id, to, amount }) {
      const user = new PublicKey(to), mint = keyOf(id).publicKey, theirs = ata(mint, user)
      return prepare(user, [createAssociatedTokenAccountIdempotentInstruction(user, theirs, user, mint, TOKEN), createTransferCheckedInstruction(ata(mint, mint), mint, theirs, mint, amount, DECIMALS, [], TOKEN)])
    },

    async trade({ mint: address, user: who, side, amount }) {
      const { global, feeConfig } = await rates(), mint = new PublicKey(address), user = new PublicKey(who), size = new BN(amount), less = (n: BN) => n.muln(100 - SLIPPAGE).divn(100).toNumber()
      const { bondingCurve, associatedUserAccountInfo, curveBaseTokenBalance } = await pump.fetchBuyState(mint, user, TOKEN)
      if (bondingCurve.complete) {
        const state = await swapState(address, user).catch(() => { throw new ChainError('This token just graduated and its trading pool is not open yet.') })
        if (side === 'buy') {
          const { base } = buyQuoteInput({ ...priced(state), quote: size, slippage: SLIPPAGE })
          return { ...await prepare(user, [room, ...await PUMP_AMM_SDK.buyQuoteInput(state, size, SLIPPAGE)]), out: base.toNumber(), min: less(base) }
        }
        const { uiQuote } = sellBaseInput({ ...priced(state), base: size, slippage: SLIPPAGE })
        return { ...await prepare(user, [room, ...await PUMP_AMM_SDK.sellBaseInput(state, size, SLIPPAGE)]), out: uiQuote.toNumber(), min: less(uiQuote) }
      }
      const common = { global, feeConfig, mintSupply: bondingCurve.tokenTotalSupply, bondingCurve, amount: size }, out = side === 'buy' ? getBuyV3TokenAmountFromQuoteAmount({ ...common, curveBaseTokenBalance }) : getSellSolAmountFromTokenAmount(common)
      if (out.lten(0)) throw new ChainError('That amount is too small.')
      const order = { bondingCurve, mint, user, slippage: SLIPPAGE, tokenProgram: TOKEN }
      const list = side === 'buy' ? await PUMP_SDK.buyExactQuoteInV3Instructions({ ...order, associatedUserAccountInfo, amount: out, quoteAmount: size }) : await PUMP_SDK.sellV3Instructions({ ...order, amount: size, quoteAmount: out })
      return { ...await prepare(user, list), out: out.toNumber(), min: less(out) }
    },

    async graduate({ mint, user }) {
      const { global } = await rates()
      return prepare(new PublicKey(user), [room, await PUMP_SDK.migrateV2Instruction({ withdrawAuthority: global.withdrawAuthority, mint: new PublicKey(mint), user: new PublicKey(user), baseTokenProgram: TOKEN, quoteTokenProgram: TOKEN_PROGRAM_ID })])
    },

    // Pays out the creator's share of every trade, first moving what is still sitting on the curve.
    async collect({ mint: address, creator }) {
      const user = new PublicKey(creator), mint = new PublicKey(address), curve = (await curves([address])).get(address)
      const sweep = curve?.creatorFee.gtn(0) ? [await PUMP_SDK.sweepCreatorFeeInstruction({ payer: user, mint, creator: user, quoteMint: curve.quoteMint })] : []
      return prepare(user, [...sweep, ...await pump.collectCoinCreatorFeeInstructions(user, user)])
    },

    async send({ signed, tx: prepared, keys, before }) {
      let tx: VersionedTransaction
      try { tx = VersionedTransaction.deserialize(Buffer.from(signed, 'base64')) } catch { throw new ChainError('That transaction could not be read.') }
      const message = tx.message.serialize(), [payer] = tx.message.staticAccountKeys
      // A pool only ever signs what was prepared here.
      if (!faithful(VersionedTransaction.deserialize(Buffer.from(prepared, 'base64')), tx)) throw new ChainError('That is not the transaction we prepared. Start again.')
      if (!signedBy(payer, message, tx.signatures[0])) throw new ChainError('The transaction was not signed.')
      if (keys.length) tx.sign(keys.map(own))
      const signature = bs58.encode(tx.signatures[0])
      await before?.(signature)
      try { await connection.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed', maxRetries: 8 }) } catch (e) {
        if (e instanceof SendTransactionError && /already been processed/i.test(e.message)) return signature
        if (e instanceof SendTransactionError) throw new ChainError(explain(e.message + (e.logs ?? []).join('\n')))
        throw new ChainError('Solana Devnet did not answer. Check again in a minute.', false)
      }
      return signature
    },

    async outcome(signature, lastBlock) {
      // The height is read first: past the deadline, anything that was going to land already has.
      const height = await connection.getBlockHeight('finalized'), { value: [status] } = await connection.getSignatureStatuses([signature], { searchTransactionHistory: true })
      if (status?.err) return 'failed'
      if (status) return status.confirmationStatus === 'processed' ? 'pending' : 'done'
      return height > lastBlock + MARGIN ? 'expired' : 'pending'
    },

    async markets(mints) {
      const { global, feeConfig } = await rates(), found = await curves(mints), fee = feeConfig?.feeTiers[0].fees, all = new Map<string, Market>()
      await Promise.all(mints.map(async mint => {
        const curve = found.get(mint)
        if (!curve) return
        let quote = curve.virtualQuoteReserves, base = curve.virtualTokenReserves, pool = false
        if (curve.complete) {
          const state = await swapState(mint, curve.creator).catch(() => null)
          if (state) { pool = true; base = state.poolBaseAmount; quote = state.poolQuoteAmount.add(state.pool.virtualQuoteReserves) }
        }
        const price = Number(quote) / 1e9 / (Number(base) / 10 ** DECIMALS)
        all.set(mint, {
          price, cap: price * Number(curve.tokenTotalSupply) / 10 ** DECIMALS, sold: 1 - Number(curve.realTokenReserves) / Number(global.initialRealTokenReserves), raised: Number(curve.realQuoteReserves) / 1e9,
          complete: curve.complete, pool, base: Number(base), quote: Number(quote), fee: fee ? Number(fee.protocolFeeBps) + Number(fee.creatorFeeBps) + (pool ? Number(fee.lpFeeBps) : 0) : 100,
        })
      }))
      return all
    },

    async pool(id) { const mint = keyOf(id).publicKey; return (await balances([ata(mint, mint)]))[0] },
    async held(owner, mints) { const got = await balances(mints.map(m => ata(new PublicKey(m), new PublicKey(owner)))); return new Map(mints.map((m, i) => [m, got[i]])) },
    shopOf: game => shopOf(game).toBase58(),
    itemOf: (item, serial) => own(`item ${item} ${serial}`).publicKey.toBase58(),
    async shop({ game, payer, name, uri }) { const user = new PublicKey(payer); return prepare(user, [openShop(shopOf(game), keeper(game), user, user, name, uri)]) },
    // Payment and item change hands in the same transaction, straight between player and creator.
    async sell({ game, item, serial, buyer, payee, price, name, uri }) {
      const user = new PublicKey(buyer), pay = price > 0 && payee !== buyer ? [SystemProgram.transfer({ fromPubkey: user, toPubkey: new PublicKey(payee), lamports: price })] : []
      return prepare(user, [...pay, makeItem(own(`item ${item} ${serial}`).publicKey, shopOf(game), keeper(game), user, user, name, uri)])
    },
    async give({ address, game, from, to }) {
      const user = new PublicKey(from)
      return prepare(user, [core([spot(new PublicKey(address), false, true), spot(shopOf(game)), spot(user, true, true), spot(user, true), spot(new PublicKey(to)), spot(SystemProgram.programId), spot(CORE)], [14, 0])])
    },
    async exists(address) { return !!await connection.getAccountInfo(new PublicKey(address)) },
    // Asks Solana, not our own records: items can be sold, sent and given away anywhere.
    async items(owner, game) {
      const filters = [{ memcmp: { offset: 0, bytes: bs58.encode(Buffer.concat([Buffer.from([1]), new PublicKey(owner).toBuffer()])) } }, ...(game === undefined ? [] : [{ memcmp: { offset: 33, bytes: bs58.encode(Buffer.concat([Buffer.from([2]), shopOf(game).toBuffer()])) } }])]
      return (await connection.getProgramAccounts(CORE, { filters, dataSlice: { offset: 0, length: 0 } })).map(a => a.pubkey.toBase58())
    },
    starter: starter.publicKey.toBase58(),
    async welcome(to, lamports) {
      await safe()
      const balance = await connection.getBalance(starter.publicKey)
      if (balance < lamports + 1_000_000) return undefined
      const { blockhash } = await latest(), tx = new VersionedTransaction(new TransactionMessage({ payerKey: starter.publicKey, recentBlockhash: blockhash, instructions: [SystemProgram.transfer({ fromPubkey: starter.publicKey, toPubkey: new PublicKey(to), lamports })] }).compileToLegacyMessage())
      tx.sign([starter])
      return connection.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed', maxRetries: 8 })
    },
    async fees(creator, mint) {
      const [vault, found] = await Promise.all([pump.getCreatorVaultBalanceBothPrograms(new PublicKey(creator)), curves([mint])])
      return Number(vault) + Number(found.get(mint)?.creatorFee ?? 0)
    },
  }
}
