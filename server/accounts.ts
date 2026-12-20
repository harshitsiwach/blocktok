import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Request, Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { MAX_BIO, MIN_PASSWORD, pilotColors, VALID_HANDLE, validName, type PilotAccount, type Save } from '../shared/api.ts'
import type { Simulation } from '../shared/arcade.ts'
import { changeProgress, finishRun, guestProgress, refreshDaily, type Progress } from '../shared/progress.ts'
import { atomic } from './db.ts'
import { ensurePilot, fail, pilot } from './requests.ts'

const SESSION_MS = 30 * 86_400_000
const digest = (token: string) => createHash('sha256').update(token).digest('hex')
const sessionToken = (req: Request) => /(?:^|; *)orbital_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1]

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (err, key) => err ? reject(err) : resolve(key))
  })
}

export function accounts(api: Router, db: DatabaseSync, now: () => number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY, handle TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '', color INTEGER NOT NULL DEFAULT 0,
      salt TEXT NOT NULL, password_hash TEXT NOT NULL, progress TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 0, joined INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, player TEXT NOT NULL REFERENCES players(id), expires INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
  `)
  const identify = db.prepare(`SELECT id, handle, name, bio, color FROM sessions JOIN players ON player = id
    WHERE digest = ? AND expires > ?`)
  api.use((req, _res, next) => {
    const token = sessionToken(req)
    if (token) req.player = identify.get(digest(token), now()) as unknown as Request['player']
    next()
  })

  function read(id: string): PilotAccount {
    const row = db.prepare('SELECT handle, name, bio, color, progress, revision FROM players WHERE id = ?').get(id)!
    return {
      handle: String(row.handle), name: String(row.name), bio: String(row.bio), color: Number(row.color),
      progress: refreshDaily(JSON.parse(String(row.progress)), now()), revision: Number(row.revision),
    }
  }
  function store(id: string, progress: Progress): Save {
    const updated = db.prepare('UPDATE players SET progress = ?, revision = revision+1 WHERE id = ? RETURNING revision')
      .get(JSON.stringify(progress),id)!
    return { progress, revision: Number(updated.revision) }
  }

  api.get('/account', (req, res) => {
    // Establish one guest before the first like, comment and launch can run in parallel.
    if (!req.player) ensurePilot(req,res)
    res.json(req.player ? read(req.player.id) : null)
  })
  const signInLimit = rateLimit({
    windowMs: 10 * 60_000, limit: 12, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Try again in ten minutes.' },
  })
  api.post(['/account/register', '/account/login'], signInLimit, async (req, res) => {
    if (req.player) return fail(res, 'Sign out before switching accounts.', 409)
    const handle = typeof req.body?.handle === 'string' ? req.body.handle.trim().toLowerCase() : ''
    const { password, name, progress } = req.body ?? {}
    if (!VALID_HANDLE.test(handle)) return fail(res, 'Use 3-16 letters, digits or underscores, starting with a letter.')
    if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 128) {
      return fail(res, `Use a password with ${MIN_PASSWORD}-128 characters.`)
    }
    const create = req.path.endsWith('/register')
    const record = db.prepare('SELECT id, salt, password_hash FROM players WHERE handle = ?').get(handle)
    const salt = !create && record ? String(record.salt) : randomBytes(16).toString('hex')
    const key = await derive(password,salt)
    const id = create ? randomUUID() : String(record?.id)
    if (create) {
      if (!validName(name)) return fail(res, 'Choose a display name.')
      // Move ownership, not the guest cookie. Only a new account can adopt this guest.
      const guest = pilot(req)
      const created = atomic(db, () => {
        const saved = guestProgress(progress, now())
        const insert = db.prepare(`INSERT OR IGNORE INTO players(id,handle,name,salt,password_hash,progress,joined)
          VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, handle, name.trim(), salt, key.toString('hex'), JSON.stringify(saved), now())
        if (!insert.changes) return false
        if (guest) {
          db.prepare('UPDATE runs SET pilot = ? WHERE pilot = ?').run(id, guest)
          db.prepare('UPDATE claims SET pilot = ? WHERE pilot = ?').run(id, guest)
          db.prepare('UPDATE remixes SET owner = ? WHERE owner = ?').run(id, guest)
          db.prepare('UPDATE game_likes SET pilot = ? WHERE pilot = ?').run(id, guest)
          db.prepare('UPDATE game_comments SET pilot = ? WHERE pilot = ?').run(id, guest)
          db.prepare('UPDATE duels SET host = ? WHERE host = ?').run(id, guest)
          db.prepare('UPDATE duels SET guest = ? WHERE guest = ?').run(id, guest)
        }
        return true
      })
      if (!created) return fail(res, 'That handle is taken. Choose another.', 409)
      res.clearCookie('nova_pilot', { path: '/api' })
    } else if (!record || !timingSafeEqual(key, Buffer.from(String(record.password_hash), 'hex'))) {
      return fail(res, 'Handle or password did not match.', 401)
    }
    const token = randomBytes(32).toString('hex')
    db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now())
    db.prepare('INSERT INTO sessions(digest, player, expires) VALUES (?, ?, ?)').run(digest(token), id, now()+SESSION_MS)
    res.cookie('orbital_session',token,{ path: '/api', httpOnly: true, secure: req.secure, sameSite: 'lax', maxAge: SESSION_MS })
    res.json(read(id))
  })
  api.post('/account/logout', (req, res) => {
    const token = sessionToken(req)
    if (token) db.prepare('DELETE FROM sessions WHERE digest = ?').run(digest(token))
    res.clearCookie('orbital_session', { path: '/api' })
    res.json(null)
  })
  api.post('/account/profile', (req, res) => {
    if (!req.player) return fail(res, 'Sign in to edit your profile.',401)
    const { name, bio, color } = req.body ?? {}
    if (!validName(name) || typeof bio !== 'string' || bio.length > MAX_BIO ||
        !Number.isInteger(color) || !pilotColors[color]) return fail(res, 'Check your profile details.')
    db.prepare('UPDATE players SET name = ?, bio = ?, color = ? WHERE id = ?')
      .run(name.trim(), bio.trim(), color, req.player.id)
    res.json(read(req.player.id))
  })
  api.post('/account/progress', (req, res) => {
    if (!req.player) return fail(res, 'Sign in to save progress.',401)
    const progress = changeProgress(read(req.player.id).progress,req.body,now())
    if (!progress) return fail(res, 'This change is not available. Refresh your progress.',409)
    res.json(store(req.player.id, progress))
  })

  return (id: string, sim: Simulation, finished: number) => store(id,finishRun(read(id).progress,sim,finished))
}
