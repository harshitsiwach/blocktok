import { randomBytes, randomUUID, createHash } from 'node:crypto'
import type { Router, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { newProgress } from '../shared/progress.ts'
import { atomic } from './db.ts'
import { fail } from './requests.ts'

export function google(api: Router, db: DatabaseSync, now: () => number, login: (res: Response,id: string,secure: boolean)=>void) {
  const { GOOGLE_CLIENT_ID: client_id, GOOGLE_CLIENT_SECRET: client_secret, PUBLIC_ORIGIN: origin } = process.env
  const enabled = !!(client_id && client_secret && origin && /^(https:\/\/[^/]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)$/.test(origin))
  api.get('/account/providers', (_req,res)=>res.json({google:enabled}))
  if (!enabled || !client_id || !client_secret) return
  const redirect_uri = origin+'/api/account/google/callback'
  db.exec(`CREATE TABLE IF NOT EXISTS google_users(subject TEXT PRIMARY KEY, player TEXT UNIQUE REFERENCES players(id));
    CREATE TABLE IF NOT EXISTS google_requests(state TEXT PRIMARY KEY, verifier TEXT, expires INTEGER);`)
  api.post('/account/google', (req,res)=>{
    if (req.player || req.get('origin')!==origin) return fail(res,'Check sign-in origin.',403)
    const state = randomBytes(32).toString('hex')
    const verifier = randomBytes(48).toString('base64url')
    db.prepare('DELETE FROM google_requests WHERE expires<=?').run(now())
    db.prepare('INSERT INTO google_requests VALUES(?,?,?)').run(state,verifier,now()+300000)
    res.cookie('google_state',state,{path:'/api/account/google',httpOnly:true,secure:req.secure,sameSite:'lax',maxAge:300000})
    const params = new URLSearchParams({client_id,redirect_uri,response_type:'code',scope:'openid',state,
      code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
    res.json('https://accounts.google.com/o/oauth2/v2/auth?'+params)
  })
  api.get('/account/google/callback', async(req,res)=>{
    const {state,code} = req.query
    const cookie = /(?:^|; *)google_state=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1]
    const reject = ()=>res.redirect('/?signin=failed#profile')
    if (req.player || !cookie || cookie!==state || typeof code!=='string') return reject()
    const request = db.prepare('DELETE FROM google_requests WHERE state=? AND expires>? RETURNING verifier').get(cookie,now())
    res.clearCookie('google_state',{path:'/api/account/google'})
    if (!request) return reject()
    try {
      const token = await fetch('https://oauth2.googleapis.com/token',{method:'POST',signal:AbortSignal.timeout(8000),
        body:new URLSearchParams({code,client_id,client_secret,redirect_uri,grant_type:'authorization_code',code_verifier:String(request.verifier)})})
      if (!token.ok) return reject()
      const {access_token} = await token.json() as {access_token:string}
      const profile = await fetch('https://openidconnect.googleapis.com/v1/userinfo',{
        headers:{Authorization:'Bearer '+access_token},signal:AbortSignal.timeout(8000)})
      if (!profile.ok) return reject()
      const {sub} = await profile.json() as {sub:string}
      if (typeof sub!=='string' || !sub) return reject()
      const id = atomic(db,()=>{
        const found = db.prepare('SELECT player FROM google_users WHERE subject=?').get(sub)
        if (found) return String(found.player)
        const id = randomUUID()
        const handle = 'pilot_'+randomBytes(5).toString('hex')
        db.prepare('INSERT INTO players(id,handle,name,salt,password_hash,progress,joined) VALUES(?,?,?,?,?,?,?)')
          .run(id,handle,'New Pilot',randomBytes(16).toString('hex'),randomBytes(64).toString('hex'),JSON.stringify(newProgress(now())),now())
        db.prepare('INSERT INTO google_users VALUES(?,?)').run(sub,id)
        return id
      })
      login(res,id,req.secure)
      res.redirect('/#profile')
    } catch { reject() }
  })
}
