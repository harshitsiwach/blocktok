import { useEffect, useRef } from 'react'
import { Check, ChevronDown, Plus, Unplug, X } from 'lucide-react'
import { useSocial } from './library.tsx'
import type { Session } from './session.tsx'

const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`

// Shows which wallet is about to pay or be paid, and lets people change it on the spot.
export function PayWith({ label = 'Paying with' }: { label?: string }) {
  const { session, wallets } = useSocial(), active = session.wallets.find(w => w.address === session.wallet?.address)
  if (!active) return null
  return <button type="button" className="pay-with" onClick={wallets}><img src={active.icon} alt=""/><span>{label} <b>{active.name}</b></span><ChevronDown/></button>
}

export function WalletDialog({ session, close }: { session: Session; close: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  return <dialog className="sheet-dialog small wallet-dialog" ref={box} aria-label="Your wallets" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <section>
      <header><h2>Your wallets</h2><button aria-label="Close" onClick={close}><X/></button></header>
      <p>Choose the one that pays and gets paid. Your profile, games and scores stay the same.</p>
      <ul>{session.wallets.map(w => { const on = w.address === session.wallet?.address; return <li key={w.address} className={on ? 'on' : ''}>
        <button aria-pressed={on} onClick={() => { session.choose(w.own ? '' : w.address); close() }}><img src={w.icon} alt=""/><span><b>{w.name}</b><small>{short(w.address)}</small></span>{on && <Check/>}</button>
        {!w.own && <button className="unplug" aria-label={`Disconnect ${w.name}`} title="Disconnect" onClick={() => session.leave(w.address)}><Unplug/></button>}
      </li> })}</ul>
      <button className="sun" onClick={() => { close(); session.connect() }}><Plus/>Connect another wallet</button>
      <small>Works with Phantom, Solflare, Backpack, Jupiter, OKX, MetaMask and other Solana wallets. Switch your wallet to Devnet first: this app only uses test SOL.</small>
    </section>
  </dialog>
}
