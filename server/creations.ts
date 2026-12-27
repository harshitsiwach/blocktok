import express from 'express'
import { rateLimit } from 'express-rate-limit'
import type { DatabaseSync } from 'node:sqlite'
import { BadCreation, LIMITS, problems, readCreation } from '../shared/maker/doc.ts'
import { isOfficial } from '../shared/official.ts'
import { identity } from './identity.ts'

const PAGE = 12, OWNED = 100, HIDE_AFTER = 5
export type Action = 'new' | 'top' | 'mine' | 'one' | 'publish' | 'update' | 'remove' | 'stats' | 'like' | 'unlike' | 'play' | 'report' | 'comments' | 'comment' | 'uncomment'
export interface Input { action: Action; actor: string; target: string; content: string; doc: string; parent: number | null; page: number }
export type Store = (input: Input) => Promise<Record<string, unknown>[]>

export function localCreations(db: DatabaseSync): Store {
  db.exec(`
    CREATE TABLE IF NOT EXISTS creations(id INTEGER PRIMARY KEY AUTOINCREMENT, author TEXT NOT NULL, title TEXT NOT NULL, doc TEXT NOT NULL, parent INTEGER, created TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS creations_author ON creations(author, id DESC);
    CREATE TABLE IF NOT EXISTS game_hearts(target TEXT, actor TEXT, PRIMARY KEY(target, actor));
    CREATE TABLE IF NOT EXISTS game_players(target TEXT, actor TEXT, PRIMARY KEY(target, actor));
    CREATE TABLE IF NOT EXISTS game_reports(target TEXT, actor TEXT, PRIMARY KEY(target, actor));
    CREATE TABLE IF NOT EXISTS game_remarks(id INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS remarks_target ON game_remarks(target, id DESC);
  `)
  const counts = (key: string) => `(SELECT count(*) FROM game_hearts WHERE target = ${key}) AS likes, (SELECT count(*) FROM game_players WHERE target = ${key}) AS players,
    (SELECT count(*) FROM game_remarks WHERE target = ${key}) AS comments, EXISTS(SELECT 1 FROM game_hearts WHERE target = ${key} AND actor = $actor) AS liked`
  const cards = `SELECT c.*, c.author = $actor AS mine, (SELECT title FROM creations WHERE id = c.parent) AS source, ${counts('CAST(c.id AS TEXT)')} FROM creations c`
  const stats = (target: string, actor: string) => ({ target, ...db.prepare(`SELECT ${counts('$target')}`).get({ target, actor }) })
  const one = (target: string, actor: string) => db.prepare(`${cards} WHERE c.id = $target`).all({ actor, target })
  const exists = (target: string) => isOfficial(target) || !!db.prepare('SELECT 1 FROM creations WHERE id = ?').get(target)

  return async ({ action, actor, target, content, doc, parent, page }) => {
    const now = new Date().toISOString()
    switch (action) {
      case 'new': case 'top':
        return db.prepare(`${cards} WHERE ($find = '' OR instr(lower(c.title), $find) > 0) AND (SELECT count(*) FROM game_reports WHERE target = CAST(c.id AS TEXT)) < ${HIDE_AFTER}
          ORDER BY ${action === 'top' ? 'likes * 3 + players DESC, ' : ''}c.id DESC LIMIT ${PAGE + 1} OFFSET $offset`).all({ actor, find: content.toLowerCase(), offset: page * PAGE })
      case 'mine': return db.prepare(`${cards} WHERE c.author = $actor ORDER BY c.id DESC LIMIT ${PAGE + 1} OFFSET $offset`).all({ actor, offset: page * PAGE })
      case 'one': return one(target, actor)
      case 'publish': {
        if (Number(db.prepare('SELECT count(*) AS n FROM creations WHERE author = ?').get(actor)!.n) >= OWNED) return []
        const { lastInsertRowid } = db.prepare('INSERT INTO creations(author, title, doc, parent, created) VALUES (?, ?, ?, (SELECT id FROM creations WHERE id = ?), ?)').run(actor, content, doc, parent, now)
        return one(String(lastInsertRowid), actor)
      }
      case 'update': return db.prepare('UPDATE creations SET title = ?, doc = ? WHERE id = ? AND author = ?').run(content, doc, target, actor).changes ? one(target, actor) : []
      case 'remove': {
        const gone = db.prepare('DELETE FROM creations WHERE id = ? AND author = ?').run(target, actor).changes
        if (gone) for (const table of ['game_hearts', 'game_players', 'game_reports', 'game_remarks']) db.prepare(`DELETE FROM ${table} WHERE target = ?`).run(target)
        return gone ? [{ target }] : []
      }
      case 'stats': return target.split(',').map(id => stats(id, actor))
      case 'comments': return db.prepare(`SELECT id, author, body, created, author = $actor AS mine FROM game_remarks WHERE target = $target ORDER BY id DESC LIMIT ${PAGE + 1} OFFSET $offset`).all({ actor, target, offset: page * PAGE })
    }
    if (!exists(target)) return []
    switch (action) {
      case 'like': db.prepare('INSERT OR IGNORE INTO game_hearts VALUES (?, ?)').run(target, actor); break
      case 'unlike': db.prepare('DELETE FROM game_hearts WHERE target = ? AND actor = ?').run(target, actor); break
      case 'play': db.prepare('INSERT OR IGNORE INTO game_players VALUES (?, ?)').run(target, actor); break
      case 'report': db.prepare('INSERT OR IGNORE INTO game_reports VALUES (?, ?)').run(target, actor); break
      case 'comment': db.prepare('INSERT INTO game_remarks(target, author, body, created) VALUES (?, ?, ?, ?)').run(target, actor, content, now); break
      case 'uncomment': if (!db.prepare('DELETE FROM game_remarks WHERE id = ? AND target = ? AND author = ?').run(content, target, actor).changes) return []; break
    }
    return [stats(target, actor)]
  }
}

export function supabaseCreations(url: string, key: string): Store {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) || !key.startsWith('sb_secret_')) throw Error('Check Supabase URL and server secret key')
  return async input => {
    const res = await fetch(new URL('/rest/v1/rpc/blocktok_creations', url), {
      method: 'POST', redirect: 'error', headers: { apikey: key, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ ...input, doc: input.doc ? JSON.parse(input.doc) : null, official: isOfficial(input.target) }),
    })
    if (!res.ok) throw Error('Database unavailable')
    return (await res.json() as { item: Record<string, unknown> }[]).map(row => row.item)
  }
}

const short = (address: unknown) => { const a = String(address); return a.length > 14 ? `${a.slice(0, 6)}…${a.slice(-5)}` : a }
const flag = (v: unknown) => v === true || v === 1

// Creators appear as shortened wallet addresses. The full address never leaves the server.
function card(row: Record<string, unknown>) {
  const { id, author, title, doc, parent, source, created, likes, liked, players, comments, mine } = row
  return { id: Number(id), author: short(author), title, doc: typeof doc === 'string' ? JSON.parse(doc) : doc, remix: parent && source ? { id: Number(parent), title: source } : null, created, likes: Number(likes), liked: flag(liked), players: Number(players), comments: Number(comments), mine: flag(mine) }
}
const tally = (row: Record<string, unknown>) => ({ target: row.target, likes: Number(row.likes), liked: flag(row.liked), players: Number(row.players), comments: Number(row.comments) })

// Which games have a token, and how many items each one sells. Games with a token are locked, because players are paid by their scores.
export interface Extras { coins: Record<string, unknown>[]; shops: Record<string, unknown>[] }
export type Badges = (games: number[]) => Promise<Extras>
const none: Extras = { coins: [], shops: [] }
export function creationsRouter(store?: Store, authenticate = identity, badges: Badges = async () => none) {
  const router = express.Router()
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
  router.use(rateLimit({ windowMs: 60_000, limit: 240 }), express.json({ limit: LIMITS.bytes + 4000 }))
  router.use(async (req, res, next) => {
    if (!store) return void res.status(503).json({ error: 'Community games are awaiting database setup.' })
    res.locals.actor = await authenticate(req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? '', undefined, req.get('X-Post-Proof')) ?? ''
    // Published games are public. Anything that writes needs a verified wallet.
    if (!res.locals.actor && req.method !== 'GET') return void res.status(401).json({ error: 'Reconnect your Privy wallet to do that.' })
    next()
  })
  const ask = async (res: express.Response, action: Action, values: Partial<Input> = {}) => {
    try { return await store!({ action, actor: res.locals.actor, target: '', content: '', doc: '', parent: null, page: 0, ...values }) } catch { res.status(503).json({ error: 'Community games are temporarily unavailable.' }) }
  }
  const cards = async (rows: Record<string, unknown>[]) => {
    const { coins, shops } = rows.length ? await badges(rows.map(r => Number(r.id))).catch(() => none) : none, coin = new Map(coins.map(c => [Number(c.game), c])), stock = new Map(shops.map(s => [Number(s.game), Number(s.items)]))
    return rows.map(row => ({ ...card(row), coin: coin.get(Number(row.id)) ?? null, items: stock.get(Number(row.id)) ?? 0 }))
  }
  const locked = async (id: string, res: express.Response, token: string, sold = '') => {
    const { coins, shops } = await badges([Number(id)]).catch(() => none), why = coins.length ? token : shops.some(s => Number(s.sold)) ? sold : ''
    if (why) res.status(409).json({ error: why })
    return !!why
  }
  const pageOf = (req: express.Request) => { const n = Number(req.query.page ?? 0); return Number.isSafeInteger(n) && n > 0 ? Math.min(n, 5000) : 0 }
  const clean = (text: unknown) => typeof text === 'string' ? text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim() : ''

  router.get('/', async (req, res) => {
    const feed = req.query.feed === 'mine' ? 'mine' : req.query.feed === 'top' ? 'top' : 'new'
    // A creator's list is as public as the games on it. Without proof, nothing in it is marked as liked.
    const author = String(req.query.author ?? ''), open = feed === 'mine' && !res.locals.actor
    if (open && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(author)) return void res.status(400).json({ error: 'Choose a creator.' })
    const rows = await ask(res, feed, { content: clean(req.query.q).slice(0, LIMITS.title), page: pageOf(req), ...(open ? { actor: author } : {}) })
    if (rows) res.json({ items: (await cards(rows.slice(0, PAGE))).map(game => open ? { ...game, liked: false } : game), more: rows.length > PAGE })
  })
  router.get('/stats', async (req, res) => {
    const ids = String(req.query.ids ?? '').split(',').filter(isOfficial)
    const rows = ids.length ? await ask(res, 'stats', { target: ids.join(',') }) : []
    if (rows) res.json({ items: rows.map(tally), more: false })
  })
  const paced = rateLimit({ windowMs: 60_000, limit: 6, skipFailedRequests: true, message: { error: 'You are publishing very fast. Wait a minute.' } })
  function submitted(req: express.Request, res: express.Response) {
    let doc
    try { doc = readCreation(req.body?.doc) } catch (e) { return void res.status(400).json({ error: e instanceof BadCreation ? e.message : 'That game could not be read.' }) }
    const [problem] = problems(doc), text = JSON.stringify(doc)
    if (problem) return void res.status(400).json({ error: problem })
    if (Buffer.byteLength(text) > LIMITS.bytes) return void res.status(413).json({ error: 'That game is too big. Remove some drawings or level space.' })
    return { content: doc.title, doc: text }
  }
  router.post('/', paced, async (req, res) => {
    const made = submitted(req, res), parent = Number(req.body?.parent)
    const rows = made && await ask(res, 'publish', { ...made, parent: Number.isSafeInteger(parent) && parent > 0 ? parent : null })
    if (rows) res.status(rows.length ? 201 : 409).json(rows.length ? { items: await cards(rows), more: false } : { error: `You can publish up to ${OWNED} games. Delete one first.` })
  })

  const target = (req: express.Request, res: express.Response, made = false) => {
    const id = String(req.params.target)
    if ((!made && isOfficial(id)) || /^[1-9]\d{0,14}$/.test(id)) return id
    res.status(404).json({ error: 'Game not found.' })
  }
  router.get('/:target', async (req, res) => {
    const id = target(req, res, true), rows = id && await ask(res, 'one', { target: id })
    if (rows) res.status(rows.length ? 200 : 404).json(rows.length ? { items: await cards(rows), more: false } : { error: 'That game is gone.' })
  })
  router.put('/:target', paced, async (req, res) => {
    const id = target(req, res, true), made = id && submitted(req, res)
    if (!id || !made || await locked(id, res, 'This game has a token, so its rules are locked to keep scores fair. Publish your changes as a new game.')) return
    const rows = await ask(res, 'update', { ...made, target: id })
    if (rows) res.status(rows.length ? 200 : 403).json(rows.length ? { items: await cards(rows), more: false } : { error: 'Only the creator can update this game.' })
  })
  router.delete('/:target', async (req, res) => {
    const id = target(req, res, true)
    if (!id || await locked(id, res, 'This game has a token that players are earning, so it cannot be deleted.', 'People own items from this game, so it cannot be deleted.')) return
    const rows = await ask(res, 'remove', { target: id })
    if (rows) res.status(rows.length ? 200 : 403).json(rows.length ? { items: [], more: false } : { error: 'Only the creator can delete this game.' })
  })
  const react = (action: Action): express.RequestHandler => async (req, res) => {
    const id = target(req, res), rows = id && await ask(res, action, { target: id })
    if (rows) res.status(rows.length ? 200 : 404).json(rows.length ? { items: rows.map(tally), more: false } : { error: 'That game is gone.' })
  }
  router.put('/:target/like', react('like'))
  router.delete('/:target/like', react('unlike'))
  router.post('/:target/play', react('play'))
  router.post('/:target/report', rateLimit({ windowMs: 60_000, limit: 6 }), react('report'))
  router.get('/:target/comments', async (req, res) => {
    const id = target(req, res), rows = id && await ask(res, 'comments', { target: id, page: pageOf(req) })
    if (rows) res.json({ items: rows.slice(0, PAGE).map(r => ({ id: Number(r.id), author: short(r.author), body: r.body, created: r.created, mine: flag(r.mine) })), more: rows.length > PAGE })
  })
  router.post('/:target/comments', rateLimit({ windowMs: 60_000, limit: 12, message: { error: 'Too many comments. Try again in a minute.' } }), async (req, res) => {
    const id = target(req, res), content = clean(req.body?.text)
    if (!id) return
    if (!content || content.length > 280) return void res.status(400).json({ error: 'Write 1-280 characters.' })
    const rows = await ask(res, 'comment', { target: id, content })
    if (rows) res.status(rows.length ? 201 : 404).json(rows.length ? { items: rows.map(tally), more: false } : { error: 'That game is gone.' })
  })
  router.delete('/:target/comments/:id', async (req, res) => {
    const id = target(req, res), content = String(req.params.id)
    if (!id) return
    const rows = /^[1-9]\d{0,14}$/.test(content) ? await ask(res, 'uncomment', { target: id, content }) : []
    if (rows) res.status(rows.length ? 200 : 403).json(rows.length ? { items: rows.map(tally), more: false } : { error: 'Only the author can delete this comment.' })
  })
  router.use((error: { type?: string }, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(error.type === 'entity.too.large' ? 413 : 400).json({ error: error.type === 'entity.too.large' ? 'That game is too big.' : 'That request could not be read.' }) })
  return router
}
