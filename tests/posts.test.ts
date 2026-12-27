import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync,sign} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {once} from 'node:events'
import express from 'express'
import {identity,personOf,proven,signedIn} from '../server/identity.ts'
import bs58 from 'bs58'
import {postCredentials,VerificationRequired,withProof} from '../client/src/postCredentials.ts'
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
  assert.equal(await signedIn(access('current'),keys),true)
  assert.equal(await signedIn(access('current')+'x',keys),false)
  assert.equal(await identity(access('other'),keys,proof),undefined)
  assert.equal(await identity(access('current'),keys,proof+'x'),undefined)
  assert.equal(await identity(access('current'),keys),undefined)
  assert.equal(await identity(token({}),keys),address)
  // An outside wallet counts only with a signature made for this very session, and never says who someone is.
  assert.equal(await proven(access('current'),keys,proof),publicAddress)
  assert.equal(await proven(access('other'),keys,proof),undefined)
  assert.equal(await proven(token({sid:'current',sub:'did:privy:someone-else',linked_accounts:undefined}),keys,proof),undefined)
  for(const bad of ['',proof+'x',`${address}.${proof.split('.')[1]}`,'a.b'])assert.equal(await proven(access('current'),keys,bad),undefined)
  assert.equal(await personOf(access('current'),keys),claims.sub)
  assert.equal(await personOf(access('current')+'x',keys),undefined)
  for(const change of [{exp:1},{aud:'other'},{iss:'other'},{linked_accounts:[{...account,wallet_client_type:'external'}]}])
    assert.equal(await identity(token(change),keys),undefined)
  assert.equal(await identity(token({})+'bad',keys),undefined)
})

test('one signature covers a whole session, is asked for only when needed, and is dropped when refused',async()=>{
  const address='B'.repeat(44),jwt=(sid:string)=>'x.'+btoa(JSON.stringify({sub:'me',sid}))+'.y'
  let sid='one',asked=0,refuse=false
  const make=()=>postCredentials('me',address,async()=>null,async()=>jwt(sid),async()=>{
    asked++
    if(refuse)throw Error('closed')
    return new Uint8Array(64)
  })
  const token=make()
  // Looking around never opens the signing window.
  assert.deepEqual(await token.read(),{Authorization:'Bearer '+jwt('one')})
  assert.equal(asked,0)
  refuse=true
  await assert.rejects(withProof(token,async()=>1),/Sign the message/)
  refuse=false;asked=0
  await Promise.all([withProof(token,async()=>1),withProof(token,async()=>2)])
  assert.equal(asked,1)
  await withProof(token,async()=>3)
  assert.equal(asked,1)
  // The server may stop accepting a proof. Ask once more, then explain instead of looping.
  await assert.rejects(withProof(token,async()=>{throw new VerificationRequired()}),/log back in/)
  assert.equal(asked,2)
  sid='two'
  await withProof(token,async()=>4)
  assert.equal(asked,3)
  assert.deepEqual(await postCredentials(undefined,undefined,async()=>null,async()=>null,async()=>new Uint8Array()).read(),{})
})

test('post ownership, pagination, likes, deep links and authentication',async()=>{
  const db=new DatabaseSync(':memory:')
  const server=express().use('/api/posts',postsRouter(localPosts(db),async token=>token==='reader'?undefined:token||undefined,async token=>!!token)).listen(0,'127.0.0.1')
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
    // Signed in but not yet verified: reading works, writing does not.
    assert.equal((await list('','reader')).length,2)
    assert.equal((await call('?feed=mine','reader')).status,400)
    assert.equal((await list('?feed=mine&author='+'C'.repeat(44),'reader')).length,0)
    assert.equal((await call('','reader','POST','hi')).status,401)
    assert.equal((await call('/1/like','reader','PUT')).status,401)
    assert.equal((await list('/1'))[0].author,'alice')
    for(const who of ['bob','bob','alice'])await list('/1/like',who,'PUT')
    assert.equal((await list('/1'))[0].likes,2)
    assert.equal((await list('/1/like','alice','DELETE'))[0].likes,1)
    assert.equal((await call('/32')).status,404)
    assert.equal((await list('?feed=random')).length,2)
    assert.equal((await list('?before=2'))[0].body,'hello')
  }finally{server.close();db.close()}
})
