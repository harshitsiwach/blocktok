// This test builds into a temporary directory, never into dist. No test login exists in the app.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { resolve } from 'node:path'
import { once } from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {localPosts,postsRouter} from '../server/posts.ts'
import express from 'express'
import { chromium } from 'playwright-core'
import { build } from 'vite'
import { Keypair } from '@solana/web3.js'
const key=()=>Keypair.generate().publicKey.toBase58()
const from=key(), to=key(), blockhash=key()
mkdirSync('.preview',{recursive:true})
const temp=mkdtempDisposableSync(resolve('.preview','shell-'))
const mock=`
  import {useState, createElement} from 'react'
  export const getAccessToken=async()=>'mock.'+btoa(JSON.stringify({sub:'test',sid:'session'}))+'.mock'
  export const getIdentityToken=async()=>window.innerWidth<500?null:'test'
  export const useSignMessage=()=>({signMessage:async({wallet,message})=>{
    if(wallet.address==='external'||!new TextDecoder().decode(message).includes('BlockTok posts'))throw Error()
    return {signature:new Uint8Array(64)}
  }})
  export const PrivyProvider=({children})=>children
  export function usePrivy(){
    const [authenticated,set]=useState(false)
    return {ready:true,authenticated,login:()=>set(true),logout:async()=>set(false),
      user:authenticated?{id:'test',email:{address:'pilot@example.test'},linkedAccounts:[
        {type:'wallet',walletClientType:'privy',chainType:'solana',address:'${from}'}
      ]}:null}
  }
  export const useWallets=()=>({ready:true,wallets:[{address:'external'},{address:'${from}'}]})
  export const useSignAndSendTransaction=()=>({signAndSendTransaction:async({wallet,transaction,chain,options})=>{
    if(wallet.address!=='${from}'||chain!=='solana:devnet'||!transaction.length||!options.uiOptions.showWalletUIs) throw Error('Wrong wallet')
    window.signatures=(window.signatures||0)+1
    return {signature:new Uint8Array(64)}
  }})
  export const createSolanaRpc=()=>({})
  export const createSolanaRpcSubscriptions=()=>({})
  export const QRCodeSVG=({value})=>createElement('span',{'data-qr':value},'QR')
`
const mockId=resolve('client/privy/mock-provider.js')
await build({configFile:false,root:'client',logLevel:'error',resolve:{dedupe:['react','react-dom']},
  plugins:[{name:'test-provider',enforce:'pre',
    resolveId(id){if(['@privy-io/react-auth','@privy-io/react-auth/solana','@solana/kit','qrcode.react'].includes(id))return mockId},
    load(id){if(id===mockId)return mock},
  }],build:{outDir:temp.path,target:'es2022'}})
const server=express().use('/api/posts',postsRouter(localPosts(new DatabaseSync(':memory:')),async (t,_,proof)=>t==='test'||(t.startsWith('mock.')&&proof?.startsWith(from+'.'))?from:undefined)).use(express.static(temp.path)).listen(0,'127.0.0.1')
await once(server,'listening')
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome'})
try{
  for (const mobile of [false,true]){
    const width=mobile?390:1366
    const page=await browser.newPage({viewport:{width,height:mobile?844:850},isMobile:mobile,hasTouch:mobile})
    const errors=[]
    page.on('pageerror',error=>{errors.push(error.message);console.log(error.message)})
    page.setDefaultTimeout(6000)
    await page.route('https://api.devnet.solana.com/**',async route=>{
      const req=route.request().postDataJSON()
      const response={getBalance:1000000000,getLatestBlockhash:{blockhash,lastValidBlockHeight:100},
        getAccountInfo:null,getMinimumBalanceForRentExemption:890880,getFeeForMessage:5000,getBlockHeight:1,
        getSignatureStatuses:[{slot:1,confirmations:1,err:null,confirmationStatus:'confirmed'}]}
      const value=response[req.method]
      const raw=['getBlockHeight','getMinimumBalanceForRentExemption'].includes(req.method)
      await route.fulfill({json:{jsonrpc:'2.0',id:req.id,result:raw?value:{context:{slot:1},value}}})
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const click=name=>mobile?button(name).tap():button(name).click()
    const shot=async name=>{
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector('.bt').scrollWidth<=innerWidth))
      await page.screenshot({path:'.preview/privy-'+name+(mobile?'-phone':'')+'.png'})
    }
    await page.goto('http://127.0.0.1:'+server.address().port+'/#profile')
    await button('Log in or sign up').waitFor()
    assert.equal(await button('Profile').count(),0)
    await shot('login')
    await click('Log in or sign up')
    await page.locator('.balance strong').getByText('1 SOL',{exact:true}).or(page.locator('.balance strong').filter({hasText:'1 SOL'})).first().waitFor()
    await shot('wallet')
    await click('Receive')
    assert.equal(await page.locator('[data-qr]').getAttribute('data-qr'),from)
    assert.equal(await page.locator('code').innerText(),from)
    await click('Close transfer')
    await click('Send')
    await page.getByLabel('Recipient address').fill(to)
    await page.getByLabel('Amount in SOL').fill('0.01')
    await click('Review transfer')
    await button('Confirm with Privy').waitFor()
    assert.equal(await page.evaluate(()=>window.signatures||0),0)
    await click('Confirm with Privy')
    await page.getByText('Transfer confirmed').waitFor()
    assert.equal(await page.evaluate(()=>window.signatures),1)
    await click('Close transfer')
    await click('Games')
    await shot('games')
    await click('Next game')
    await page.waitForFunction(()=>document.querySelector('.reels').scrollTop>=document.querySelector('.reels').clientHeight-1)
    await click('Publish')
    await page.getByText('Publish a game').waitFor()
    await click('Posts')
    const text='My idea '+width
    await page.getByLabel('Post text').fill(text)
    if(mobile){
      await click('Verify with Privy')
      assert.equal(await page.getByLabel('Post text').inputValue(),text)
    }
    await click('Post')
    await page.getByText(text).waitFor()
    const first=page.locator('.post-card').first()
    await first.getByLabel('Like',{exact:true}).click()
    await first.getByLabel('Unlike').waitFor()
    await page.context().grantPermissions(['clipboard-read','clipboard-write'])
    await first.getByLabel('Copy post link').click()
    await page.getByText('Link copied').waitFor()
    const link=await page.evaluate(()=>navigator.clipboard.readText())
    await click('Random')
    await click('Profile')
    await page.getByText(text).waitFor()
    await page.goto(link)
    await page.getByText('All posts').waitFor()
    await page.getByText(text).waitFor()
    await shot('post')
    await click('Unlike')
    await button('Like').waitFor()
    await click('Games')
    for(const name of ['Sky Stack','Reef Pop','Beat Flux','Hoop Heat','Nova Rush']){
      await click('Play '+name)
      await click('Pause')
      assert.doesNotMatch(await page.locator('body').innerText(),/crystal|mission|reward|ticket/i)
      await click('Back to games')
    }
    await click('Profile')
    await click('Log out')
    await button('Log in or sign up').waitFor()
    assert.deepEqual(errors,[])
    await page.close()
    console.log((mobile?'Mobile':'Desktop')+' simulated sign-in, wallet, games and logout passed')
  }
}finally{await browser.close();server.close();temp.remove()}
