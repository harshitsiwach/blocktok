import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.ts'

test('Google state is device-bound and single-use, AI drafts require valid layout data',async t=>{
  const config={
    PUBLIC_ORIGIN:'https://blocktok.example', GOOGLE_CLIENT_ID:'test', GOOGLE_CLIENT_SECRET:'secret',
    BLOCKTOK_OPENAI_KEY:'fake', BLOCKTOK_OPENAI_MODEL:'test',
  }
  const previous=Object.fromEntries(Object.keys(config).map(key=>[key,process.env[key]]))
  Object.assign(process.env,config)
  const fetchLocal=globalThis.fetch
  t.after(()=>{
    for(const [key,value] of Object.entries(previous)) {
      if(value===undefined) delete process.env[key]
      else process.env[key]=value
    }
    globalThis.fetch=fetchLocal
  })
  const {origin}=await fixture(t)
  let tokens=0
  let valid=true
  globalThis.fetch=async (url,options)=>{
    if(String(url).startsWith(origin+'/')) return fetchLocal(url,options)
    if(String(url)==='https://oauth2.googleapis.com/token'){
      tokens++
      assert.ok(String(options?.body).includes('code_verifier='))
      return Response.json({access_token:'mock'})
    }
    if(String(url)==='https://openidconnect.googleapis.com/v1/userinfo') return Response.json({sub:'subject-1'})
    if(String(url)==='https://api.openai.com/v1/responses'){
      const text=JSON.stringify({title:'Orbit',setting:20,pattern:Array(8).fill(valid?1:55)})
      return Response.json({output:[{content:[{type:'output_text',text}]}]})
    }
    throw new Error('Unexpected external request')
  }
  const post=(path:string,cookie='',body={})=>fetch(origin+'/api/'+path,{method:'POST',body:JSON.stringify(body),
    headers:{cookie,origin:config.PUBLIC_ORIGIN,'content-type':'application/json'}})
  const start=await post('account/google')
  const url=new URL(await start.json() as string)
  const state=url.searchParams.get('state')
  const cookie=start.headers.getSetCookie()[0].split(';')[0]
  const callback=(cookie:string)=>fetch(origin+'/api/account/google/callback?state='+state+'&code=mock',{
    redirect:'manual',headers:{cookie}})
  assert.match((await callback('')).headers.get('location')!,/failed/)
  const signed=await callback(cookie)
  assert.equal(signed.headers.get('location'),'/#profile')
  const session=signed.headers.getSetCookie().find(s=>s.startsWith('orbital_session='))!.split(';')[0]
  assert.match((await callback(cookie)).headers.get('location')!,/failed/)
  assert.equal(tokens,1)
  const prompt={game:'stack',prompt:'Gentle climbs'}
  assert.equal((await post('designer','',prompt)).status,403)
  assert.equal((await post('designer',session,prompt)).status,200)
  valid=false
  assert.equal((await post('designer',session,prompt)).status,422)
})
