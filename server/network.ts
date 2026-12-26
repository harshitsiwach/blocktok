import type { Router } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { fail } from './requests.ts'
import { atomic } from './db.ts'
import { isGame } from '../shared/catalog.ts'

const mutual = `SELECT a.creator FROM follows a JOIN follows b ON b.creator=a.follower
  AND b.follower=a.creator WHERE a.follower=?`

export function network(api: Router, db: DatabaseSync, now: () => number) {
  db.exec(`
    CREATE INDEX IF NOT EXISTS player_recency ON runs(pilot,started DESC);
    CREATE TABLE IF NOT EXISTS presence(player TEXT PRIMARY KEY, seen INTEGER, game TEXT);
    CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY AUTOINCREMENT, recipient TEXT, actor TEXT,
      event TEXT, target TEXT, seen INTEGER DEFAULT 0, UNIQUE(recipient,actor,event,target));
    CREATE INDEX IF NOT EXISTS notices ON inbox(recipient,id DESC);
    CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT, recipient TEXT,
      body TEXT, created INTEGER, seen INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS conversations ON messages(recipient,sender,id);
    CREATE TABLE IF NOT EXISTS flags(comment INTEGER REFERENCES game_comments(id) ON DELETE CASCADE,
      reporter TEXT, PRIMARY KEY(comment,reporter));
    CREATE TRIGGER IF NOT EXISTS new_follow AFTER INSERT ON follows BEGIN
      INSERT OR IGNORE INTO inbox(recipient,actor,event,target) VALUES(new.creator,new.follower,'followed you','');
    END;
    CREATE TRIGGER IF NOT EXISTS new_heart AFTER INSERT ON game_likes BEGIN
      INSERT OR IGNORE INTO inbox(recipient,actor,event,target)
        SELECT owner,new.pilot,'liked your game',code FROM remixes WHERE code=new.target AND listed=1 AND owner<>new.pilot;
    END;
    CREATE TRIGGER IF NOT EXISTS new_comment AFTER INSERT ON game_comments BEGIN
      INSERT OR IGNORE INTO inbox(recipient,actor,event,target)
        SELECT owner,new.pilot,'commented on your game',code FROM remixes WHERE code=new.target AND listed=1 AND owner<>new.pilot;
      UPDATE inbox SET seen=0 WHERE actor=new.pilot AND event='commented on your game' AND target=new.target;
    END;
    CREATE TRIGGER IF NOT EXISTS duel_finish AFTER UPDATE OF finished ON runs WHEN new.duel IS NOT NULL BEGIN
      INSERT OR IGNORE INTO inbox(recipient,actor,event,target)
        SELECT CASE WHEN host=new.pilot THEN guest ELSE host END,new.pilot,'posted a duel score',code
        FROM duels WHERE code=new.duel AND guest IS NOT NULL;
    END;
  `)
  const admin = (id: string) => !!process.env.BLOCKTOK_ADMIN_ID && process.env.BLOCKTOK_ADMIN_ID === id
  api.use('/network', (req,res,next) => {
    if (!req.player) return fail(res,'Sign in to use your inbox.',401)
    next()
  })
  api.post('/network', (req,res) => {
    const id = req.player!.id
    const { game, read, hidden } = req.body ?? {}
    if (hidden === true) db.prepare('DELETE FROM presence WHERE player=?').run(id)
    else db.prepare('INSERT OR REPLACE INTO presence VALUES(?,?,?)').run(id,now(),isGame(game) ? game : null)
    if (Number.isSafeInteger(read)) db.prepare('UPDATE inbox SET seen=1 WHERE recipient=? AND id<=?').run(id,read)
    const friends = db.prepare(`SELECT p.handle,p.name,s.seen IS NOT NULL AS online,s.game,
      (SELECT count(*) FROM messages WHERE sender=p.id AND recipient=? AND seen=0) AS unread
      FROM players p LEFT JOIN presence s ON s.player=p.id AND s.seen>?
      WHERE p.id IN (${mutual}) ORDER BY unread DESC,online DESC,p.handle`).all(id,now()-75000,id)
    const events = db.prepare(`SELECT i.id,p.handle,event,target,seen FROM inbox i LEFT JOIN players p ON p.id=i.actor
      WHERE recipient=? ORDER BY i.id DESC LIMIT 40`).all(id)
    const reports = admin(id) ? db.prepare(`SELECT c.id,c.body,c.target,count(*) AS total FROM flags f
      JOIN game_comments c ON c.id=f.comment GROUP BY c.id ORDER BY total DESC LIMIT 50`).all() : undefined
    const stats = db.prepare(`SELECT m.code,m.title,count(r.id) AS plays,count(DISTINCT r.pilot) AS players
      FROM remixes m LEFT JOIN runs r ON r.remix=m.code AND r.finished IS NOT NULL
      WHERE m.owner=? GROUP BY m.code ORDER BY plays DESC LIMIT 20`).all(id)
    res.json({ friends, events, reports, stats })
  })
  api.post('/network/chat', (req,res) => {
    const { handle, body } = req.body ?? {}
    const id = req.player!.id
    const friend = typeof handle === 'string' && db.prepare(`SELECT id FROM players WHERE handle=? AND id IN (${mutual})`).get(handle,id)
    if (!friend) return fail(res,'Only mutual followers can chat.',403)
    if (body !== undefined) {
      if (typeof body !== 'string' || !body.trim() || body.length>500) return fail(res,'Write 1–500 characters.')
      if (Number(db.prepare('SELECT count(*) AS n FROM messages WHERE sender=? AND created>?').get(id,now()-60000)?.n)>=20)
        return fail(res,'Wait a minute before sending more.',429)
      db.prepare('INSERT INTO messages(sender,recipient,body,created) VALUES(?,?,?,?)').run(id,friend.id,body.trim(),now())
    }
    db.prepare('UPDATE messages SET seen=1 WHERE sender=? AND recipient=? AND seen=0').run(friend.id,id)
    res.json(db.prepare(`SELECT id,sender=? AS mine,body,created FROM messages
      WHERE (sender=? AND recipient=?) OR (sender=? AND recipient=?) ORDER BY id DESC LIMIT 50`).all(id,id,friend.id,friend.id,id).reverse())
  })
  api.post('/network/report', (req,res) => {
    const comment = req.body?.comment
    if (!Number.isSafeInteger(comment) || !db.prepare(`SELECT 1 FROM game_comments WHERE id=? AND pilot<>?
      AND (length(target)<10 OR target IN (SELECT code FROM remixes WHERE listed=1))`).get(comment,req.player!.id))
      return fail(res,'Comment unavailable.',404)
    db.prepare('INSERT OR IGNORE INTO flags VALUES(?,?)').run(comment,req.player!.id)
    res.json(null)
  })
  api.post('/network/moderate', (req,res) => {
    if (!admin(req.player!.id)) return fail(res,'Moderator access required.',403)
    const { comment, action } = req.body ?? {}
    if (!Number.isSafeInteger(comment) || !['remove','dismiss'].includes(action)) return fail(res,'Invalid action.')
    atomic(db,()=>{
      const result = db.prepare('DELETE FROM flags WHERE comment=?').run(comment)
      if (result.changes && action==='remove') db.prepare('DELETE FROM game_comments WHERE id=?').run(comment)
    })
    res.json(null)
  })
}
