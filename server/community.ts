import type { DatabaseSync } from 'node:sqlite'
import type { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { MAX_COMMENT, VALID_CODE, validName, type CommentPage, type GameComment, type Highlight,
  type Reactions, type SocialFeed } from '../shared/api.ts'
import { gameIds, games, isGame, type GameId } from '../shared/catalog.ts'
import { ensurePilot, fail, PAGE_SIZE, pilot, search } from './requests.ts'
import { feedReleases } from './studio.ts'

export function community(api: Router, db: DatabaseSync, now: () => number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS game_likes (
      target TEXT NOT NULL, pilot TEXT NOT NULL, PRIMARY KEY (target, pilot)
    );
    CREATE TABLE IF NOT EXISTS game_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT NOT NULL, pilot TEXT NOT NULL,
      name TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS comment_thread ON game_comments(target, id DESC);
    CREATE INDEX IF NOT EXISTS comment_author ON game_comments(pilot);
    CREATE INDEX IF NOT EXISTS like_author ON game_likes(pilot);
  `)
  const counts = db.prepare(`SELECT COUNT(*) AS likes, COUNT(*) FILTER (WHERE pilot = ?) AS liked,
    (SELECT COUNT(*) FROM game_comments WHERE target = ?) AS comments FROM game_likes WHERE target = ?`)
  const comments = db.prepare(`SELECT c.id, COALESCE(p.name, c.name) AS name, p.handle, p.color,
    c.body, c.created, c.pilot = ? AS mine
    FROM game_comments c LEFT JOIN players p ON p.id = c.pilot
    WHERE c.target = ? AND c.id < ? ORDER BY c.id DESC LIMIT ?`)

  function read(target: string, owner: string, limit: number, before = Number.MAX_SAFE_INTEGER): GameComment[] {
    return comments.all(owner,target,before,limit).map(c => ({
      id: Number(c.id), name: String(c.name), handle: c.handle ? String(c.handle) : undefined,
      color: Number(c.color), body: String(c.body), created: Number(c.created), mine: !!c.mine,
    }))
  }
  function reactions(target: string, owner: string): Reactions {
    const row = counts.get(owner,target,target)!
    return {
      likes: Number(row.likes), liked: !!row.liked, comments: Number(row.comments),
      latest: row.comments ? read(target,owner,1)[0] : null,
    }
  }

  const originalStats = db.prepare(`SELECT game, COUNT(*) AS plays,
    COUNT(DISTINCT CASE WHEN finished > ? THEN pilot END) AS active FROM runs
    WHERE finished IS NOT NULL AND remix IS NULL GROUP BY game`)
  // Feature a player's best verified public run, not every retry or private duel.
  const bests = db.prepare(`WITH personal AS (
    SELECT r.game, p.handle, p.name, p.color, r.score, r.finished, r.rowid AS arrival,
      ROW_NUMBER() OVER (PARTITION BY r.game, r.pilot ORDER BY r.score DESC, r.finished, r.rowid) AS attempt
    FROM runs r JOIN players p ON p.id = r.pilot
    WHERE r.finished IS NOT NULL AND r.remix IS NULL AND r.duel IS NULL AND r.score > 0
      AND (? = 0 OR EXISTS (SELECT 1 FROM follows WHERE follower = ? AND creator = r.pilot))
  ), latest AS (
    SELECT *, ROW_NUMBER() OVER (PARTITION BY game ORDER BY finished DESC, arrival DESC) AS position
    FROM personal WHERE attempt = 1
  ) SELECT game, handle, name, color, score, finished FROM latest WHERE position = 1`)
  api.get('/feed', (req, res) => {
    const owner = pilot(req), following = req.query.scope === 'following'
    if (following && !req.player) return fail(res,'Sign in to see your following feed.',401)
    const { offset } = search(req)
    const rows = feedReleases(db,owner,following,offset)
    const entries: SocialFeed = {
      originals: [], more: rows.length > PAGE_SIZE,
      releases: rows.slice(0,PAGE_SIZE).map(item => ({ ...item, reactions: reactions(item.remix.code,owner) })),
    }
    if (!offset) {
      const stats = originalStats.all(now()-7*86_400_000)
      const records = bests.all(Number(following),owner) as unknown as (Highlight & { game: GameId })[]
      for (const game of gameIds) {
        const highlight = records.find(r => r.game === game)
        if (following && !highlight) continue
        const stat = stats.find(s => s.game === game)
        entries.originals.push({
          game, plays: Number(stat?.plays ?? 0), active: Number(stat?.active ?? 0),
          highlight: highlight ?? null, reactions: reactions(game,owner),
        })
      }
    }
    res.json(entries)
  })

  // Original IDs and studio codes are disjoint. Never publish a link-only game's discussion.
  const published = db.prepare('SELECT game, title FROM remixes WHERE code = ? AND listed = 1')
  api.use('/games/:target', (req, res, next) => {
    const key = req.params.target
    const subject = isGame(key) ? { game: key, title: games[key].name } : VALID_CODE.test(key) && published.get(key)
    if (!subject) return fail(res,'Game not found or no longer public.',404)
    res.locals.subject = subject
    next()
  })
  api.post('/games/:target/like', (req, res) => {
    const { liked } = req.body ?? {}
    if (typeof liked !== 'boolean') return fail(res,'Choose like or unlike.')
    const key = req.params.target, owner = ensurePilot(req,res)
    if (liked) db.prepare('INSERT OR IGNORE INTO game_likes(target,pilot) VALUES (?,?)').run(key,owner)
    else db.prepare('DELETE FROM game_likes WHERE target = ? AND pilot = ?').run(key,owner)
    res.json(reactions(key,owner))
  })

  function thread(subject: Pick<CommentPage,'game'|'title'>, key: string, owner: string, before?: number): CommentPage {
    const rows = read(key,owner,PAGE_SIZE+1,before)
    return { ...subject, reactions: reactions(key,owner), items: rows.slice(0,PAGE_SIZE), more: rows.length > PAGE_SIZE }
  }
  api.get('/games/:target/comments', (req, res) => {
    const before = Number(req.query.before ?? Number.MAX_SAFE_INTEGER)
    if (!Number.isSafeInteger(before) || before < 1) return fail(res,'Invalid comment cursor.')
    res.json(thread(res.locals.subject,req.params.target,pilot(req),before))
  })
  const postLimit = rateLimit({
    windowMs: 60_000, limit: 12, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many comments. Try again in a minute.' },
  })
  api.post('/games/:target/comments', postLimit, (req, res) => {
    const name = req.player?.name ?? req.body?.name
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : ''
    if (!validName(name)) return fail(res,'Choose a player name in Profile.')
    if (!body || body.length > MAX_COMMENT || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(body)) {
      return fail(res,`Write a comment of 1-${MAX_COMMENT} characters.`)
    }
    const key = req.params.target, owner = ensurePilot(req,res)
    db.prepare('INSERT INTO game_comments(target,pilot,name,body,created) VALUES (?,?,?,?,?)')
      .run(key,owner,name.trim(),body,now())
    res.json(thread(res.locals.subject,key,owner))
  })
  api.post('/games/:target/comments/:id/delete', (req, res) => {
    const key = req.params.target, owner = pilot(req)
    const removed = db.prepare('DELETE FROM game_comments WHERE id = ? AND target = ? AND pilot = ?')
      .run(req.params.id,key,owner)
    if (!removed.changes) return fail(res,'Only the author can remove this comment.',403)
    res.json(thread(res.locals.subject,key,owner))
  })
}
