import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Router } from 'express'
import { VALID_CODE, validName, type Duel } from '../shared/api.ts'
import { isGame, type GameId } from '../shared/catalog.ts'
import { ensurePilot, fail, pilot, shareCode } from './requests.ts'

const DAY = 86_400_000
interface Match {
  code: string
  game: GameId
  seed: number
  expires: number
  host: string
  host_name: string
  guest: string | null
  guest_name: string
  first: number | null
  second: number | null
}

// Read scores straight from finished runs. An invite alone never reserves a seat.
const matches = `
  SELECT d.*, a.score AS first, b.score AS second FROM duels d
  LEFT JOIN runs a ON a.duel = d.code AND a.pilot = d.host AND a.finished IS NOT NULL
  LEFT JOIN runs b ON b.duel = d.code AND b.pilot = d.guest AND b.finished IS NOT NULL`

function publicMatch(m: Match, owner: string, time: number): Duel {
  const { code, game, expires, first, second } = m
  const winner = first === null || second === null ? null : first === second ? 'draw' : first > second ? 'host' : 'guest'
  return {
    code, game, expires,
    host: { name: m.host_name, me: m.host === owner, score: first },
    guest: m.guest ? { name: m.guest_name, me: m.guest === owner, score: second } : null,
    status: winner ? 'complete' : expires <= time ? 'expired' : m.guest ? 'playing' : 'open',
    winner,
  }
}

export function duels(api: Router, db: DatabaseSync, now: () => number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS duels (
      code TEXT PRIMARY KEY, game TEXT NOT NULL, seed INTEGER NOT NULL, expires INTEGER NOT NULL,
      host TEXT NOT NULL, host_name TEXT NOT NULL, guest TEXT, guest_name TEXT,
      parent TEXT UNIQUE REFERENCES duels(code)
    );
    CREATE INDEX IF NOT EXISTS hosted ON duels(host);
    CREATE INDEX IF NOT EXISTS joined ON duels(guest);
    CREATE UNIQUE INDEX IF NOT EXISTS duel_scores ON runs(duel, pilot)
      WHERE duel IS NOT NULL AND finished IS NOT NULL;
  `)
  const find = db.prepare(`${matches} WHERE d.code = ?`)
  const match = (code: string) => find.get(code) as unknown as Match | undefined

  api.get('/duels', (req, res) => {
    const owner = pilot(req)
    const list = db.prepare(`${matches} WHERE d.host = ? OR d.guest = ? ORDER BY d.rowid DESC LIMIT 20`)
      .all(owner, owner) as unknown as Match[]
    res.json(list.map(m => publicMatch(m, owner, now())))
  })
  api.get('/duels/:code', (req, res) => {
    const m = match(req.params.code)
    if (!m) return fail(res, 'Duel not found. Check the invite code.', 404)
    const duel=publicMatch(m,pilot(req),now())
    const active=db.prepare('SELECT player,score FROM live_scores WHERE code=? AND seen>?').all(m.code,now()-10000)
    for (const row of active) {
      const side=row.player===m.host?duel.host:row.player===m.guest?duel.guest:null
      if(side && side.score===null) side.live=Number(row.score)
    }
    if(duel.status==='complete') {
      const tracks=db.prepare('SELECT pilot,scores FROM runs JOIN score_tracks ON run=id WHERE duel=? AND finished IS NOT NULL').all(m.code)
      if(tracks.length===2) duel.tracks=tracks.map(t=>({host:t.pilot===m.host,scores:JSON.parse(String(t.scores))}))
    }
    res.json(duel)
  })
  api.post('/duels', (req, res) => {
    const { run, rematch, game } = req.body ?? {}
    const name = req.player?.name ?? req.body?.name
    const owner = ensurePilot(req, res)
    const code = shareCode(), expires = now()+DAY
    if (run !== undefined) {
      if (typeof run !== 'string' || rematch !== undefined) return fail(res, 'Choose a completed solo run.')
      const solo = db.prepare(`SELECT game, seed, name, duel FROM runs WHERE id = ? AND pilot = ?
        AND finished IS NOT NULL AND remix IS NULL AND cup IS NULL`).get(run, owner)
      if (!solo) return fail(res, 'Finish a verified solo run first.', 403)
      if (solo.duel) return res.json({ code: solo.duel })
      db.exec('BEGIN IMMEDIATE')
      try {
        db.prepare(`INSERT INTO duels(code, game, seed, expires, host, host_name) VALUES (?, ?, ?, ?, ?, ?)`)
          .run(code, solo.game, solo.seed, expires, owner, solo.name)
        db.prepare('UPDATE runs SET duel = ? WHERE id = ?').run(code, run)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    } else {
      if (!validName(name)) return fail(res, 'Enter a pilot name.')
      let opponent = null, opponentName = null, selected = game
      if (rematch !== undefined) {
        if (typeof rematch !== 'string') return fail(res, 'Invalid duel code.')
        const m = match(rematch)
        if (!m || (owner !== m.host && owner !== m.guest)) return fail(res, 'Only the two players can rematch.', 403)
        if (m.first === null || m.second === null) return fail(res, 'Finish both rounds before a rematch.', 409)
        const next = db.prepare('SELECT code FROM duels WHERE parent = ?').get(rematch)
        if (next) return res.json({ code: next.code })
        selected = m.game
        opponent = owner === m.host ? m.guest : m.host
        opponentName = owner === m.host ? m.guest_name : m.host_name
      }
      if (!isGame(selected)) return fail(res, 'Choose a game for the duel.')
      db.prepare(`INSERT INTO duels(code, game, seed, expires, host, host_name, guest, guest_name, parent)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(code, selected, randomBytes(4).readUInt32BE(), expires,
        owner, name.trim(), opponent, opponentName, rematch ?? null)
    }
    res.json({ code })
  })

  return function enter(code: unknown, game: GameId, owner: string, name: unknown) {
    if (typeof code !== 'string' || !VALID_CODE.test(code) || !validName(name)) return { error: 'Invalid duel or name.' }
    const m = match(code)
    if (!m || game !== m.game) return { error: 'Game does not match the invite.' }
    if (m.expires <= now()) return { error: 'This duel has expired.' }
    if (m.host !== owner && m.guest !== owner) {
      if (m.guest) return { error: 'Both seats are taken.' }
      db.prepare('UPDATE duels SET guest = ?, guest_name = ? WHERE code = ?').run(owner, name.trim(), code)
    } else if ((owner === m.host ? m.first : m.second) !== null) {
      return { error: 'Your score is already locked in.' }
    }
    return { seed: m.seed }
  }
}
