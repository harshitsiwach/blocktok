import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import '../src/buffer.ts'
import { getAccessToken, getIdentityToken, PrivyProvider, useConnectWallet, usePrivy } from '@privy-io/react-auth'
import { toSolanaWalletConnectors, useSignAndSendTransaction, useSignMessage, useSignTransaction, useWallets } from '@privy-io/react-auth/solana'
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit'
import { getWallets } from '@wallet-standard/app'
import type { Wallet } from '@wallet-standard/base'
import { QRCodeSVG } from 'qrcode.react'
import { appId } from '../../shared/privy.ts'
import { aside } from '../src/aside.ts'
import { postCredentials } from '../src/postCredentials.ts'
import type { Backstage, Choice } from '../src/session.tsx'
import { endpoint, solWallet } from '../src/sol.ts'

const KEY = 'blocktok:wallet', nobody = { address: '', name: '' }
const chosen = (): typeof nobody => { try { return { ...nobody, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return nobody } }
const keep = (wallet: typeof nobody) => { try { localStorage.setItem(KEY, JSON.stringify(wallet)) } catch { /* Chosen again next time. */ } }
// Privy forgets outside wallets on every reload. Ask the one that was in use to come back, silently: it only answers if the player already let us in.
function wake(name: string) {
  const { get, on } = getWallets(), call = (...list: readonly Wallet[]) => list.forEach(w => { if (w.name === name) void (w.features['standard:connect'] as { connect: (o: { silent: boolean }) => Promise<unknown> } | undefined)?.connect({ silent: true }).catch(() => {}) })
  call(...get())
  return on('register', call)
}
const outside: ['phantom', 'solflare', 'backpack', 'jupiter', 'okx_wallet', 'detected_solana_wallets', 'wallet_connect_qr_solana'] = ['phantom', 'solflare', 'backpack', 'jupiter', 'okx_wallet', 'detected_solana_wallets', 'wallet_connect_qr_solana']
// Logging in with a wallet instead of an email has to be allowed in the Privy dashboard. The server checks and says so in the page.
const walletLogin = document.querySelector<HTMLMetaElement>('meta[name=blocktok-wallet-login]')?.content === 'on'
const qr = (address: string) => <QRCodeSVG value={address} size={180} marginSize={4} level="M"/>

function Account({ asked, report }: Backstage) {
  const { ready, authenticated, user, login, logout } = usePrivy(), { wallets, ready: walletsReady } = useWallets(), { signMessage } = useSignMessage(), { signTransaction } = useSignTransaction(), { signAndSendTransaction } = useSignAndSendTransaction()
  const [{ address: pick }, choose] = useState(chosen), handled = useRef(0), pause = (ms: number) => new Promise(done => setTimeout(done, ms))
  const { connectWallet } = useConnectWallet({ onSuccess: ({ wallet }) => { const next = { address: wallet.address, name: wallet.meta.name }; keep(next); choose(next) } })
  const linked = user?.linkedAccounts.find(a => a.type === 'wallet' && a.chainType === 'solana' && a.walletClientType === 'privy'), own = linked?.type === 'wallet' && walletsReady ? wallets.find(w => w.address === linked.address) : undefined
  const others = wallets.filter(w => w.address !== own?.address && !('isPrivyWallet' in w.standardWallet)), other = authenticated ? others.find(w => w.address === pick) : undefined, active = other ?? own
  // Signing hooks change on every render. The app keeps one stable set of functions that always reach the latest.
  const now = useRef({ signMessage, signTransaction, signAndSendTransaction, wallets })
  now.current = { signMessage, signTransaction, signAndSendTransaction, wallets }
  const use = (address: string) => { const next = { address, name: now.current.wallets.find(w => w.address === address)?.standardWallet.name ?? '' }; keep(next); choose(next) }
  const find = (address: string) => { const wallet = now.current.wallets.find(w => w.address === address); if (!wallet) throw Error('That wallet is no longer connected. Connect it again.'); return wallet }
  const sign = (address: string) => async (message: Uint8Array) => (await aside(async () => now.current.signMessage({ wallet: find(address), message, options: { uiOptions: {
    showWalletUIs: true, title: 'Confirm it’s you', description: 'Sign once to like, post, publish and earn. It is free and moves no funds.', buttonText: 'Sign and continue' } } }))).signature

  const token = useMemo(() => postCredentials(user?.id, own?.address, getIdentityToken, getAccessToken, sign(own?.address ?? ''), other && { address: other.address, sign: sign(other.address) }), [user?.id, own?.address, other?.address])
  const port = useMemo(() => active && solWallet(active.address, async transaction => (await aside(async () => now.current.signAndSendTransaction({
    wallet: find(active.address), transaction, chain: 'solana:devnet', options: { uiOptions: { showWalletUIs: true }, sponsor: false, skipSimulation: false, optimisticBroadcast: false } }))).signature,
  async (transaction, action) => (await aside(async () => now.current.signTransaction({ wallet: find(active.address), transaction, chain: 'solana:devnet', options: { uiOptions: {
    showWalletUIs: true, description: `${action} On Solana Devnet, with test SOL only.`, buttonText: 'Approve', successHeader: 'Approved', successDescription: 'Close this window to finish.' } } }))).signedTransaction), [active?.address])
  const choices: Choice[] = [...(own ? [{ address: own.address, name: 'BlockTok wallet', icon: '/blocktok.svg', own: true }] : []), ...others.map(w => ({ address: w.address, name: w.standardWallet.name, icon: w.standardWallet.icon, own: false }))]

  useEffect(() => {
    if (!ready) return
    if (!authenticated || !user) return report({ state: 'guest' })
    report({
      state: 'in', id: user.id, email: user.email?.address ?? (user.wallet ? `${user.wallet.address.slice(0, 4)}…${user.wallet.address.slice(-4)}` : 'BlockTok player'), me: own?.address, token, wallet: port, wallets: choices, qr, choose: use,
      connect: () => void aside(async () => { connectWallet({ walletChainType: 'solana-only', walletList: [...outside], description: 'Pay and get paid with a wallet you already have.' }); await pause(600); while (document.getElementById('privy-modal-content')) await pause(200) }),
      leave: address => { if (address === pick) use(''); void now.current.wallets.find(w => w.address === address)?.disconnect().catch(() => {}) },
      logout: async () => { token.forget(); await logout(); report({ state: 'guest' }) },
    })
  }, [ready, authenticated, user?.id, own?.address, port, token, choices.map(c => c.address + c.name).join()])
  useEffect(() => { const { name } = chosen(); if (authenticated && name) return wake(name) }, [authenticated])
  useEffect(() => { if (ready && asked > handled.current) { handled.current = asked; if (!authenticated) login() } }, [ready, asked, authenticated])
  return null
}

class Boundary extends Component<{ children: ReactNode; failed: () => void }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.failed() }
  render() { return this.state.failed ? null : this.props.children }
}

export function PrivySession(props: Backstage) {
  const config = useMemo(() => ({
    appearance: { theme: 'dark' as const, accentColor: '#FFCA29' as const, logo: `${location.origin}/blocktok.svg`, walletChainType: 'solana-only' as const, walletList: [...outside], showWalletLoginFirst: false },
    loginMethods: (walletLogin ? ['email', 'wallet'] : ['email']) as ('email' | 'wallet')[],
    embeddedWallets: { solana: { createOnLogin: 'all-users' as const } }, externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
    solana: { rpcs: { 'solana:devnet': { rpc: createSolanaRpc(endpoint), rpcSubscriptions: createSolanaRpcSubscriptions(endpoint.replace('https:', 'wss:')) } } },
  }), [])
  return <Boundary failed={() => props.report({ state: 'guest', trouble: 'Sign-in stopped working. Reload the page and try again.' })}><PrivyProvider appId={appId} config={config}><Account {...props}/></PrivyProvider></Boundary>
}
