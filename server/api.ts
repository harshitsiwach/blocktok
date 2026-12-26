import { randomBytes, randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import express, { type ErrorRequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'
import { VALID_CODE, validName, type RunResult } from '../shared/api.ts'
import { newGame } from '../shared/arcade.ts'
import { isGame } from '../shared/catalog.ts'
import { HZ, replayTape } from '../shared/tape.ts'
import { club } from './club.ts'
import { ranked } from './ranked.ts'
import { network } from './network.ts'
import { accounts } from './accounts.ts'
import { community } from './community.ts'
import { cups, weekStart } from './cups.ts'
import { atomic } from './db.ts'
import { designer } from './designer.ts'
import { duels } from './duels.ts'
import { ensurePilot, fail, pilot } from './requests.ts'
import { rewards } from './rewards.ts'
import { social } from './social.ts'
import { studio } from './studio.ts'
import type { Treasuries } from './treasury.ts'

const MAX_RUN_AGE = 30 * 60 * 1000

export function createApi(db: DatabaseSync, treasuries: Treasuries, now = Date.now) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY, pilot TEXT NOT NULL, seed INTEGER NOT NULL, started INTEGER NOT NULL,
      finished INTEGER, score INTEGER, name TEXT, game TEXT NOT NULL DEFAULT 'nova', remix TEXT, duel TEXT, cup INTEGER
    );
    CREATE TABLE IF NOT EXISTS score_tracks(run TEXT PRIMARY KEY REFERENCES runs(id) ON DELETE CASCADE, scores TEXT);
    CREATE INDEX IF NOT EXISTS pilot_scores ON runs(pilot, score DESC);
    CREATE INDEX IF NOT EXISTS open_runs ON runs(started) WHERE finished IS NULL;
  `)
  // Existing Nova Rush runs and any claims referring to them keep their IDs.
  const columns = db.prepare("PRAGMA table_info('runs')").all().map(c => c.name)
  if (!columns.includes('game')) db.exec("ALTER TABLE runs ADD COLUMN game TEXT NOT NULL DEFAULT 'nova'")
  if (!columns.includes('remix')) db.exec('ALTER TABLE runs ADD COLUMN remix TEXT')
  if (!columns.includes('duel')) db.exec('ALTER TABLE runs ADD COLUMN duel TEXT')
  if (!columns.includes('cup')) db.exec('ALTER TABLE runs ADD COLUMN cup INTEGER')
  db.exec('CREATE INDEX IF NOT EXISTS game_scores ON runs(game, pilot, score DESC, finished) WHERE finished IS NOT NULL')
  const api = express.Router()
  // Keep short polling for presence and live matches from consuming the gameplay budget.
  const interactive = rateLimit({
    windowMs:60_000,limit:90,standardHeaders:true,legacyHeaders:false,
    message:{error:'Too many updates. Try again in a minute.'},
  })
  const regular = rateLimit({
    windowMs: 60_000, limit: 90, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many requests. Try again in a minute.' },
  })
  api.use((req,res,next)=> {
    const updates = ['/network','/network/chat','/ranked','/live','/club'].includes(req.path)
    return (updates?interactive:regular)(req,res,next)
  })
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'POST' && (!req.is('application/json') || req.get('Sec-Fetch-Site') === 'cross-site')) {
      return fail(res, 'Game requests must come from this site.', 403)
    }
    next()
  })
  api.use(express.json({ limit: '64kb' }))
  const recordProgress = accounts(api, db, now)
  studio(api, db, now)
  designer(api)
  social(api, db)
  community(api, db, now)
  const enterDuel = duels(api, db, now)
  const cupSeed = cups(api, db, now)

  network(api, db, now)
  ranked(api,db,now)
  club(api,db,now)
  api.post('/start', (req, res) => {
    const { game = 'nova', remix = null, duel = null, cup = null, name } = req.body ?? {}
    if (!isGame(game)) return fail(res, 'Choose a game from the arcade.')
    if ([duel, remix, cup].filter(id => id !== null).length > 1) return fail(res, 'Choose one game mode.')
    const owner = ensurePilot(req, res)
    let seed = randomBytes(4).readUInt32BE()
    if (remix !== null) {
      if (typeof remix !== 'string' || !VALID_CODE.test(remix)) return fail(res, 'Invalid studio code.')
      const row = db.prepare('SELECT seed FROM remixes WHERE code = ? AND game = ?').get(remix, game)
      if (!row) return fail(res, 'Game not found.', 404)
      seed = Number(row.seed)
    } else if (duel !== null) {
      const match = enterDuel(duel, game, owner, req.player?.name ?? name)
      if (match.seed === undefined) return fail(res, match.error, 409)
      seed = match.seed
    } else if (cup !== null) {
      const layout = cupSeed(cup, game)
      if (layout === undefined) return fail(res, 'The cup has changed. Check the new event.', 409)
      seed = layout
    }
    const id = randomUUID()
    db.prepare('DELETE FROM runs WHERE finished IS NULL AND started < ?').run(now() - MAX_RUN_AGE)
    db.prepare('INSERT INTO runs (id, pilot, seed, started, game, remix, duel, cup) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, owner, seed, now(), game, remix, duel, cup)
    res.json({ id, seed })
  })

  api.post('/finish', (req, res) => {
    const { id, name, tape } = req.body ?? {}
    if (typeof id !== 'string' || !validName(name)) {
      return fail(res, 'Invalid pilot or run.')
    }
    const finished = now()
    const run = db.prepare(`SELECT runs.game, runs.seed, started, remixes.layout, duel, duels.expires, cup
      FROM runs LEFT JOIN remixes ON remix = remixes.code LEFT JOIN duels ON duel = duels.code
      WHERE id = ? AND pilot = ? AND finished IS NULL`)
      .get(id, pilot(req))
    if (!run || !isGame(run.game) || finished - Number(run.started) > MAX_RUN_AGE) {
      return fail(res, 'Run expired or already recorded.', 409)
    }
    if (run.cup !== null && run.cup !== weekStart(finished)) return fail(res, 'The weekly cup has ended.', 409)
    if (run.duel && (Number(run.expires) <= finished ||
      db.prepare('SELECT 1 FROM runs WHERE duel = ? AND pilot = ? AND finished IS NOT NULL').get(run.duel, pilot(req)))) {
      return fail(res, 'Duel expired or score already locked in.', 409)
    }
    let result
    const track=[0]
    try {
      const layout = run.layout ? JSON.parse(String(run.layout)) : undefined
      result = replayTape(newGame(run.game, Number(run.seed), undefined, layout), tape, state=>track.push(state.score))
    } catch {
      return fail(res, 'Invalid game recording.')
    }
    if (finished - Number(run.started) < result.tick * 1000 / HZ) {
      return fail(res, 'Run has not had time to finish.')
    }
    const info: RunResult = { score: result.score }
    atomic(db, () => {
      db.prepare('UPDATE runs SET finished = ?, score = ?, name = ? WHERE id = ?')
        .run(finished, result.score, req.player?.name ?? name.trim(), id)
      if (!run.layout && run.cup===null) db.prepare('INSERT INTO score_tracks VALUES(?,?)').run(id,JSON.stringify(track))
      if (req.player && !run.layout) info.save = recordProgress(req.player.id, result, finished)
    })
    res.json(info)
  })

  api.get('/leaderboard', (req, res) => {
    const { game = 'nova' } = req.query
    if (!isGame(game)) return fail(res, 'Unknown leaderboard.')
    const regional=req.query.scope==='country'
    const country=regional?db.prepare('SELECT country FROM cosmetics WHERE player=?').get(pilot(req))?.country:null
    if(regional && !country) return fail(res,'Set your country in Club first.')
    const friends = req.query.scope === 'friends'
    const owner=pilot(req)
    if (friends && !req.player) return fail(res,'Sign in for friend rankings.',401)
    const top = db.prepare(`
      SELECT COALESCE(p.name, best.name) AS name, p.handle, score, pilot = ? AS me FROM (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY pilot ORDER BY score DESC, finished) AS place
        FROM runs WHERE game = ? AND remix IS NULL AND finished IS NOT NULL
        ${regional?'AND pilot IN (SELECT player FROM cosmetics WHERE country=?)':''}
        ${friends ? `AND (pilot=? OR pilot IN (
          SELECT a.creator FROM follows a JOIN follows b ON b.follower=a.creator
          AND b.creator=a.follower WHERE a.follower=?))` : ''}
      ) best LEFT JOIN players p ON p.id = best.pilot WHERE place = 1 ORDER BY score DESC, finished LIMIT 10
    `).all(owner,game,...(friends?[owner,owner]:country?[country]:[]))
    res.json(top.map(row => ({ ...row, handle: row.handle ?? undefined, me: Boolean(row.me) })))
  })

  rewards(api, db, now, treasuries)
  api.use((_req, res) => fail(res, 'Unknown game request.', 404))
  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error.status === 400 || error.status === 413) return fail(res, 'Invalid request.', error.status)
    fail(res, 'Game server error. Please try again.', 500)
  }
  api.use(errorHandler)
  return api
}
