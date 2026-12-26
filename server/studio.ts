import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Router } from 'express'
import { MAX_TITLE, VALID_HANDLE, VALID_NAME, validName, type Remix } from '../shared/api.ts'
import { gameIds, games, isGame } from '../shared/catalog.ts'
import { validLayout } from '../shared/layout.ts'
import { ensurePilot, fail, PAGE_SIZE, pilot, search, shareCode } from './requests.ts'

const selection = `
  SELECT r.code, r.game, r.title, COALESCE(p.name, r.author) AS author, p.handle, r.listed, r.layout, r.owner = ? AS mine,
    (SELECT COUNT(*) FROM runs WHERE remix = r.code AND finished IS NOT NULL) AS plays,
    (SELECT COALESCE(MAX(score), 0) FROM runs WHERE remix = r.code AND pilot = ?) AS best`
const source = ' FROM remixes r LEFT JOIN players p ON p.id = r.owner'
function card(row: Record<string, unknown>) {
  return { ...row, handle: row.handle ?? undefined, mine: !!row.mine, listed: !!row.listed, layout: JSON.parse(String(row.layout)) } as Remix
}

export function feedReleases(db: DatabaseSync, owner: string, following: boolean, offset: number) {
  const rows = db.prepare(`${selection}, p.color${source} WHERE r.listed = 1
    ${following ? 'AND EXISTS (SELECT 1 FROM follows WHERE follower = ? AND (creator = r.owner OR EXISTS (SELECT 1 FROM reposts s WHERE s.player=creator AND s.target=r.code)))' : ''}
    ORDER BY r.rowid DESC LIMIT ? OFFSET ?`).all(owner,owner,...(following ? [owner] : []),PAGE_SIZE+1,offset)
  return rows.map(({ color, ...row }) => ({ remix: card(row), color: Number(color) }))
}

export function studio(api: Router, db: DatabaseSync, now: () => number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS remixes (
      code TEXT PRIMARY KEY, owner TEXT NOT NULL, author TEXT NOT NULL, title TEXT NOT NULL,
      game TEXT NOT NULL, layout TEXT NOT NULL, seed INTEGER NOT NULL, listed INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS studio_author ON remixes(owner);
    CREATE INDEX IF NOT EXISTS remix_scores ON runs(remix, pilot, score DESC) WHERE remix IS NOT NULL;
    CREATE INDEX IF NOT EXISTS recent_players ON runs(remix, finished, pilot) WHERE finished IS NOT NULL;
  `)
  api.get('/remixes', (req, res) => {
    const owner = pilot(req)
    const mine = req.query.scope === 'mine'
    const where = mine ? 'owner = ?' : 'listed = 1'
    const rows = db.prepare(`${selection}${source} WHERE ${where} ORDER BY r.rowid DESC LIMIT 36`)
      .all(owner, owner, ...(mine ? [owner] : []))
    res.json(rows.map(card))
  })

  api.get('/discover', (req, res) => {
    const { game, creator, feed = 'trending' } = req.query
    if (game && !isGame(game)) return fail(res,'Choose a game from the arcade.')
    if (creator && (typeof creator !== 'string' || !VALID_HANDLE.test(creator))) return fail(res,'Invalid creator handle.')
    if (feed !== 'trending' && feed !== 'new' && feed !== 'following') return fail(res,'Unknown feed.')
    if (feed === 'following' && !req.player) return fail(res,'Sign in for your following feed.',401)
    const owner = pilot(req), since = now() - 7*86_400_000
    const { text, offset } = search(req)
    const matches = gameIds.filter(id => (!game || id === game) &&
      `${games[id].name} ${games[id].genre}`.toLowerCase().includes(text))
    const filters = ['r.listed = 1']
    const args: (number | string)[] = [owner,owner,since]
    if (game) { filters.push('r.game = ?'); args.push(String(game)) }
    if (creator) { filters.push('p.handle = ?'); args.push(String(creator)) }
    if (feed === 'following') {
      filters.push('EXISTS (SELECT 1 FROM follows WHERE follower = ? AND creator = r.owner)')
      args.push(owner)
    }
    if (text) {
      filters.push(`(instr(lower(r.title || ' ' || COALESCE(p.name,r.author) || ' ' || COALESCE('@' || p.handle,'')), ?) > 0
        OR r.game IN (SELECT value FROM json_each(?)))`)
      args.push(text, JSON.stringify(matches))
    }
    const sort = feed === 'trending' ? 'active DESC, plays DESC, r.rowid DESC' : 'r.rowid DESC'
    const rows = db.prepare(`${selection},
      (SELECT COUNT(DISTINCT pilot) FROM runs WHERE remix = r.code AND finished > ?) AS active
      ${source} WHERE ${filters.join(' AND ')} ORDER BY ${sort} LIMIT ? OFFSET ?`).all(...args,PAGE_SIZE+1,offset)
    const originals = []
    if (!creator && !offset && feed === 'trending' && matches.length) {
      const stats = db.prepare(`SELECT game, COUNT(*) AS plays, COUNT(DISTINCT CASE WHEN finished > ? THEN pilot END) AS active
        FROM runs WHERE finished IS NOT NULL AND remix IS NULL GROUP BY game`).all(since)
      for (const game of matches) {
        const stat = stats.find(s => s.game === game)
        originals.push({ game, plays: Number(stat?.plays ?? 0), active: Number(stat?.active ?? 0) })
      }
      originals.sort((a,b) => b.active - a.active || b.plays - a.plays)
    }
    res.json({ originals, remixes: rows.slice(0,PAGE_SIZE).map(card), more: rows.length > PAGE_SIZE })
  })

  api.get('/remixes/:code', (req, res) => {
    const owner = pilot(req)
    const row = db.prepare(`${selection}${source} WHERE r.code = ?`).get(owner, owner, req.params.code)
    if (!row) return fail(res, 'Game not found. Check the studio code.', 404)
    const top = db.prepare(`
      SELECT COALESCE(p.name, best.name) AS name, p.handle, score, pilot = ? AS me FROM (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY pilot ORDER BY score DESC, finished, rowid) AS place
        FROM runs WHERE remix = ? AND finished IS NOT NULL
      ) best LEFT JOIN players p ON p.id = best.pilot WHERE place = 1 ORDER BY score DESC, finished LIMIT 10
    `).all(owner, req.params.code)
    res.json({ remix: card(row), leaders: top.map(r => ({ ...r, handle: r.handle ?? undefined, me: !!r.me })) })
  })
  api.post('/remixes', (req, res) => {
    const { title, game, layout } = req.body ?? {}
    const name = req.player?.name ?? req.body?.name
    if (!validName(name) || typeof title !== 'string' || title.length > MAX_TITLE || !VALID_NAME.test(title.trim())) {
      return fail(res, 'Enter a pilot name and game title using letters, numbers, spaces, - or _.')
    }
    if (!isGame(game) || !validLayout(game, layout)) return fail(res, 'Invalid game layout.')
    const owner = ensurePilot(req, res)
    const code = shareCode()
    const { pattern, setting } = layout
    // A published layout and seed are immutable so its leaderboard stays comparable.
    db.prepare(`INSERT INTO remixes(code, owner, author, title, game, layout, seed)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(code, owner, name.trim(), title.trim(), game,
      JSON.stringify({ pattern, setting }), randomBytes(4).readUInt32BE())
    res.json({ code })
  })
  api.post('/remixes/:code/visibility', (req, res) => {
    const { listed } = req.body ?? {}
    if (typeof listed !== 'boolean') return fail(res, 'Choose a visibility.')
    const result = db.prepare('UPDATE remixes SET listed = ? WHERE code = ? AND owner = ?')
      .run(Number(listed), req.params.code, pilot(req))
    if (!result.changes) return fail(res, 'Only the creator can change visibility.', 403)
    res.json({ listed })
  })
}
