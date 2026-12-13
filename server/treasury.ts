import { Keypair, PublicKey, SystemProgram, Transaction } from '@solana/web3.js'
import bs58 from 'bs58'
import { keccak256, parseEther, parseUnits, toQuantity, Wallet } from 'ethers'
import { networks, type Network, type PayoutState, type Units } from '../shared/api.ts'

const BASE_SEPOLIA = 84532
const SOLANA_DEVNET = 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'

export interface Treasury {
  prepare: (to: string, units?: Units) => Promise<{ hash: string; send: () => Promise<void> }>
  status: (hash: string) => Promise<PayoutState>
}
export type Treasuries = Partial<Record<Network, Treasury>>

function endpoint(url: string) {
  return async <T>(method: string, params: unknown[] = []): Promise<T> => {
    const response = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(7000),
    })
    if (!response.ok) throw new Error('RPC unavailable')
    const data = await response.json()
    if (data.error || data.result === undefined) throw new Error('RPC request rejected')
    return data.result
  }
}

type Rpc = ReturnType<typeof endpoint>

export function baseTreasury(wallet: Wallet, rpc: Rpc): Treasury {
  return {
    async prepare(to, units = 1) {
      const value = parseEther(networks.base.amount) * BigInt(units)
      if (Number(await rpc<string>('eth_chainId')) !== BASE_SEPOLIA) throw new Error('Not Base Sepolia')
      const [balance, nonce, price, gas] = await Promise.all([
        rpc<string>('eth_getBalance', [wallet.address, 'pending']),
        rpc<string>('eth_getTransactionCount', [wallet.address, 'pending']),
        rpc<string>('eth_gasPrice'),
        rpc<string>('eth_estimateGas', [{ from: wallet.address, to, value: toQuantity(value) }]),
      ])
      const gasPrice = BigInt(price) * 12n / 10n
      const gasLimit = BigInt(gas)
      if (gasLimit > 60000n || gasPrice > parseUnits('2', 'gwei') || BigInt(balance) < value + gasPrice*gasLimit + value/10n) {
        throw new Error('Insufficient balance or fee above testnet budget')
      }
      const raw = await wallet.signTransaction({
        chainId: BASE_SEPOLIA, type: 0, to, value, gasPrice, gasLimit, nonce: Number(nonce),
      })
      const hash = keccak256(raw)
      return { hash, send: async () => {
        if (await rpc('eth_sendRawTransaction', [raw]) !== hash) throw new Error('Unknown broadcast status')
      } }
    },
    async status(hash) {
      const receipt = await rpc<{ status: string } | null>('eth_getTransactionReceipt', [hash])
      if (receipt?.status === '0x0') return 'failed'
      return receipt?.status === '0x1' ? 'confirmed' : 'pending'
    },
  }
}

export function solanaTreasury(wallet: Keypair, rpc: Rpc): Treasury {
  return {
    async prepare(to, units = 1) {
      const lamports = Number(parseUnits(networks.solana.amount, 9)) * units
      if (await rpc('getGenesisHash') !== SOLANA_DEVNET) throw new Error('Not Solana Devnet')
      const [balance, block] = await Promise.all([
        rpc<{ value: number }>('getBalance', [wallet.publicKey.toBase58(), { commitment: 'confirmed' }]),
        rpc<{ value: { blockhash: string } }>('getLatestBlockhash', [{ commitment: 'confirmed' }]),
      ])
      if (balance.value < lamports + 5000) throw new Error('Insufficient devnet SOL')
      const tx = new Transaction({ feePayer: wallet.publicKey, recentBlockhash: block.value.blockhash })
      tx.add(SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: new PublicKey(to), lamports }))
      tx.sign(wallet)
      const hash = bs58.encode(tx.signature!)
      const raw = tx.serialize().toString('base64')
      return { hash, send: async () => {
        const result = await rpc('sendTransaction', [raw, {
          encoding: 'base64', preflightCommitment: 'confirmed', maxRetries: 3,
        }])
        if (result !== hash) throw new Error('Unknown broadcast status')
      } }
    },
    async status(hash) {
      type Status = { confirmationStatus: string; err: unknown }
      const { value } = await rpc<{ value: (null | Status)[] }>('getSignatureStatuses', [[hash], { searchTransactionHistory: true }])
      const status = value[0]
      if (!status || !['confirmed','finalized'].includes(status.confirmationStatus)) return 'pending'
      return status.err ? 'failed' : 'confirmed'
    },
  }
}

export function configuredTreasuries(): Treasuries {
  const { NOVA_BASE_KEY, NOVA_SOLANA_KEY, BASE_SEPOLIA_RPC, SOLANA_DEVNET_RPC } = process.env
  const result: Treasuries = {}
  try {
    if (NOVA_BASE_KEY) {
      result.base = baseTreasury(new Wallet(NOVA_BASE_KEY), endpoint(BASE_SEPOLIA_RPC || 'https://sepolia.base.org'))
    }
  } catch { console.warn('Base payouts disabled: invalid NOVA_BASE_KEY.') }
  try {
    if (NOVA_SOLANA_KEY) {
      const key = Keypair.fromSecretKey(bs58.decode(NOVA_SOLANA_KEY))
      result.solana = solanaTreasury(key, endpoint(SOLANA_DEVNET_RPC || 'https://api.devnet.solana.com'))
    }
  } catch { console.warn('Solana payouts disabled: invalid NOVA_SOLANA_KEY.') }
  return result
}
