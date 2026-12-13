import { randomBytes } from 'node:crypto'
import type { Request, Response } from 'express'
import type { Player } from '../shared/api.ts'

declare module 'express-serve-static-core' {
  interface Request {
    player?: Player & { id: string }
  }
}

export function pilot(req: Request) {
  if (req.player) return req.player.id
  return /(?:^|; *)nova_pilot=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1] ?? ''
}

export function ensurePilot(req: Request, res: Response) {
  const existing = pilot(req)
  if (existing) return existing
  const id = randomBytes(32).toString('hex')
  res.cookie('nova_pilot', id, {
    httpOnly: true, sameSite: 'lax', secure: req.secure,
    path: '/api', maxAge: 365 * 24 * 60 * 60_000,
  })
  return id
}

export const shareCode = () => randomBytes(5).toString('hex').toUpperCase()

export const PAGE_SIZE = 12
export function search(req: Request) {
  const page = Number(req.query.page ?? 0)
  const text = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase().slice(0,64) : ''
  return { text, offset: Number.isSafeInteger(page) && page > 0 && page <= 1_000_000 ? page * PAGE_SIZE : 0 }
}

export function fail(res: Response, message: string, status = 400) {
  res.status(status).json({ error: message })
}
