import bs58 from 'bs58'
import type { Network } from '../../shared/api.ts'

interface Events {
  on?: (event: string, listener: () => void) => void
  removeListener?: (event: string, listener: () => void) => void
  off?: (event: string, listener: () => void) => void
}
interface Ethereum extends Events {
  request: (payload: { method: string; params?: string[] }) => Promise<unknown>
}
interface Solana extends Events {
  connect: () => Promise<{ publicKey?: { toString(): string } } | void>
  publicKey?: { toString(): string }
  signMessage: (bytes: Uint8Array, format: 'utf8') => Promise<{ signature: Uint8Array } | Uint8Array>
}
declare global {
  interface Window {
    ethereum?: Ethereum
    phantom?: { solana?: Solana }
    solflare?: Solana
    solana?: Solana
  }
}
export interface Account {
  network: Network
  address: string
  sign: (message: string) => Promise<string>
  watch: (reset: () => void) => () => void
}

let announced: Ethereum | undefined
window.addEventListener('eip6963:announceProvider', e => {
  const provider = (e as CustomEvent).detail?.provider
  if (!announced && typeof provider?.request === 'function') announced = provider
})
window.dispatchEvent(new Event('eip6963:requestProvider'))

export const shorten = (key: string) => `${key.slice(0, 5)}...${key.slice(-4)}`
export class WalletMissing extends Error {}

function watch(provider: Events, name: string) {
  return (reset: () => void) => {
    const events = [name, 'disconnect']
    events.forEach(event => provider.on?.(event, reset))
    return () => events.forEach(event => (provider.removeListener ?? provider.off)?.call(provider, event, reset))
  }
}

export async function connect(network: Network): Promise<Account> {
  const encoder = new TextEncoder()
  if (network === 'base') {
    const provider = window.ethereum ?? announced
    if (!provider) throw new WalletMissing()
    const accounts = await provider.request({ method: 'eth_requestAccounts' })
    const address = Array.isArray(accounts) ? accounts[0] : null
    if (typeof address !== 'string' || !/^0x[0-9a-f]{40}$/i.test(address)) throw new Error('Invalid account')
    return {
      address, network, watch: watch(provider, 'accountsChanged'),
      async sign(message) {
        const hex = Array.from(encoder.encode(message), b => b.toString(16).padStart(2, '0')).join('')
        const signature = await provider.request({ method: 'personal_sign', params: [`0x${hex}`, address] })
        if (typeof signature !== 'string') throw new Error('Invalid signature')
        return signature
      },
    }
  }
  const provider = window.phantom?.solana ?? window.solflare ?? window.solana
  if (!provider) throw new WalletMissing()
  const result = await provider.connect()
  const address = (result?.publicKey ?? provider.publicKey)?.toString()
  if (!address || bs58.decode(address).length !== 32) throw new Error('Invalid account')
  return {
    address, network, watch: watch(provider, 'accountChanged'),
    async sign(message) {
      const result = await provider.signMessage(encoder.encode(message), 'utf8')
      return bs58.encode('signature' in result ? result.signature : result)
    },
  }
}
