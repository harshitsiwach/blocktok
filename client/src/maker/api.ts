import type { Creation } from '../../../shared/maker/doc.ts'
import type { Badge } from '../coins/api.ts'
import { VerificationRequired, withProof, type Headers, type Token } from '../postCredentials.ts'

export interface Tally { target: string; likes: number; liked: boolean; players: number; comments: number }
export interface Game { coin: Badge | null; items: number; id: number; author: string; title: string; doc: Creation; remix: { id: number; title: string } | null; created: string; likes: number; liked: boolean; players: number; comments: number; mine: boolean }
export interface Remark { id: number; author: string; body: string; created: string; mine: boolean }

// Viewing never asks for a signature. Changes do, once per sign-in, unless the caller would rather skip them quietly.
export async function call<T>(token: Token, url: string, method = 'GET', body?: object, { quiet = false, wait = 20_000 } = {}): Promise<T> {
  const send = async (headers: Headers) => {
    const res = await fetch(url, { method, headers: { ...headers, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(wait) })
    if (res.status === 401) throw new VerificationRequired()
    const data = await res.json().catch(() => null)
    if (!res.ok || !data) throw new Error(data?.error || (res.status === 429 ? 'Too many requests. Wait a minute.' : 'Could not reach the game server.'))
    return data as T
  }
  return method === 'GET' ? send(await token.read()) : quiet ? send(await token()) : withProof(token, send)
}
export const ask = <T,>(token: Token, path = '', method = 'GET', body?: object, quiet = false) => call<{ items: T[]; more: boolean }>(token, `/api/creations${path}`, method, body, { quiet })
export const problemText = (e: unknown) => e instanceof Error && e.name === 'TimeoutError' ? 'The game server took too long. Try again.' : e instanceof TypeError ? 'You seem to be offline.' : e instanceof Error ? e.message : 'Something went wrong.'
