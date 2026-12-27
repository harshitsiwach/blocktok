import express from 'express'
import {rateLimit} from 'express-rate-limit'
import {DatabaseSync} from 'node:sqlite'
import {identity,signedIn} from './identity.ts'

type Action='latest'|'random'|'mine'|'one'|'post'|'like'|'unlike'
type Input={action:Action,actor:string,content:string,target:number|null,cursor:number|null}
export type PostStore=(params:Input)=>Promise<unknown[]>

export function localPosts(db:DatabaseSync):PostStore{
  db.exec(`CREATE TABLE IF NOT EXISTS posts(id INTEGER PRIMARY KEY,author TEXT,body TEXT,created TEXT);
    CREATE TABLE IF NOT EXISTS likes(post INTEGER REFERENCES posts(id),actor TEXT,PRIMARY KEY(post,actor));`)
  return async({action,actor,content,target,cursor})=>{
    if(action==='post')target=Number(db.prepare('INSERT INTO posts(author,body,created) VALUES (?,?,?)').run(actor,content,new Date().toISOString()).lastInsertRowid)
    if(action==='like')db.prepare('INSERT OR IGNORE INTO likes SELECT id,? FROM posts WHERE id=?').run(actor,target)
    if(action==='unlike')db.prepare('DELETE FROM likes WHERE actor=? AND post=?').run(actor,target)
    return db.prepare(`SELECT p.*, (SELECT count(*) FROM likes WHERE post=p.id) AS likes,
      EXISTS(SELECT 1 FROM likes WHERE post=p.id AND actor=?) AS liked FROM posts p
      WHERE (? IS NULL OR p.id=?) AND (? IS NULL OR p.id<?) AND (?!='mine' OR author=?)
      ORDER BY ${action==='random'?'random()':'p.id DESC'} LIMIT 21`).all(actor,target,target,cursor,cursor,action,actor)
  }
}

export function supabasePosts(url:string,key:string):PostStore{
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)||!key.startsWith('sb_secret_'))throw Error('Check Supabase URL and server secret key')
  return async params=>{
    const res=await fetch(new URL('/rest/v1/rpc/blocktok_posts',url),{method:'POST',redirect:'error',
      headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(params),signal:AbortSignal.timeout(8000)})
    if(!res.ok)throw Error('Database unavailable')
    return await res.json() as unknown[]
  }
}

const wallet=(value:unknown)=>typeof value==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)?value:''

export function postsRouter(store?:PostStore,authenticate=identity,session=signedIn){
  const router=express.Router()
  router.use((_req,res,next)=>{res.set('Cache-Control','no-store');next()})
  router.use(rateLimit({windowMs:60000,limit:120}),express.json({limit:'4kb'}))
  router.use(async(req,res,next)=>{
    const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]??''
    const actor=await authenticate(token,undefined,req.get('X-Post-Proof'))
    // Reading needs a signed-in session. Writing also needs proof of the wallet.
    if(!actor&&!(req.method==='GET'&&await session(token)))return res.status(401).json({error:'Reconnect your Privy wallet to use posts.'})
    if(!store)return res.status(503).json({error:'Posts are awaiting database setup.'})
    res.locals.actor=actor??''
    next()
  })
  const run=(action?:Action):express.RequestHandler=>async(req,res)=>{
    const mode=action??(req.query.feed==='mine'?'mine':req.query.feed==='random'?'random':'latest')
    const actor:string=res.locals.actor||(mode==='mine'?wallet(req.query.author):'')
    if(mode==='mine'&&!actor)return res.sendStatus(400)
    const content=mode==='post'&&typeof req.body?.text==='string'?req.body.text.trim():''
    const target=req.params.id===undefined?null:Number(req.params.id)
    const cursor=action||req.query.before===undefined?null:Number(req.query.before)
    if((mode==='post'&&(!content||content.length>280||content.includes('\0')))||
       [target,cursor].some(v=>v!==null&&(!Number.isSafeInteger(v)||v<1)))return res.sendStatus(400)
    try{
      const rows=await store!({action:mode,actor,content,target,cursor})
      if(action&&!rows.length)return res.sendStatus(404)
      res.json({items:rows.slice(0,20).map(row=>res.locals.actor?row:{...row as object,liked:false}),more:rows.length>20&&mode!=='random'})
    }catch{res.status(503).json({error:'Posts are temporarily unavailable.'})}
  }
  router.get('/',run())
  router.post('/',rateLimit({windowMs:60000,limit:10}),run('post'))
  router.get('/:id',run('one'))
  router.put('/:id/like',run('like'))
  router.delete('/:id/like',run('unlike'))
  return router
}
