import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID, X509Certificate, createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempDisposableSync } from 'node:fs'
import { request } from 'node:http'
import { createServer } from 'node:https'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright-core'

// Model the TLS edge on loopback. The short-lived certificate never leaves memory.
const pem = execFileSync('openssl', ['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
  '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout','-','-out','-'],
  { stdio: ['ignore','pipe','ignore'] })
mkdirSync('.preview',{ recursive: true })
const data = mkdtempDisposableSync(resolve('.preview','host-'))
let app, port, browser
const edge = createServer({ key: pem, cert: pem }, (req,res) => {
  const upstream = request({
    hostname: '127.0.0.1', port, path: req.url, method: req.method,
    headers: { ...req.headers, // Simulate two network clients. Each has its own API rate budget.
      'fly-client-ip': req.headers['x-test-device']==='phone' ? '192.0.2.2' : '192.0.2.1', 'x-forwarded-proto': 'https' },
  }, response => {
    res.writeHead(response.statusCode,response.headers)
    response.pipe(res)
  })
  upstream.on('error', () => res.destroy())
  req.pipe(upstream)
})

async function start() {
  app = spawn(process.execPath, [resolve('server/index.ts')], {
    stdio: ['ignore','pipe','inherit'],
    env: { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: '0', FLY_APP_NAME: 'local-test',
      DATA_DIR: data.path, NOVA_BASE_KEY: '', NOVA_SOLANA_KEY: '' },
  })
  for await (const line of createInterface({ input: app.stdout })) {
    if (!line.startsWith('BlockTok: ')) continue
    const url = new URL(line.slice('BlockTok: '.length))
    port = url.port
    assert.equal((await fetch(`${url}healthz`)).status,200)
    return
  }
  throw new Error('Production server did not start.')
}

async function stop() {
  if (!app || app.exitCode !== null || app.signalCode !== null) return
  const closed = once(app,'exit')
  app.kill()
  await closed
}

const errors = []
async function device(mobile) {
  const page = await browser.newPage({
    extraHTTPHeaders:{'x-test-device':mobile?'phone':'desktop'},
    ignoreHTTPSErrors: true, isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width:390, height:844 } : { width:1440, height:900 },
  })
  page.setDefaultTimeout(6000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  const button = name => page.getByRole('button',{ name, exact: true })
  return { page, button, press: name => mobile ? button(name).tap() : button(name).click() }
}

async function signIn(device, handle, password, create) {
  const { page, press } = device
  await press(create ? 'Create account' : 'Sign in')
  await page.locator('#handle').fill(handle)
  await page.locator('#password').fill(password)
  await press(create ? 'Create my account' : 'Sign me in')
  await page.locator('.panel-auth').waitFor({ state: 'detached' })
  const cookies = await page.context().cookies()
  assert.ok(cookies.some(c => c.name === 'orbital_session' && c.secure && c.httpOnly && c.path === '/api'))
}

try {
  await start()
  edge.listen(0,'127.0.0.1')
  await once(edge,'listening')
  const origin = `https://127.0.0.1:${edge.address().port}/`
  // The service worker also needs the temporary loopback certificate to be trusted.
  const key = new X509Certificate(pem).publicKey.export({type:'spki',format:'der'})
  const pin = createHash('sha256').update(key).digest('base64')
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome',
    args: ['--ignore-certificate-errors-spki-list='+pin] })
  const desktop = await device(false)
  const { page, press: click } = desktop
  const password = randomUUID()
  await page.addInitScript(() => {
    Object.defineProperty(navigator,'clipboard',{ value: { writeText: async text => { window.link = text } } })
  })
  const landing = await page.goto(`${origin}#stack`)
  assert.ok(landing.headers()['strict-transport-security'])
  await click('Favorite Sky Stack')
  await click('Like Sky Stack')
  await desktop.button('Unlike Sky Stack').waitFor()
  await click('Comments on Sky Stack')
  await page.getByLabel('Add a comment',{ exact: true }).fill('Can anyone beat this tower?')
  await click('Post comment')
  await page.locator('.thread li').waitFor()
  await click('Close')
  await click('Studio')
  await click('Create')
  await page.locator('#game-title').fill('Cloud Ladder')
  await click('Publish')
  await desktop.button('Make link only').waitFor()
  await click('Close')
  await click('Pilot profile')
  await signIn(desktop,'cloudmaker',password,true)
  await click('Pilot profile')
  await page.locator('#callsign').fill('Cloud Maker')
  await page.locator('#pilot-bio').fill('Building games above the clouds.')
  await click('Lagoon')
  await click('Save profile')
  await click('Play now')
  await page.getByText('0:59',{exact:true}).waitFor()
  await page.keyboard.press('Space')
  // Repeat through the nine-tick cooldown so frame rate cannot swallow the deliberate miss.
  await page.waitForFunction(() => document.querySelector('.game-status strong')?.textContent === '1 / 30')
  for (let i=0;i<7 && await page.locator('.game-status').isVisible();i++) {
    await page.waitForTimeout(55)
    await page.keyboard.press('Space')
  }
  await desktop.button('Challenge this score').waitFor()
  const score = await page.locator('.final-score').innerText()
  assert.ok(Number(score) > 0)
  await Promise.all([
    page.waitForResponse(r=>r.url().endsWith('/api/network') && r.request().postDataJSON()?.game===null),
    click('Main menu'),
  ])
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
  // Keep the disk and browser sessions, but start a new production process.
  await stop()
  await start()
  await page.reload()
  await click('Leaderboard')
  assert.equal(await page.locator('.rankings .me b').innerText(),score)
  await click('@cloudmaker')
  await click('Copy link')
  const link = await page.evaluate(() => window.link)
  assert.equal(link,`${origin}?pilot=cloudmaker`)
  await click('Close')
  await click('Home')
  await page.locator('.comment-preview').getByText(/@cloudmaker/).waitFor()
  await click('Wallet')
  await page.getByText(/Transfers are paused/).waitFor()
  await click('Profile')
  await desktop.button('View public profile').waitFor()

  const mobile = await device(true)
  const { page: phone, press: tap } = mobile
  await phone.goto(`${origin}#stack`)
  await tap('Pilot profile')
  await signIn(mobile,'cloudmaker',password,false)
  assert.equal(await mobile.button('Favorite Sky Stack').getAttribute('aria-pressed'),'true')
  await tap('Pilot profile')
  assert.equal(await phone.locator('#pilot-bio').inputValue(),'Building games above the clouds.')
  assert.equal(await phone.locator('.pilot-stats b').last().innerText(),score)
  await tap('Sign out')
  await phone.locator('dialog').waitFor({state:'detached'})
  assert.equal(await mobile.button('Favorite Sky Stack').getAttribute('aria-pressed'),'false')
  await phone.goto(link)
  await tap('Sign in to follow')
  await signIn(mobile,'sunrise',randomUUID(),true)
  await tap('Follow')
  await mobile.button('Unfollow').waitFor()
  await phone.reload()
  await mobile.button('Unfollow').waitFor()
  await tap('Close')
  await tap('Following')
  await phone.getByRole('article',{ name: 'Cloud Ladder' }).waitFor()
  await phone.getByRole('article',{ name: 'Sky Stack' }).getByText(/New best in Sky Stack/).waitFor()
  await tap('Comments on Sky Stack')
  await phone.getByText('Can anyone beat this tower?',{exact:true}).waitFor()
  assert.equal(await mobile.button('Delete comment').count(),0)
  await phone.getByLabel('Add a comment',{ exact: true }).fill('Challenge accepted!')
  await tap('Post comment')
  await phone.locator('.thread li').getByText('Challenge accepted!').waitFor()
  await tap('Close')
  await tap('Like Sky Stack')
  assert.equal(await mobile.button('Favorite Sky Stack').getAttribute('aria-pressed'),'false')
  await tap('Open Sky Stack in Play')
  await mobile.button('Unlike Sky Stack').waitFor()
  assert.equal(await mobile.button('Unlike Sky Stack').innerText(),'2')
  assert.equal(await mobile.button('Comments on Sky Stack').innerText(),'2')
  await tap('Home')
  assert.equal(await mobile.button('Following').getAttribute('aria-pressed'),'true')
  await click('Home')
  await page.locator('.comment-preview').getByText(/Challenge accepted!/).waitFor()
  await click('Share Sky Stack')
  await click('Copy link')
  assert.equal(await page.evaluate(() => window.link),`${origin}#stack`)
  await click('Close')
  await tap('Play now: Sky Stack')
  await tap('Pause')
  await tap('Comments on Sky Stack')
  await tap('Delete comment')
  await tap('Delete')
  await phone.locator('.thread li').getByText('Challenge accepted!').waitFor({ state: 'detached' })
  await tap('Close')
  assert.equal(await mobile.button('Comments on Sky Stack').innerText(),'1')
  await tap('Home')
  await tap('Resume: Sky Stack')
  await phone.locator('.field').waitFor()
  await tap('Pause')
  await tap('Home')
  await tap('Discover')
  await tap('Following')
  await phone.getByLabel('Game genre').selectOption('stack')
  await phone.getByLabel('Search BlockTok').fill('ladder')
  await phone.waitForResponse(r => r.url().includes('q=ladder'))
  await tap('Play Cloud Ladder')
  assert.equal(await phone.locator('.mode-tag').innerText(),'CLOUD LADDER')
  await tap('Pause')
  await tap('Main menu')
  await tap('Discover')
  await tap('Pilots')
  await tap('My follows')
  await phone.locator('.person').filter({ hasText: '@cloudmaker' }).tap()
  // The two users have independent cookie jars. Mutual follows enable chat.
  await page.goto(origin+'?pilot=sunrise')
  await click('Follow')
  await desktop.button('Unfollow').waitFor()
  await click('Close')
  await page.getByRole('button',{name:/^Inbox/}).click()
  await click('Friends')
  await page.locator('.network-row').filter({hasText:'@sunrise'}).click()
  await page.getByLabel('Message',{exact:true}).fill('Play another round?')
  await click('Send')
  await page.getByText('Play another round?').waitFor()
  await click('Close')
  await click('Profile')
  await page.getByRole('button',{name:/^Club/}).click()
  await desktop.button('Create squad').waitFor()
  await page.getByLabel('Squad name or code').fill('Orbit')
  await click('Create squad')
  await page.getByText(/Invite code/).waitFor()
  await click('Close')
  await tap('Close')
  if(await mobile.button('Home').isVisible()) await tap('Home')
  await phone.getByRole('button',{name:/^Inbox/}).tap()
  await tap('Friends')
  await phone.locator('.network-row').filter({hasText:'@cloudmaker'}).tap()
  await phone.getByText('Play another round?').waitFor()
  await tap('Close')
  await phone.goto(link)
  await tap('Unfollow')
  await mobile.button('Follow').waitFor()
  assert.deepEqual(errors,[])
  const cached=await page.evaluate(async()=> {
    const cache=await caches.open((await caches.keys()).find(key=>key.startsWith('blocktok-static-')))
    return (await cache.keys()).map(r=>new URL(r.url).pathname)
  })
  assert.ok(cached.includes('/index.html') && !cached.some(path=>path.startsWith('/api')))
  await click('Home')
  await page.context().setOffline(true)
  await page.reload({waitUntil:'domcontentloaded'})
  await desktop.button('Quick play Sky Stack').waitFor()
  await click('Quick play Sky Stack')
  await page.locator('.field').waitFor()
  await page.context().setOffline(false)
  console.log('Local HTTPS: accounts, restart persistence, mobile sync, Home, Play, Wallet, profiles, follows, likes, comments, chat, squads and offline practice passed.')
} finally {
  await browser?.close()
  edge.close()
  await stop()
  data.remove()
}
