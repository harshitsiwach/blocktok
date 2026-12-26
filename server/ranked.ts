import { randomBytes } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Router } from 'express'
import { isGame } from '../shared/catalog.ts'
import { atomic } from './db.ts'
import { fail, pilot, shareCode } from './requests.ts'

export function ranked(api:Router,db:DatabaseSync,now:()=>number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS waiting(player TEXT PRIMARY KEY, game TEXT, rating INTEGER, seen INTEGER);
    CREATE TABLE IF NOT EXISTS ladder(code TEXT PRIMARY KEY REFERENCES duels(code), season TEXT);
    CREATE TABLE IF NOT EXISTS live_scores(code TEXT,player TEXT,score INTEGER,seen INTEGER,PRIMARY KEY(code,player));
  `)
  const points=db.prepare(`SELECT coalesce(sum(CASE WHEN a.score>b.score THEN 3 WHEN a.score=b.score THEN 1 ELSE -1 END),0) AS n
    FROM ladder l JOIN runs a ON a.duel=l.code AND a.pilot=? JOIN runs b ON b.duel=l.code AND b.pilot<>a.pilot
    WHERE l.season=? AND a.finished IS NOT NULL AND b.finished IS NOT NULL`)
  api.get('/ghost/:game',(req,res)=>{
    if(!req.player || !isGame(req.params.game)) return res.json(null)
    const best=db.prepare(`SELECT p.handle,t.scores FROM runs r JOIN score_tracks t ON t.run=r.id
      JOIN players p ON p.id=r.pilot JOIN follows a ON a.creator=r.pilot
      JOIN follows b ON b.follower=a.creator AND b.creator=a.follower
      WHERE a.follower=? AND r.game=? AND r.duel IS NULL AND r.remix IS NULL AND r.cup IS NULL
      ORDER BY r.score DESC,r.finished LIMIT 1`).get(req.player.id,req.params.game)
    res.json(best?{handle:best.handle,scores:JSON.parse(String(best.scores))}:null)
  })
  api.post('/ranked',(req,res)=>{
    if(!req.player) return fail(res,'Sign in to compete in ranked duels.',401)
    const {game,cancel}=req.body??{}
    const {id,name}=req.player
    if(cancel===true) {
      db.prepare('DELETE FROM waiting WHERE player=?').run(id)
      return res.json(null)
    }
    if(!isGame(game)) return fail(res,'Choose a game.')
    const season=new Date(now()).toISOString().slice(0,7)
    const rating=Math.max(0,Number(points.get(id,season)!.n))
    const tier=['Bronze','Silver','Gold','Platinum','Diamond','Grandmaster'][Math.min(5,Math.floor(rating/10))]
    const code=atomic(db,()=>{
      const current=db.prepare(`SELECT d.code FROM duels d JOIN ladder l ON d.code=l.code
        WHERE d.game=? AND d.expires>? AND (host=? OR guest=?)
        AND NOT EXISTS (SELECT 1 FROM runs WHERE duel=d.code AND pilot=? AND finished IS NOT NULL)
        ORDER BY d.rowid DESC LIMIT 1`).get(game,now(),id,id,id)
      if(current) return String(current.code)
      db.prepare('DELETE FROM waiting WHERE seen<? OR player=?').run(now()-10000,id)
      const opponent=db.prepare(`SELECT w.player,p.name FROM waiting w JOIN players p ON w.player=p.id
        WHERE game=? ORDER BY abs(rating-?),seen LIMIT 1`).get(game,rating)
      if(!opponent) {
        db.prepare('INSERT INTO waiting VALUES(?,?,?,?)').run(id,game,rating,now())
        return null
      }
      db.prepare('DELETE FROM waiting WHERE player=?').run(opponent.player)
      const code=shareCode()
      db.prepare('INSERT INTO duels(code,game,seed,expires,host,host_name,guest,guest_name) VALUES(?,?,?,?,?,?,?,?)')
        .run(code,game,randomBytes(4).readUInt32BE(),now()+300000,opponent.player,opponent.name,id,name)
      db.prepare('INSERT INTO ladder VALUES(?,?)').run(code,season)
      return code
    })
    res.json({rating,tier,code})
  })
  // Live numbers are provisional. Only /finish can write a verified score.
  api.post('/live',(req,res)=>{
    const {id,score}=req.body??{}
    if(typeof id!=='string'||!Number.isSafeInteger(score)||score<0||score>10000000) return fail(res,'Invalid score.')
    const owner=pilot(req)
    const run=db.prepare(`SELECT d.code,CASE WHEN host=? THEN guest ELSE host END AS rival
      FROM runs r JOIN duels d ON r.duel=d.code WHERE r.id=? AND r.pilot=? AND r.finished IS NULL AND d.expires>?`)
      .get(owner,id,owner,now())
    if(!run) return fail(res,'Duel ended.',409)
    db.prepare('DELETE FROM live_scores WHERE seen<?').run(now()-10000)
    db.prepare('INSERT OR REPLACE INTO live_scores VALUES(?,?,?,?)').run(run.code,owner,score,now())
    const final=db.prepare('SELECT score FROM runs WHERE duel=? AND pilot=? AND finished IS NOT NULL').get(run.code,run.rival)
    const live=db.prepare('SELECT score FROM live_scores WHERE code=? AND player=?').get(run.code,run.rival)
    res.json({score:final?.score??live?.score??null,verified:!!final})
  })
}
