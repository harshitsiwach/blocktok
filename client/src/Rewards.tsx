import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronRight, ExternalLink, LogOut, RefreshCw, ShieldCheck, Ticket, Wallet } from 'lucide-react'
import { networks, rewardAmount, type Challenge, type Network, type Receipt, type Rewards } from '../../shared/api.ts'
import { games } from '../../shared/catalog.ts'
import { TICKET_SCORE } from '../../shared/tape.ts'
import { api } from './api.ts'
import { format, type Panel } from './profile.ts'
import { connect, shorten, WalletMissing, type Account } from './wallet.ts'
import './rewards.css'

const chains: Network[] = ['base', 'solana']

export function useRewards() {
  const [wallet, setWallet] = useState<Account | null>(null)
  const [status, set] = useState<Rewards | null>(null)
  const [offline, setOffline] = useState(false)
  const latest = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++latest.current
    try {
      const result = await api<Rewards>('rewards', undefined, 10_000)
      if (latest.current === id) {
        set(result)
        setOffline(false)
      }
    } catch {
      if (latest.current === id) setOffline(true)
    }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => wallet?.watch(() => setWallet(null)), [wallet])
  return { wallet, setWallet, status, offline, refresh }
}

interface Props {
  account: ReturnType<typeof useRewards>
  open: (panel: Panel | null) => void
}

function Chain({ network }: { network: Network }) {
  return network === 'base'
    ? <svg className="chain-logo" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="20" fill="#115bff"/>
      <path d="M7 19a13 13 0 1 1 0 2h16v-2Z" fill="white"/>
    </svg>
    : <svg className="chain-logo" viewBox="0 0 40 40" aria-hidden="true">
      <defs><linearGradient id="sol" x2=".25" y2="1">
        <stop stopColor="#19f7ab"/><stop offset="1" stopColor="#ad4dff"/>
      </linearGradient></defs>
      <circle cx="20" cy="20" r="20" fill="#08091c" />
      <path fill="url(#sol)" d="M12 10h21l-5 5H7Zm-5 7.5h21l5 5H12Zm5 7.5h21l-5 5H7Z" />
    </svg>
}

export function WalletPicker({ account, open }: Props) {
  const [busy, setBusy] = useState<Network>()
  const [missing, setMissing] = useState<Network>()
  const [error, setError] = useState('')
  const active = useRef(true)
  useEffect(() => () => { active.current = false }, [])
  async function choose(chain: Network) {
    setBusy(chain)
    setMissing(undefined)
    setError('')
    try {
      const connection = await connect(chain)
      if (active.current) {
        account.setWallet(connection)
        open('rewards')
      }
    } catch (e) {
      if (e instanceof WalletMissing) setMissing(chain)
      else setError('Could not connect. Unlock your wallet and approve the connection to continue.')
    } finally {
      setBusy(undefined)
    }
  }
  return <>
    <p className="sub">Choose where to receive your testnet rewards. You can play without connecting.</p>
    <div className="list">
      {chains.map(n => <button key={n} className="row network" disabled={!!busy} onClick={() => choose(n)}>
        <Chain network={n}/>
        <span>{networks[n].name}
          <small>{busy === n ? 'Waiting for wallet...' : n === 'base' ? 'EVM / MetaMask or Coinbase Wallet' : 'Phantom or Solflare'}</small>
        </span>
        <ChevronRight/>
      </button>)}
    </div>
    {missing && <div className="wallet-error" role="status">
      No {networks[missing].family} wallet detected. Open this page in your wallet browser or install a browser extension.
      <a href={missing === 'base' ? 'https://metamask.io/download/' : 'https://phantom.com/download'} target="_blank" rel="noreferrer">
        Get {missing === 'base' ? 'MetaMask' : 'Phantom'} <ExternalLink/>
      </a>
    </div>}
    {error && <p className="wallet-error" role="status">{error}</p>}
    <p className="safety"><ShieldCheck/>Connecting only shares your public address. Claims require a message signature, never a payment.</p>
  </>
}

function ReceiptLink({ receipt }: { receipt: Receipt }) {
  const { hash, network, status } = receipt
  const url = network === 'base' ? `https://sepolia.basescan.org/tx/${hash}` :
    `https://explorer.solana.com/tx/${hash}?cluster=devnet`
  const text = status === 'confirmed' ? 'Confirmed' : status === 'failed' ? 'Failed, ticket restored' : 'Pending confirmation'
  return <a className="receipt" href={url} target="_blank" rel="noreferrer">
    {networks[network].name}: {text} <ExternalLink/>
  </a>
}

export function RewardsPanel({ account, open }: Props) {
  const { wallet, setWallet, status, offline, refresh } = account
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const active = useRef(false)
  useEffect(() => {
    active.current = true
    void refresh()
    return () => { active.current = false }
  }, [refresh])
  const pending = status?.recent?.status === 'pending'
  useEffect(() => {
    if (!pending || offline) return
    const timer = setTimeout(refresh, 7000)
    return () => clearTimeout(timer)
  }, [status, pending, offline, refresh])

  async function claim() {
    if (!wallet || busy) return
    setError('')
    setBusy('Checking ticket...')
    try {
      const { address, network } = wallet
      const offer = await api<Challenge>('challenge', { network, address })
      if (!active.current) return
      setBusy('Sign in your wallet...')
      const signature = await wallet.sign(offer.message).catch(() => null)
      if (!signature) throw new Error('Signature not received. Your ticket has not been spent.')
      if (!active.current) return
      setBusy('Submitting claim...')
      await api<Receipt>('claim', { nonce: offer.nonce, signature }, 28_000)
    } catch (e) {
      setError(e instanceof Error && e.name === 'Error' ? e.message : 'Connection lost. Check your latest receipt before retrying.')
    } finally {
      await refresh()
      setBusy('')
    }
  }

  const chain = wallet && networks[wallet.network]
  const prize = status?.prize
  const units = prize?.units ?? 1
  const available = wallet && status?.availability[wallet.network]
  const paused = status && (wallet ? available === 'offline' : chains.every(n => status.availability[n] === 'offline'))
  const canClaim = status && !offline && status.tickets > 0 && !status.claimedToday && available === 'ready'
  return <>
    <div className="tickets">
      <Ticket/>
      <span>{offline ? 'Offline' : status ? `${format(status.tickets)} ticket${status.tickets === 1 ? '' : 's'}` : 'Checking tickets...'}</span>
      <button aria-label="Refresh tickets" onClick={refresh} disabled={!!busy}><RefreshCw/></button>
    </div>
    {prize && <p className="prize-info">{games[prize.game].name} Weekly Cup &middot; #{prize.place} &middot; {units}x prize up next</p>}
    <p className="sub">Score {format(TICKET_SCORE)}+ in a verified solo run or duel to earn a ticket. Weekly prizes redeem first. One claim per UTC day.</p>
    {wallet && chain ? <div className="row network connected">
      <Chain network={wallet.network}/>
      <span>{chain.name}<small title={wallet.address}>{shorten(wallet.address)}</small></span>
      <button aria-label="Disconnect wallet" title="Disconnect wallet" disabled={!!busy} onClick={() => { setWallet(null); setError('') }}><LogOut/></button>
    </div> : <div className="reward-options">
      {chains.map(n => <button key={n} className="network" onClick={() => open('wallet')}>
        <Chain network={n}/><span>{rewardAmount(n,units)} {networks[n].symbol}<small>{networks[n].name}</small></span>
      </button>)}
    </div>}
    <div className="claim-note" role="status">
      {offline ? 'The rewards server is offline. Local practice runs do not earn tickets.'
        : status?.claimedToday ? 'Daily reward used. Your next claim opens at 00:00 UTC.'
          : paused ? 'Transfers are paused until the testnet treasury is configured. Your pilot keeps the tickets.'
            : available === 'limit' ? 'Daily treasury limit reached. Try again after 00:00 UTC.'
              : 'Testnet tokens have no cash value. The treasury covers network fees.'}
    </div>
    {error && <p className="wallet-error" role="alert">{error}</p>}
    {!wallet || !chain ? <button className="primary" onClick={() => open('wallet')}><Wallet/>Connect wallet</button> :
      <button className="primary" disabled={!canClaim || !!busy} onClick={claim}>
        {busy || `Claim ${rewardAmount(wallet.network,units)} ${chain.symbol}`}
      </button>}
    {status?.recent && <ReceiptLink receipt={status.recent}/>}
  </>
}
