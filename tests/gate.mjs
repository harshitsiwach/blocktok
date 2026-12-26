import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import assert from 'node:assert/strict'

const server=spawn(process.execPath,['server/index.ts'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',FLY_APP_NAME:'preview'},stdio:['ignore','pipe','inherit']})
try {
  for await(const line of createInterface({input:server.stdout})){
    if(!line.startsWith('BlockTok: '))continue
    const base=line.split(' ')[1]
    const headers={'Fly-Client-IP':'127.0.0.1','X-Forwarded-Proto':'https','Content-Type':'application/json'}
    const index=await fetch(base,{headers})
    assert.equal(index.status,200)
    assert.match(index.headers.get('content-security-policy'),/privy.io/)
    for(const url of ['account','account/register','account/login','start','finish','rewards','challenge','claim','club','network','feed']){
      for(const method of ['GET','POST']){
        assert.equal((await fetch(base+'/api/'+url,{headers,method})).status,404,url)
      }
    }
    // Without Supabase the social features say so instead of failing, and the arcade itself still works.
    if(!process.env.SUPABASE_URL)assert.equal((await fetch(base+'/api/creations',{headers})).status,503)
    for(const path of ['stickers/fox.webp','arcade/made-jump.webp'])assert.equal((await fetch(base+'/'+path,{headers})).status,200,path)
    console.log('Production shell served. Legacy guest, player, social and treasury endpoints disabled.')
    process.exitCode=0
    break
  }
  assert.equal(process.exitCode,0)
}finally{server.kill()}
