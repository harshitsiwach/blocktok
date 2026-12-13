import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Router } from 'express'
import { podium, type Cup, type Tournaments } from '../shared/api.ts'
import { gameIds, type GameId } from '../shared/catalog.ts'
import { TICKET_SCORE } from '../shared/tape.ts'
import { pilot } from './requests.ts'

const WEEK = 7 * 86_400_000
const MONDAY = Date.UTC(2025, 11, 22)
const weekIndex = (time: number) => Math.floor((time - MONDAY) / WEEK)
export const weekStart = (time: number) => MONDAY + weekIndex(time)*WEEK

// The live scoreboard and the prize draw must use exactly the same tie-breaks.
const standings = `
  WITH best AS (
    SELECT id, pilot, name, score, finished, rowid AS arrival,
      ROW_NUMBER() OVER (PARTITION BY pilot ORDER BY score DESC, finished, rowid) AS attempt
    FROM runs WHERE cup = ? AND finished IS NOT NULL
  ), ranked AS (
    SELECT *, ROW_NUMBER() OVER (ORDER BY score DESC, finished, arrival) AS place,
      COUNT(*) OVER () AS players
    FROM best WHERE attempt = 1
  )`

export function cups(api: Router, db: DatabaseSync, now: () => number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS cups (
      week INTEGER PRIMARY KEY, game TEXT NOT NULL, seed INTEGER NOT NULL, settled INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS cup_scores ON runs(cup, pilot, score DESC, finished) WHERE cup IS NOT NULL;
    CREATE TABLE IF NOT EXISTS cup_prizes (
      run TEXT PRIMARY KEY REFERENCES runs(id), week INTEGER NOT NULL REFERENCES cups(week),
      place INTEGER NOT NULL, units INTEGER NOT NULL, UNIQUE(week, place)
    );
  `)
  function current(time: number) {
    const week = weekStart(time)
    const index = weekIndex(time)
    const game = gameIds[(index % gameIds.length + gameIds.length) % gameIds.length]
    db.prepare('INSERT OR IGNORE INTO cups (week, game, seed) VALUES (?, ?, ?)').run(week, game, randomBytes(4).readUInt32BE())
    return db.prepare('SELECT week, game, seed FROM cups WHERE week = ?').get(week)!
  }

  function board(week: number, game: GameId, owner: string): Cup {
    const rows = db.prepare(`${standings}
      SELECT place, ranked.name, p.handle, score, pilot = ? AS me, ranked.players
      FROM ranked LEFT JOIN players p ON ranked.pilot = p.id
      WHERE place <= 10 OR pilot = ? ORDER BY place`).all(week, owner, owner)
    const entries = rows.map(r => ({
      name: String(r.name), handle: r.handle ? String(r.handle) : undefined, score: Number(r.score), me: !!r.me, place: Number(r.place),
    }))
    return {
      week, ends: week + WEEK, game, players: Number(rows[0]?.players ?? 0),
      leaders: entries.slice(0,10), mine: entries.find(r => r.me) ?? null,
    }
  }

  // Settle on demand, including weeks that ended while the server was stopped.
  api.use(['/cup','/rewards','/challenge'], (_req, _res, next) => {
    const closed = db.prepare('SELECT week FROM cups WHERE settled = 0 AND week < ?').all(weekStart(now()))
    for (const { week } of closed) {
      db.exec('BEGIN IMMEDIATE')
      try {
        const winners = db.prepare(`${standings} SELECT id, place FROM ranked WHERE place <= ? AND score >= ?`)
          .all(week, podium.length, TICKET_SCORE)
        for (const { id, place } of winners) {
          db.prepare('INSERT INTO cup_prizes(run, week, place, units) VALUES (?, ?, ?, ?)')
            .run(id, week, place, podium[Number(place)-1])
        }
        db.prepare('UPDATE cups SET settled = 1 WHERE week = ?').run(week)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
    next()
  })

  api.get('/cup', (req, res) => {
    const time = now(), owner = pilot(req)
    const active = current(time)
    const last = db.prepare('SELECT week, game FROM cups WHERE settled = 1 ORDER BY week DESC LIMIT 1').get()
    res.json({
      now: time,
      current: board(Number(active.week), active.game as GameId, owner),
      previous: last ? board(Number(last.week), last.game as GameId, owner) : null,
    } satisfies Tournaments)
  })

  return function cupSeed(week: unknown, game: GameId) {
    const active = current(now())
    if (active.week === week && active.game === game) return Number(active.seed)
  }
}
