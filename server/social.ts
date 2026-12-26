import type { DatabaseSync } from 'node:sqlite'
import type { Router } from 'express'
import type { Creator } from '../shared/api.ts'
import { fail, PAGE_SIZE, pilot, search } from './requests.ts'

export function social(api: Router, db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS follows (
      follower TEXT NOT NULL REFERENCES players(id), creator TEXT NOT NULL REFERENCES players(id),
      PRIMARY KEY (follower, creator), CHECK(follower <> creator)
    );
    CREATE INDEX IF NOT EXISTS creator_followers ON follows(creator);
  `)
  const selection = `SELECT p.handle, p.name, p.bio, p.color, p.id = ? AS me,
    EXISTS (SELECT 1 FROM follows WHERE follower = ? AND creator = p.id) AS followed,
    (SELECT COUNT(*) FROM follows WHERE creator = p.id) AS followers,
    (SELECT COUNT(*) FROM follows WHERE follower = p.id) AS following,
    (SELECT COUNT(*) FROM remixes WHERE owner = p.id AND listed = 1) AS published`

  function card(row: Record<string, unknown>): Creator {
    return {
      handle: String(row.handle), name: String(row.name), bio: String(row.bio), color: Number(row.color),
      me: !!row.me, followed: !!row.followed, followers: Number(row.followers),
      following: Number(row.following), published: Number(row.published),
    }
  }

  api.get('/players', (req, res) => {
    const owner = pilot(req)
    const { text, offset } = search(req)
    const followed = req.query.scope === 'following'
    if (followed && !req.player) return fail(res, 'Sign in to see who you follow.',401)
    const rows = db.prepare(`${selection} FROM players p
      WHERE instr(lower(p.name || ' @' || p.handle), ?) > 0
      ${followed ? 'AND followed = 1' : ''}
      ORDER BY followers DESC, published DESC, p.handle LIMIT ? OFFSET ?`)
      .all(owner,owner,text,PAGE_SIZE+1,offset)
    res.json({ players: rows.slice(0,PAGE_SIZE).map(card), more: rows.length > PAGE_SIZE })
  })

  api.get('/players/:handle', (req, res) => {
    const owner = pilot(req)
    const row = db.prepare(`${selection}, p.id, p.joined FROM players p WHERE handle = ?`)
      .get(owner,owner,req.params.handle.toLowerCase())
    if (!row) return fail(res, 'Pilot not found. Check the handle.',404)
    const records = db.prepare(`SELECT game, MAX(score) AS best, COUNT(*) AS runs FROM runs
      WHERE pilot = ? AND finished IS NOT NULL AND remix IS NULL GROUP BY game ORDER BY runs DESC, game`).all(row.id)
    const style=db.prepare('SELECT frame,country,banner FROM cosmetics WHERE player=?').get(row.id)
    res.json({ ...card(row), ...style, joined: row.joined, records })
  })

  api.post('/players/:handle/follow', (req, res) => {
    if (!req.player) return fail(res, 'Sign in to follow a creator.',401)
    const { following } = req.body ?? {}
    if (typeof following !== 'boolean') return fail(res, 'Select follow or unfollow.')
    const target = db.prepare('SELECT id FROM players WHERE handle = ?').get(req.params.handle.toLowerCase())
    if (!target) return fail(res, 'Pilot not found.',404)
    if (target.id === req.player.id) return fail(res, 'You cannot follow your own profile.')
    if (following) db.prepare('INSERT OR IGNORE INTO follows(follower,creator) VALUES (?,?)').run(req.player.id,target.id)
    else db.prepare('DELETE FROM follows WHERE follower = ? AND creator = ?').run(req.player.id,target.id)
    res.json({ followed: following })
  })
}
