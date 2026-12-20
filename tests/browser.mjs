import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import bs58 from 'bs58'
import { Wallet } from 'ethers'
import express from 'express'
import { chromium } from 'playwright-core'
import { createApi } from '../server/api.ts'
import { BeatFlux, beatKeys } from '../shared/games/beat.ts'
import { HoopHeat, SHOT_RANGE } from '../shared/games/hoops.ts'
import { ReefPop } from '../shared/games/reef.ts'

// This test serves the production bundle with an isolated database, in-memory
// wallets and no blockchain RPCs. The separate treasury tests decode signed transfers.
const sent = []
// Start in a Reef Pop cup, then move the isolated server clock across Monday.
let offset = Date.UTC(2026,0,8) - Date.now()
const treasury = {
  prepare: async (to, units) => ({ hash: randomUUID(), send: async () => { sent.push({ to, units }) } }),
  status: async () => 'confirmed',
}
const snapshots = process.argv.includes('--shots')
if (snapshots) mkdirSync('.preview', { recursive: true })

// Independent scenarios shouldn't share player records or a single loopback rate-limit window.
async function withArcade(check) {
  const db = new DatabaseSync(':memory:')
  const app = express()
  app.use('/api', createApi(db, { base: treasury, solana: treasury }, () => Date.now()+offset))
  app.use(express.static('dist'))
  const server = app.listen(0, '127.0.0.1')
  await once(server,'listening')
  try { await check(`http://127.0.0.1:${server.address().port}`) }
  finally {
    server.close()
    db.close()
  }
}

async function popReef(page, mobile, seed) {
  const { width, height } = page.viewportSize()
  const reef = new ReefPop(seed)
  const size = mobile ? 59.35 : 82.93
  while (reef.moves) {
    const i = reef.board.findIndex((_,index) => reef.group(index).length > 1)
    const x = width/2 + (i%6 - 2.5)*size, y = height*.522 + (Math.floor(i/6) - 3)*size
    if (mobile) await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
    reef.step(i+1)
    for (let j=0; j<15; j++) reef.step()
    await page.waitForTimeout(267)
  }
  return reef.score
}

async function visitArcade(page, mobile, shot) {
  const { width, height } = page.viewportSize()
  const touch = mobile ? await page.context().newCDPSession(page) : null
  const button = name => page.getByRole('button', { name, exact: true })
  const press = async name => mobile ? button(name).tap() : button(name).click()
  async function drag(x, y, dx, dy) {
    for (let i=0; i<=10; i++) {
      const point = { x: x + dx*i/10, y: y + dy*i/10 }
      await touch.send('Input.dispatchTouchEvent', {
        type: i === 10 ? 'touchEnd' : !i ? 'touchStart' : 'touchMove',
        touchPoints: i === 10 ? [] : [point],
      })
      await page.waitForTimeout(18)
    }
  }
  async function at(id) {
    await page.waitForFunction(game => {
      const active = document.querySelector('.slide:not([inert])')
      return active?.classList.contains(game) && Math.abs(active.getBoundingClientRect().top) < 1
    },id)
  }
  async function swipe(to, direction = 1) {
    if (mobile) await drag(width/2, height*(direction > 0 ? .65 : .2),0,-height*.45*direction)
    else await page.mouse.wheel(0,direction*430)
    await at(to)
  }
  async function playGame(game) {
    await at(game)
    await shot(game)
    const start = page.waitForResponse(r => r.url().endsWith('/api/start'))
    await press('Play now')
    const response = await start
    assert.equal(response.request().postDataJSON().game,game)
    await page.locator('.field').waitFor()
    return (await response.json()).seed
  }
  const score = () => page.locator('.points strong').textContent()
  await swipe('stack')
  await playGame('stack')
  await page.getByText('0:59',{exact:true}).waitFor()
  if (mobile) await page.touchscreen.tap(width/2,height/2)
  else await page.keyboard.press('Space')
  await page.getByText('1 / 30',{exact:true}).waitFor()
  const first = await score()
  assert.ok(Number(first) > 0)
  await shot('stack-play')
  await swipe('reef')
  await swipe('stack',-1)
  await press('Resume')
  assert.equal(await score(),first)
  await press('Pause')
  await press('Main menu')
  if (mobile) await swipe('reef')
  else await page.keyboard.press('PageDown')

  // Choose real pairs on this seed and tap the corresponding board positions.
  const seed = await playGame('reef')
  await shot('reef-play')
  const reefScore = await popReef(page,mobile,seed)
  await press('Testnet ticket earned')
  await page.getByText('1 ticket',{exact:true}).waitFor()
  await press('Close')
  await press('Main menu')
  await press('Leaderboard')
  const standing = await page.locator('.rankings .me b').textContent()
  assert.equal(Number(standing.replaceAll(',','')),reefScore)
  await press('Close')
  await swipe('beat')
  const track = new BeatFlux(await playGame('beat'))
  await shot('beat-play')
  // Catch the clock change on a frame; locator polling can miss the first beat's hit window.
  await page.waitForFunction(() => document.querySelector('.clock')?.textContent === '0:49')
  const pad = beatKeys[track.notes[0].lane]
  await page.waitForTimeout(428)
  if (mobile) await press(`Beat ${pad}`)
  else await page.keyboard.press(`Key${pad}`)
  await page.waitForFunction(() => Number(document.querySelector('.points strong')?.textContent) > 0)
  await page.locator('.reward-line').waitFor()
  await page.getByRole('link',{name:'Next game'}).click()
  const hoops = new HoopHeat(await playGame('hoops'))
  await shot('hoops-play')
  await press('Shoot basketball')
  await page.getByText('1 / 10',{exact:true}).waitFor()
  hoops.step(SHOT_RANGE+1)
  while (!hoops.ready) hoops.step()
  await button('Shoot basketball').waitFor()
  if (mobile) {
    // The vertical component must not page away in the middle of an aimed shot.
    await drag(width/2,height*.8,hoops.rim*width/1120,-145)
  } else {
    for (let i=0; i<6; i++) await page.keyboard.press(hoops.rim>0 ? 'ArrowRight' : 'ArrowLeft')
    await page.keyboard.press('Space')
  }
  await page.getByText('2 / 10',{exact:true}).waitFor()
  await swipe('nova')
  await swipe('hoops',-1)
  await button('Resume').waitFor()
  await swipe('nova')
  await button('Play now').waitFor()
}

async function wallet(page, mobile) {
  const evm = Wallet.createRandom(), solana = generateKeyPairSync('ed25519')
  const address = mobile
    ? bs58.encode(solana.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32))
    : evm.address
  await page.exposeFunction('testSign', async bytes => {
    const msg = Buffer.from(bytes)
    assert.match(msg.toString(), /^BlockTok \| Testnet reward/)
    return mobile ? [...sign(null, msg, solana.privateKey)] : evm.signMessage(msg)
  })
  await page.addInitScript(({ mobile, address }) => {
    if (mobile) {
      window.phantom = { solana: {
        connect: async () => ({ publicKey: address }),
        signMessage: async bytes => ({ signature: new Uint8Array(await window.testSign([...bytes])) }),
      } }
    } else {
      window.ethereum = { request: async ({ method, params }) => {
        if (method === 'eth_requestAccounts') return [address]
        if (method !== 'personal_sign' || params[1] !== address) throw new Error('Unexpected wallet request')
        return window.testSign(params[0].slice(2).match(/../g).map(n => parseInt(n, 16)))
      } }
    }
  }, { mobile, address })
  return address
}

async function play(browser, url, mobile) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile, isMobile: mobile,
  })
  page.setDefaultTimeout(7500)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  const address = await wallet(page,mobile)
  const button = name => page.getByRole('button', { name, exact: true })
  const click = name => button(name).click()
  async function shot(name) {
    if (!snapshots) return
    await page.waitForTimeout(330)
    await page.screenshot({ path: `.preview/${name}-${mobile ? 'touch' : 'desktop'}.jpg`, quality: 94 })
  }
  const shards = n => page.waitForFunction(goal => Number(document.querySelector('.hud-right span')?.textContent) >= goal, n)
  const move = dir => mobile ? button(`Steer ${dir}`).tap() : page.keyboard.press(dir === 'left' ? 'KeyA' : 'KeyD')
  await page.goto(url, { waitUntil: 'networkidle' })
  await shot('home')
  await click('Play')
  await shot('lobby')
  await click('Play now')
  await page.locator('.countdown').waitFor()
  await click('Pause')
  await click('Resume')
  await shards(6)
  await move('right')
  await shards(9)
  await move('left')
  await shards(12)
  await move('left')
  await shards(15)
  if (mobile) await page.locator('.boost').tap()
  else await page.keyboard.press('Space')
  await page.locator('.boosting').waitFor()
  await shot('boost')
  await page.waitForTimeout(3510)
  await shot('race')
  await button('Testnet ticket earned').waitFor({ timeout: 60000 })
  await click('Testnet ticket earned')
  await shot('rewards')
  await click('Connect wallet')
  await shot('wallet')
  await page.getByRole('button', { name: mobile ? /Solana Devnet/ : /Base Sepolia/ }).click()
  await click(mobile ? 'Claim 0.01 SOL' : 'Claim 0.0001 ETH')
  await page.getByText(/: Confirmed/).waitFor()
  assert.deepEqual(sent.filter(tx => tx.to === address), [{ to: address, units: 1 }])
  await click('Close')
  await click('Main menu')
  await click('Leaderboard')
  await page.locator('.rankings .me').waitFor()
  await click('Close')
  await page.reload({ waitUntil: 'networkidle' })
  assert.ok(Number((await page.locator('.balance').textContent()).replaceAll(',','')) >= 15)
  await visitArcade(page,mobile,shot)
  assert.deepEqual(errors, [])
  await page.close()
  console.log(`${mobile ? 'Touch / Solana' : 'Keyboard / EVM'}: five games, swipe and resume, claim and persistence passed.`)
}

async function community(browser, url) {
  const host = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const errors = []
  for (const page of [host,guest]) {
    page.setDefaultTimeout(6000)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  }
  const address = await wallet(guest,true)
  await host.addInitScript(() => {
    Object.defineProperty(navigator,'clipboard',{ value: { writeText: async text => { window.invite = text } } })
  })
  const click = name => host.getByRole('button',{ name, exact: true }).click()
  const tap = name => guest.getByRole('button',{ name, exact: true }).tap()
  async function openInvite() {
    await click('Copy link')
    await guest.goto(await host.evaluate(() => window.invite), { waitUntil: 'networkidle' })
  }
  async function shot(page, name) {
    if (!snapshots) return
    await page.waitForTimeout(300)
    await page.screenshot({ path: `.preview/platform-${name}.jpg`, quality: 94 })
  }

  await host.goto(`${url}/#stack`,{ waitUntil: 'networkidle' })
  await click('Favorite Sky Stack')
  await click('For you')
  await shot(host,'picks')
  await click('Use this feed order')
  await host.reload({ waitUntil: 'networkidle' })
  assert.match(await host.locator('.slide').first().getAttribute('class'), /stack/)
  await click('Studio')
  await click('Create')
  for (const name of ['Nova Rush','Reef Pop','Beat Flux','Hoop Heat','Sky Stack']) {
    await click(name)
    if (name === 'Beat Flux') await shot(host,'editor')
    await click('Playtest')
    await host.locator('.mode-tag').waitFor()
    await click('Pause')
    await click('Back to editor')
  }
  await host.locator('#game-title').fill('Cloud Ladder')
  await click('12')
  await click('Publish')
  await openInvite()
  await shot(guest,'shared')
  await tap('Play game')
  await guest.getByText('0 / 12',{ exact: true }).waitFor()
  await guest.touchscreen.tap(190,420)
  await guest.locator('.end-card').waitFor()
  await tap('Community scores')
  await guest.locator('.rankings .me').waitFor()
  await tap('Close')

  await click('Close')
  await click('Play now')
  await host.locator('.field').waitFor()
  await host.keyboard.press('Space')
  await click('Challenge this score')
  await openInvite()
  const old = await host.locator('.share-link b').textContent()
  await shot(guest,'invite')
  await tap('Join and play')
  await guest.getByText('0:59',{ exact: true }).waitFor()
  await guest.touchscreen.tap(190,420)
  await Promise.all([
    guest.waitForFunction(() => document.querySelector('.game-status strong')?.textContent === '1 / 30'),
    guest.waitForTimeout(195).then(() => guest.touchscreen.tap(190,420)),
  ])
  await tap('View duel')
  await guest.getByText('You won!',{ exact: true }).waitFor()
  await shot(guest,'duel')
  await click('Refresh')
  await click('Rematch')
  assert.notEqual(await host.locator('.share-link b').textContent(), old)
  await tap('Close')

  await tap('Weekly Cup')
  const entry = guest.waitForResponse(r => r.url().endsWith('/api/start'))
  await tap('Enter cup')
  const { seed } = await (await entry).json()
  await guest.locator('.field').waitFor()
  const score = await popReef(guest, true, seed)
  await tap('Cup standings')
  const best = await guest.locator('.cup-scores .me b').textContent()
  assert.equal(Number(best.replaceAll(',','')),score)
  await shot(guest,'cup')
  await tap('Close')
  offset += 7*86_400_000
  await tap('Weekly Cup')
  await tap('Last results')
  await tap('View your 3x prize')
  await guest.getByRole('dialog').getByRole('button',{ name: 'Connect wallet', exact: true }).tap()
  await guest.getByRole('button',{ name: /Solana Devnet/ }).tap()
  await shot(guest,'prize')
  await tap('Claim 0.03 SOL')
  await guest.getByText(/: Confirmed/).waitFor()
  assert.deepEqual(sent.filter(tx => tx.to === address), [{ to: address, units: 3 }])
  assert.deepEqual(errors, [])
  await Promise.all([guest.close(),host.close()])
  console.log('Personal feed, five editors, published game, two-player duel, rematch and weekly prize passed.')
}

let browser
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
  await withArcade(url => Promise.all([play(browser,url,false), play(browser,url,true)]))
  await withArcade(url => community(browser,url))
} finally {
  await browser?.close()
}
