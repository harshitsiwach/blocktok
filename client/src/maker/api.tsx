import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { Creation } from '../../../shared/maker/doc.ts'
import type { Token } from '../Posts.tsx'
import { VerificationRequired } from '../postCredentials.ts'

export interface Tally { target: string; likes: number; liked: boolean; players: number; comments: number }
export interface Game { id: number; author: string; title: string; doc: Creation; remix: { id: number; title: string } | null; created: string; likes: number; liked: boolean; players: number; comments: number; mine: boolean }
export interface Remark { id: number; author: string; body: string; created: string; mine: boolean }

export async function ask<T>(token: Token, path = '', method = 'GET', body?: object): Promise<{ items: T[]; more: boolean }> {
  const open = method === 'GET' && !path.includes('feed=mine')
  // Browsing is public. A missing or unverified wallet only costs you the "liked" and "mine" marks.
  const headers = await token().catch(e => { if (open) return {} as Record<string, string>; throw e })
  const res = await fetch(`/api/creations${path}`, { method, headers: { ...headers, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15_000) })
  if (res.status === 401) throw new VerificationRequired()
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !Array.isArray(data.items)) throw new Error(data.error || (res.status === 429 ? 'Too many requests. Wait a minute.' : 'Could not reach the game server.'))
  return data
}
export const problemText = (e: unknown) => e instanceof Error && e.name === 'TimeoutError' ? 'The game server took too long. Try again.' : e instanceof TypeError ? 'You seem to be offline.' : e instanceof Error ? e.message : 'Something went wrong.'
export const needsProof = (e: unknown) => e instanceof VerificationRequired

export function Verify({ token, why, done }: { token: Token; why: string; done: () => void }) {
  const [busy, lock] = useState(false), [error, warn] = useState('')
  async function verify() {
    lock(true)
    warn('')
    try { await token(true); done() } catch { warn('Verification was cancelled or failed. Try again.') } finally { lock(false) }
  }
  return <div className="verify-card">
    <ShieldCheck/><p><b>Verify your wallet {why}</b><small>Sign a free message in Privy. No SOL needed.</small></p>
    <button className="sun" disabled={busy} onClick={verify}>{busy ? 'Checking…' : 'Verify with Privy'}</button>
    {error && <p role="alert">{error}</p>}
  </div>
}
