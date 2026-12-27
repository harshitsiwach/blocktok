import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import type { Token } from './postCredentials.ts'
import type { WalletPort } from './sol.ts'

export interface Choice { address: string; name: string; icon: string; own: boolean }
export interface Session {
  state: 'guest' | 'checking' | 'in'
  id: string
  email: string
  me?: string
  token: Token
  wallet?: WalletPort
  wallets: Choice[]
  trouble: string
  login: () => void
  logout: () => Promise<void>
  connect: () => void
  choose: (address: string) => void
  leave: (address: string) => void
  qr: (address: string) => ReactNode
}
export interface Backstage { asked: number; report: (session: Partial<Session>) => void }

const stored = () => { try { return Object.keys(localStorage).some(k => k === 'privy:token' || k === 'privy:refresh_token') || document.cookie.includes('privy-session') } catch { return false } }
const nothing = () => {}

// Everyone can look around and play. The sign-in code is only fetched for people who are signed in or want to be,
// and it runs beside the app instead of around it, so signing in never restarts what is on screen.
export function SessionHost({ children, off }: { children: (session: Session) => ReactNode; off?: boolean }) {
  const [asked, ask] = useState(0), [Privy, load] = useState<ComponentType<Backstage> | null>(null), [live, set] = useState<Partial<Session>>(() => ({ state: !off && stored() ? 'checking' : 'guest' })), busy = useRef(false)
  const start = useCallback(() => {
    if (busy.current) return
    busy.current = true
    void import('virtual:sign-in').then(m => load(() => m.PrivySession)).catch(() => { busy.current = false; set({ state: 'guest', trouble: 'Sign-in could not load. Check your connection and try again.' }) })
  }, [])
  useEffect(() => { if (live.state === 'checking') start() }, [])
  const login = useCallback(() => { set(s => ({ ...s, trouble: '' })); ask(n => n + 1); start() }, [start]), report = useCallback((next: Partial<Session>) => set(old => ({ ...old, ...next })), [])
  const token = useMemo<Token>(() => Object.assign(async () => { login(); throw Error('Log in to do that. All you need is an email.') }, { read: async () => ({}), forget: nothing }), [login])
  const session: Session = { id: 'guest', email: '', wallets: [], trouble: '', logout: async () => {}, connect: login, choose: nothing, leave: nothing, qr: () => null, state: 'guest', token, ...(live.state === 'in' ? live : { state: live.state ?? 'guest', trouble: live.trouble ?? '' }), login }
  return <>{children(session)}{Privy && !off && <Privy asked={asked} report={report}/>}</>
}
