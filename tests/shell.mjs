// This test builds into a temporary directory, never into dist. No test login exists in the app.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { resolve } from 'node:path'
import { once } from 'node:events'
import {DatabaseSync} from 'node:sqlite'
import {localPosts,postsRouter} from '../server/posts.ts'
import {creationsRouter,localCreations} from '../server/creations.ts'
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
const db=new DatabaseSync(':memory:')
const who=async (t,_,proof)=>t==='test'||(t.startsWith('mock.')&&proof?.startsWith(from+'.'))?from:undefined
const server=express().use('/api/posts',postsRouter(localPosts(db),who)).use('/api/creations',creationsRouter(localCreations(db),who)).use(express.static(temp.path)).listen(0,'127.0.0.1')
await once(server,'listening')
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',args:['--use-angle=d3d11','--ignore-gpu-blocklist']})
try{
  for (const mobile of [false,true]){
    const width=mobile?390:1366
    const page=await browser.newPage({viewport:{width,height:mobile?844:850},isMobile:mobile,hasTouch:mobile})
    const errors=[]
    page.on('pageerror',error=>{errors.push(error.message);console.log(error.message)})
    page.on('response',r=>{if(r.status()>=400&&r.status()!==401)errors.push(r.status()+' '+r.url())})
    page.setDefaultTimeout(12000)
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
      assert.ok(await page.evaluate(()=>[document.documentElement,...document.querySelectorAll('.bt,.page-scroll,.page')].every(e=>e.scrollWidth<=innerWidth)),name+' fits')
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
    // The feed: move between games, like, comment
    await click('Games')
    const slide=page.locator('.reel.on')
    const step=async()=>{
      const before=await slide.locator('h1').innerText()
      if(mobile)await page.locator('.reels').evaluate(el=>el.scrollBy({top:el.clientHeight,behavior:'instant'}))
      else await click('Next game')
      await page.waitForFunction(t=>document.querySelector('.reel.on h1')&&document.querySelector('.reel.on h1').innerText!==t,before)
    }
    await slide.getByRole('heading',{name:'Rift Strike'}).waitFor()
    await shot('games')
    await step()
    const on=(name)=>mobile?slide.getByRole('button',{name,exact:true}).tap():slide.getByRole('button',{name,exact:true}).click()
    const verified=async()=>{if(mobile&&await button('Verify with Privy').isVisible())await click('Verify with Privy')}
    await on('Like')
    if(mobile){await button('Verify with Privy').waitFor();await click('Verify with Privy')}
    await slide.getByRole('button',{name:'Unlike'}).waitFor()
    await on('Comments')
    await page.getByLabel('Add a comment').fill('Great game '+width)
    await click('Send comment')
    await page.locator('.comment-list').getByText('Great game '+width).waitFor()
    await shot('comments')
    await click('Close comments')

    // Make a game from a template, change it, test it and publish it
    await click('Create')
    await page.locator('.mk-starters button').filter({hasText:'Jump & run'}).click()
    const title='Fox Trot '+width
    await page.getByLabel('Game title').fill(title)
    const field=await page.locator('.mk-field > canvas').boundingBox()
    await button('Bricks').click()
    if(mobile)await page.touchscreen.tap(field.x+field.width*.6,field.y+field.height*.4)
    else await page.mouse.click(field.x+field.width*.6,field.y+field.height*.4)
    await page.waitForFunction(()=>!document.querySelector('[aria-label=Undo]').disabled)
    await click('Hero')
    await page.getByRole('button',{name:/^Auto-run/}).click()
    await page.getByRole('button',{name:/^3D/}).click()
    await click('Look')
    await page.getByRole('button',{name:/^Pixel/}).click()
    await click('Characters')
    await page.getByRole('button',{name:'Add a character'}).click()
    await page.getByRole('button',{name:'Hunter'}).click()
    await click('Place it in the level')
    await click('Rules')
    await click('Welcome message')
    await click('Test')
    await click('Test game')
    await page.locator('.mk-hud').waitFor()
    await click('Pause')
    await click('Back to editor')
    await click('Publish')
    await page.locator('.mk-dialog .mk-go').click()
    await verified()
    await page.getByText(title+' is live!').waitFor()
    await shot('published')
    await click('See it in Games')
    await slide.getByRole('heading',{name:title}).waitFor()
    await slide.getByText('by you').waitFor()
    await on('Remix')
    assert.equal(await page.getByLabel('Game title').inputValue(),title+' remix')
    await click('Back to my games')
    await click('Explore')
    await page.getByLabel('Search games').fill('trot '+width)
    await button('Play '+title).first().waitFor()
    await page.waitForFunction(()=>document.querySelectorAll('.explore .game-grid')[0]?.children.length===1)
    await shot('explore')
    await button('Play '+title).first().click()
    await page.locator('.mk-hud').waitFor()
    await click('Pause')
    await click('Back to games')

    await click('Posts')
    const text='My idea '+width
    await page.getByLabel('Post text').fill(text)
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
    await page.locator('.mine').getByText(title,{exact:true}).waitFor()
    await shot('profile')
    await click('Delete '+title)
    await click('Delete forever')
    await page.waitForFunction(()=>!document.querySelector('.mine .game-card'))
    await page.goto(link)
    await page.getByText('All posts').waitFor()
    await page.getByText(text).waitFor()
    await shot('post')
    await click('Unlike')
    await button('Like').waitFor()

    // Every built-in game opens, runs, pauses and returns
    await click('Explore')
    for(const name of ['Rift Strike','Powder Rush','Blade Frenzy','Sky Stack','Reef Pop','Beat Flux','Hoop Heat','Nova Rush','Dune Derby','Crypt Breakout','Midnight Skate','Goblin Toss']){
      await button('Play '+name).click()
      // The three richer games show their controls before the first round.
      if(['Rift Strike','Powder Rush','Blade Frenzy'].includes(name))await click('Play')
      await button('Pause').waitFor().catch(async e=>{await page.screenshot({path:'.preview/stuck.png'});throw Error(name+' did not start: '+e.message)})
      await page.waitForTimeout(700)
      await page.keyboard.press('p')
      await button('Resume').waitFor().catch(async e=>{await page.screenshot({path:'.preview/stuck.png'});throw Error(name+' did not pause: '+e.message)})
      await click('Back to games')
      await button('Play '+name).waitFor()
    }
    await click('Profile')
    await click('Log out')
    await button('Log in or sign up').waitFor()
    assert.deepEqual(errors,[])
    await page.close()
    console.log((mobile?'Mobile':'Desktop')+' simulated sign-in, wallet, feed, maker, publishing, posts, 12 games and logout passed')
  }
}finally{await browser.close();server.close();temp.remove()}
