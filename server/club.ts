import type { Router } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { weekStart } from './cups.ts'
import { fail, shareCode } from './requests.ts'
import { validName, VALID_CODE } from '../shared/api.ts'
import { atomic } from './db.ts'

export function club(api:Router,db:DatabaseSync,now:()=>number) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS clubs(code TEXT PRIMARY KEY,name TEXT);
    CREATE TABLE IF NOT EXISTS membership(player TEXT PRIMARY KEY,code TEXT REFERENCES clubs(code),joined INTEGER);
    CREATE INDEX IF NOT EXISTS club_members ON membership(code);
    CREATE TABLE IF NOT EXISTS cosmetics(player TEXT PRIMARY KEY,frame INTEGER DEFAULT 0,country TEXT DEFAULT '',banner TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS frames(player TEXT,frame INTEGER,PRIMARY KEY(player,frame));
    CREATE TABLE IF NOT EXISTS grants(player TEXT,reason TEXT,amount INTEGER,PRIMARY KEY(player,reason));
  `)
  const balance=(id:string)=>Number(db.prepare('SELECT coalesce(sum(amount),0) n FROM grants WHERE player=?').get(id)!.n)
  const own=db.prepare('SELECT frame FROM frames WHERE player=? AND frame=?')
  const member=db.prepare('SELECT c.code,c.name FROM membership m JOIN clubs c ON c.code=m.code WHERE m.player=?')
  const grant=db.prepare('INSERT OR IGNORE INTO grants VALUES(?,?,?)')
  const totals=`SELECT c.code,c.name,count(DISTINCT m.player) members,count(DISTINCT r.pilot) active,
    count(DISTINCT r.pilot||r.game) points FROM clubs c JOIN membership m ON m.code=c.code
    LEFT JOIN runs r ON r.pilot=m.player AND r.finished>=max(?,m.joined) AND r.score>0 AND r.remix IS NULL
    GROUP BY c.code`
  api.post('/club',(req,res)=>{
    if(!req.player) return fail(res,'Sign in to join a squad.',401)
    const id=req.player.id
    const {action,code,name,handle,frame,country,banner}=req.body??{}
    const today=new Date(now()).toISOString().slice(0,10)
    const month=today.slice(0,7)
    const start=Date.parse(month+'-01T00:00:00Z')
    const daily=Date.parse(today+'T00:00:00Z')
    const stats=db.prepare(`SELECT count(*) runs,count(*) FILTER(WHERE finished>=?) today FROM runs
      WHERE pilot=? AND finished>=? AND score>0 AND remix IS NULL`).get(daily,id,start)!
    const runs=Number(stats.runs)
    const problem=atomic(db,()=>{
      if(action==='create'||action==='join'){
        if(member.get(id)) return 'Leave your current squad first.'
        const key=action==='create'?shareCode():code
        if(action==='create'){
          if(!validName(name)) return 'Choose a squad name of 1–14 letters or numbers.'
          db.prepare('INSERT INTO clubs VALUES(?,?)').run(key,name.trim())
        } else if(typeof code!=='string'||!VALID_CODE.test(code)||!db.prepare('SELECT 1 FROM clubs WHERE code=?').get(code))
          return 'Check the squad invitation code.'
        if(Number(db.prepare('SELECT count(*) n FROM membership WHERE code=?').get(key)!.n)>=8) return 'Squad is full.'
        db.prepare('INSERT INTO membership VALUES(?,?,?)').run(id,key,now())
      } else if(action==='leave'){
        db.prepare('DELETE FROM membership WHERE player=?').run(id)
        db.prepare('DELETE FROM clubs WHERE NOT EXISTS (SELECT 1 FROM membership WHERE membership.code=clubs.code)').run()
      } else if(action==='claim'){
        if(stats.today) grant.run(id,today,10)
        for(const goal of [5,15,30,60]) if(runs>=goal) grant.run(id,month+' pass '+goal,goal*2)
      } else if(action==='frame'||action==='gift'){
        if(!Number.isInteger(frame)||frame<0||frame>3) return 'Unknown frame.'
        let recipient=id
        if(action==='gift'){
          const friend=typeof handle==='string' && db.prepare(`SELECT id FROM players p JOIN follows a ON a.creator=p.id
            JOIN follows b ON b.follower=p.id AND b.creator=a.follower WHERE a.follower=? AND handle=?`).get(id,handle)
          if(!friend||!frame) return 'Choose a friend and a frame.'
          recipient=String(friend.id)
        }
        if(frame && !own.get(recipient,frame)){
          const cost=frame*20
          if(balance(id)<cost) return 'Earn more stars to unlock this frame.'
          grant.run(id,'frame '+recipient+' '+frame,-cost)
          db.prepare('INSERT INTO frames VALUES(?,?)').run(recipient,frame)
          if(action==='gift') db.prepare("INSERT OR IGNORE INTO inbox(recipient,actor,event,target) VALUES(?,?,'sent you a profile frame','')").run(recipient,id)
        } else if(action==='gift') return 'Your friend already has this frame.'
        if(action==='frame') db.prepare('INSERT INTO cosmetics(player,frame) VALUES(?,?) ON CONFLICT(player) DO UPDATE SET frame=excluded.frame').run(id,frame)
      } else if(action==='customize'){
        if(typeof country!=='string'|| !/^(?:[A-Z]{2})?$/.test(country) || !['','nova','stack','beat','reef','hoops'].includes(banner)) return 'Check your profile options.'
        db.prepare(`INSERT INTO cosmetics(player,country,banner) VALUES(?,?,?) ON CONFLICT(player)
          DO UPDATE SET country=excluded.country,banner=excluded.banner`).run(id,country,banner)
      } else if(action!==undefined) return 'Unknown club action.'
    })
    if(problem) return fail(res,problem)
    const week=weekStart(now())
    const current=member.get(id)
    const members=current?db.prepare('SELECT p.handle FROM membership m JOIN players p ON p.id=m.player WHERE code=?').all(current.code):[]
    const board=db.prepare(totals+' ORDER BY points DESC,c.name LIMIT 10').all(week)
      .map(row=>({name:row.name,points:row.points,members:row.members,mine:row.code===current?.code}))
    const claimed=db.prepare('SELECT 1 FROM grants WHERE player=? AND reason=?')
    const available=(stats.today && !claimed.get(id,today)?10:0)+[5,15,30,60].reduce((n,g)=>
      n+(runs>=g&&!claimed.get(id,month+' pass '+g)?g*2:0),0)
    res.json({current,members,board,available,runs,stars:balance(id),
      owned:db.prepare('SELECT frame FROM frames WHERE player=?').all(id).map(r=>r.frame),
      ...db.prepare('SELECT frame,country,banner FROM cosmetics WHERE player=?').get(id)})
  })
}
