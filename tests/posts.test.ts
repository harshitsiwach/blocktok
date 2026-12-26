import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {once} from 'node:events'
import express from 'express'
import {identity} from '../server/identity.ts'
import bs58 from 'bs58'
import {postCredentials,VerificationRequired} from '../client/src/postCredentials.ts'
import {appId} from '../shared/privy.ts'
import {localPosts,postsRouter} from '../server/posts.ts'

test('Privy identity is app scoped and requires a signed embedded Solana wallet',async()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'})
  const keys=async()=>[{key:publicKey,kid:'sample'}]
  const address='A'.repeat(44)
  const account={type:'wallet',wallet_client_type:'privy',chain_type:'solana',address}
  const claims={aud:appId,iss:'privy.io',sub:'did:privy:example',exp:Date.now()/1000+60,linked_accounts:JSON.stringify([account])}
  const encode=(value:unknown)=>Buffer.from(JSON.stringify(value)).toString('base64url')
  const token=(changes:object)=>{
    const data=encode({alg:'ES256',kid:'sample'})+'.'+encode({...claims,...changes})
    return data+'.'+sign('sha256',Buffer.from(data),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url')
  }
  const wallet=generateKeyPairSync('ed25519')
  const publicAddress=bs58.encode(Buffer.from(wallet.publicKey.export({format:'jwk'}).x!,'base64url'))
  const access=(sid:string)=>token({linked_accounts:undefined,sid})
  const credentials=postCredentials(claims.sub,publicAddress,async()=>null,async()=>access('current'),
    async bytes=>sign(null,bytes,wallet.privateKey))
  await assert.rejects(credentials(),VerificationRequired)
  const proof=(await credentials(true))['X-Post-Proof']
  assert.equal((await credentials())['X-Post-Proof'],proof)
  assert.equal(await identity(access('current'),keys,proof),publicAddress)
  assert.equal(await identity(access('other'),keys,proof),undefined)
  assert.equal(await identity(access('current'),keys,proof+'x'),undefined)
  assert.equal(await identity(access('current'),keys),undefined)
  assert.equal(await identity(token({}),keys),address)
  for(const change of [{exp:1},{aud:'other'},{iss:'other'},{linked_accounts:[{...account,wallet_client_type:'external'}]}])
    assert.equal(await identity(token(change),keys),undefined)
  assert.equal(await identity(token({})+'bad',keys),undefined)
})

test('post ownership, pagination, likes, deep links and authentication',async()=>{
  const db=new DatabaseSync(':memory:')
  const server=express().use('/api/posts',postsRouter(localPosts(db),async token=>token||undefined)).listen(0,'127.0.0.1')
  try{
    await once(server,'listening')
    const address=server.address()
    assert.ok(address&&typeof address==='object')
    const url='http://127.0.0.1:'+address.port+'/api/posts'
    function call(path='',actor='alice',method='GET',text?:string){
      return fetch(url+path,{method,headers:{authorization:'Bearer '+actor,'content-type':'application/json'},
        body:text===undefined?undefined:JSON.stringify({author:'spoof',text})})
    }
    assert.equal((await call('','')).status,401)
    assert.equal((await call('','alice','POST','  ')).status,400)
    assert.equal((await call('','alice','POST','x'.repeat(281))).status,400)
    await call('','alice','POST','hello')
    await call('','bob','POST','hi')
    const list=async(path:string,who='alice',method='GET')=>(await (await call(path,who,method)).json()).items
    assert.equal((await list('?feed=mine')).length,1)
    assert.equal((await list('/1'))[0].author,'alice')
    for(const who of ['bob','bob','alice'])await list('/1/like',who,'PUT')
    assert.equal((await list('/1'))[0].likes,2)
    assert.equal((await list('/1/like','alice','DELETE'))[0].likes,1)
    assert.equal((await call('/32')).status,404)
    assert.equal((await list('?feed=random')).length,2)
    assert.equal((await list('?before=2'))[0].body,'hello')
  }finally{server.close();db.close()}
})
