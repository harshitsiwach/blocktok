// The production build with the headers it is hosted with. Everything people do has to work inside that content security policy.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright-core'
import { installWallet, signIn } from './privy.mjs'

const server = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, HOST: '127.0.0.1', PORT: '0', FLY_APP_NAME: 'preview', SUPABASE_URL: '', SUPABASE_SECRET_KEY: '' }, stdio: ['ignore', 'pipe', 'inherit'] })
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
try {
  let base = ''
  for await (const line of createInterface({ input: server.stdout })) if (line.startsWith('BlockTok: ')) { base = line.split(' ')[1]; break }
  assert.ok(base, 'the server started')
  const proxied = { 'Fly-Client-IP': '127.0.0.1', 'X-Forwarded-Proto': 'https' }, headers = { ...proxied, 'Content-Type': 'application/json' }, get = (path, method = 'GET') => fetch(base + path, { headers, method })
  assert.equal((await fetch(base)).status, 400, 'nothing is served without HTTPS')
  const index = await get('/')
  assert.match(index.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  for (const url of ['account', 'account/register', 'account/login', 'start', 'finish', 'rewards', 'challenge', 'claim', 'club', 'network', 'feed']) for (const method of ['GET', 'POST']) assert.equal((await get(`/api/${url}`, method)).status, 404, url)
  // Without Supabase the social features say so instead of failing, and the arcade itself still works.
  for (const url of ['creations', 'coins', 'items?game=1']) assert.equal((await get(`/api/${url}`)).status, 503)
  for (const path of ['stickers/fox.webp', 'arcade/made-jump.webp', 'cover/made-jump.png', 'play/made-boss/icon-192.png', 'play/made-boss/app.webmanifest', 'play-sw.js']) assert.equal((await get(`/${path}`)).status, 200, path)
  assert.match((await get('/embed/made-boss')).headers.get('content-security-policy'), /script-src 'self'.*frame-ancestors \*/)

  const context = await browser.newContext({ viewport: { width: 1280, height: 820 } }), refused = []
  await signIn(context, { name: 'gate', solana: method => method === 'getBalance' ? { context: { slot: 1 }, value: 1e9 } : null })
  await installWallet(context)
  await context.addInitScript(() => localStorage.setItem('blocktok:met', '1'))
  await context.route(url => url.origin === base, route => route.continue({ headers: { ...route.request().headers(), ...proxied } }))
  const page = await context.newPage()
  page.setDefaultTimeout(20_000)
  page.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) refused.push(m.text().slice(0, 300)) })
  await page.goto(`${base}/#welcome`)
  await page.getByRole('heading', { name: 'Games made by people like you.' }).waitFor()
  await page.goto(`${base}/#profile`)
  await page.locator('.which').click()
  await page.getByRole('button', { name: 'Connect another wallet' }).click()
  await page.locator('#privy-modal-content').getByRole('button', { name: /Phantom/ }).first().click()
  await page.locator('.which').filter({ hasText: 'Phantom' }).waitFor()
  for (const [path, name] of [['play/strike', 'Rift Strike'], ['play/made-kart', 'Dune Derby'], ['embed/made-jump', 'Forest Dash']]) {
    await page.goto(`${base}/${path}`)
    await page.getByRole('button', { name: `Play ${name}` }).click()
    await page.locator('.mk-hud, .mk-card.start').first().waitFor()
    await page.waitForTimeout(700)
  }
  assert.deepEqual(refused, [])
  console.log('Production build, headers, previews, an outside wallet and games all work inside the content security policy. Old guest, reward and treasury endpoints are gone.')
} finally { server.kill(); await browser.close() }
