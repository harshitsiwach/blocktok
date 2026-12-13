import { writeFileSync } from 'node:fs'
import { Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import { Wallet } from 'ethers'

const base = Wallet.createRandom()
const solana = Keypair.generate()
const env = `NOVA_BASE_KEY=${base.privateKey}\nNOVA_SOLANA_KEY=${bs58.encode(solana.secretKey)}\n`

try {
  writeFileSync(new URL('../.env', import.meta.url), env, { flag: 'wx', mode: 0o600 })
  console.log('Created .env for testnet use only. Keep this file private.')
  console.log('Fund Base Sepolia with test ETH:', base.address)
  console.log('Fund Solana Devnet with test SOL:', solana.publicKey.toBase58())
  console.log('Restart Nova Rush after funding. Never deposit mainnet assets.')
} catch {
  console.error('Cannot create .env. This command never overwrites an existing file.')
  process.exitCode = 1
}
