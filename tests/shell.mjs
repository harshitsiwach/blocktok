// A newcomer's first visit, then everything a signed-in player does, on a computer and a phone. The app, the server and Privy's own
// sign-in code are the real ones. Only Privy's servers and Solana are stand-ins. Built into a temporary folder, never into dist.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { Keypair } from '@solana/web3.js'
import bs58 from 'bs58'
import { chromium } from 'playwright-core'
import { fakeChain } from './fakeChain.ts'
import { access, signIn } from './privy.mjs'
import { openSite } from './site.mjs'

const site = await openSite({ ...access, chain: fakeChain().chain }), { base } = site, key = () => Keypair.generate().publicKey.toBase58(), blockhash = key(), to = key(), signature = bs58.encode(randomBytes(64))
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const plain = { getBlockHeight: 1, getMinimumBalanceForRentExemption: 890880, sendTransaction: signature }, wrapped = {
  getBalance: 1e9, getLatestBlockhash: { blockhash, lastValidBlockHeight: 100 }, getAccountInfo: null, getFeeForMessage: 5000, simulateTransaction: { err: null, logs: [], accounts: null, unitsConsumed: 150, returnData: null },
  getSignatureStatuses: [{ slot: 1, confirmations: 1, err: null, confirmationStatus: 'confirmed' }],
}
const solana = method => method in plain ? plain[method] : { context: { slot: 1 }, value: wrapped[method] ?? null }

const opened = []
async function open(name, mobile, enter) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 850 }, isMobile: mobile, hasTouch: mobile }), me = enter ? await enter(context) : {}, page = await context.newPage(), errors = []
  page.setDefaultTimeout(15_000)
  page.on('pageerror', e => errors.push(e.message))
  opened.push(page)
  page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400 && r.status() !== 401) errors.push(`${r.status()} ${r.url()}`) })
  const button = label => page.getByRole('button', { name: label, exact: typeof label === 'string' })
  return {
    ...me, context, page, errors, button, privy: page.locator('#privy-modal-content'), click: label => mobile ? button(label).first().tap() : button(label).first().click(),
    shot: async label => {
      await page.waitForTimeout(250)
      const wide = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.bt,.page-scroll,.page,.landing,.sheet-dialog,.mk-guide,.mk-ask')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName))
      assert.deepEqual(wide, [], `${label} fits`)
      await page.screenshot({ path: `.preview/shell-${label}${mobile ? '-phone' : ''}.png` })
    },
  }
}

// Nobody has to log in to look around, play, or build a game.
async function newcomer(mobile) {
  const v = await open('guest', mobile), { page, click, button, shot } = v
  await page.goto(base)
  await page.getByRole('heading', { name: 'Games made by people like you.' }).waitFor()
  assert.equal(await page.evaluate(() => performance.getEntriesByType('resource').some(r => /Session-/.test(r.name))), false, 'sign-in code is only fetched when someone wants it')
  await shot('landing')
  await click(/^Watch how it works/)
  await page.waitForFunction(() => { const film = document.querySelector('.film video'); return film.currentTime > .3 && !film.paused && film.videoWidth > 0 })
  await shot('film')
  await click('Play now')
  await page.locator('.mk-hud').waitFor()
  await page.keyboard.press('p')
  await button('Resume').waitFor()
  await click(/^(Back|Close)/)
  await click('Look around')
  await page.locator('.intro').waitFor()
  for (const title of ['Swipe, tap, play', 'Make your own']) { await page.getByRole('heading', { name: title }).waitFor(); await click('Next') }
  await click('Skip')
  await page.locator('.reel.on').waitFor()
  await page.reload()
  await page.locator('.reel.on').waitFor()
  assert.deepEqual([await page.locator('.intro').count(), await page.locator('.landing').count()], [0, 0], 'the introduction shows once')

  // Four questions make a game that already plays.
  await click('Create')
  await click('Make my first game')
  await click(/^Kart race/)
  await click('dragon')
  await click('Next')
  await click('Candy')
  await click('Next')
  await page.getByLabel('Name your game').fill('Sugar Rally')
  await shot('guide')
  await click('Create and play')
  await page.locator('.mk-hud').waitFor()
  await click('Pause')
  await click('Back to editor')
  assert.equal(await page.getByLabel('Game title').inputValue(), 'Sugar Rally')
  await click('Publish')
  await button('Log in and publish').waitFor()

  // Anything that needs an account opens Privy's real window on top, and closing it loses nothing.
  await page.keyboard.press('Escape')
  await click('Back to my games')
  await click('Games')
  await page.locator('.reel.on').getByRole('button', { name: 'Like', exact: true }).click()
  await v.privy.getByPlaceholder('your@email.com').waitFor()
  await page.waitForTimeout(400)
  await shot('sign-in')
  await v.privy.getByRole('button', { name: /close/i }).first().click()
  await v.privy.waitFor({ state: 'detached' })
  await click('Profile')
  await button('Log in or sign up').first().waitFor()
  assert.deepEqual(v.errors.filter(e => !/Failed to fetch|ERR_/.test(e)), [])
  await v.context.close()
}

async function member(mobile) {
  const v = await open('pilot', mobile, context => signIn(context, { name: mobile ? 'mina' : 'pilot', solana })), { page, click, button, shot, privy, address } = v, width = mobile ? 390 : 1366
  await v.context.addInitScript(() => localStorage.setItem('blocktok:met', '1'))
  await page.goto(`${base}#profile`)
  await page.locator('.balance strong').filter({ hasText: '1 SOL' }).waitFor()
  await shot('wallet')
  await click('Receive')
  assert.equal(await page.locator('code').innerText(), address)
  await page.locator('.qr svg').waitFor()
  await click('Close transfer')
  await click('Send')
  await page.getByLabel('Recipient address').fill(to)
  await page.getByLabel('Amount in SOL').fill('0.01')
  await click('Review transfer')
  await button('Confirm and send').waitFor()
  assert.equal(v.asked.transactions, 0)
  await click('Confirm and send')
  await privy.getByRole('button', { name: 'Approve', exact: true }).click()
  await privy.getByText('Transaction complete!').waitFor()
  await privy.getByRole('button', { name: 'Close', exact: true }).last().click()
  await page.getByText('Transfer confirmed').waitFor()
  assert.equal(v.asked.transactions, 1)
  await click('Close transfer')

  // The feed: move between games, like, comment. One signature covers it all.
  await click('Games')
  const slide = page.locator('.reel.on'), on = name => mobile ? slide.getByRole('button', { name, exact: true }).tap() : slide.getByRole('button', { name, exact: true }).click()
  await slide.getByRole('heading', { name: 'Rift Strike' }).waitFor()
  await shot('games')
  if (mobile) await page.locator('.reels').evaluate(el => el.scrollBy({ top: el.clientHeight, behavior: 'instant' }))
  else await click('Next game')
  await page.waitForFunction(() => { const title = document.querySelector('.reel.on h1')?.textContent; return title && title !== 'Rift Strike' })
  await on('Like')
  await privy.getByRole('button', { name: 'Sign and continue', exact: true }).click()
  await slide.getByRole('button', { name: 'Unlike' }).waitFor()
  await page.waitForFunction(() => !document.getElementById('privy-modal-content'))
  await page.waitForTimeout(400)
  await on('Comments')
  await page.getByLabel('Add a comment').fill(`Great game ${width}`)
  await click('Send comment')
  await page.locator('.comment-list').getByText(`Great game ${width}`).waitFor()
  await shot('comments')
  await click('Close comments')

  // Make a game from a template: change it, give it a second level and a combo, test it, publish it.
  await click('Create')
  await page.locator('.mk-starters button').filter({ hasText: 'Jump & run' }).click()
  const title = `Fox Trot ${width}`
  await page.getByLabel('Game title').fill(title)
  const field = await page.locator('.mk-field > canvas').boundingBox()
  await click('Bricks')
  if (mobile) await page.touchscreen.tap(field.x + field.width * .6, field.y + field.height * .4)
  else await page.mouse.click(field.x + field.width * .6, field.y + field.height * .4)
  await page.waitForFunction(() => !document.querySelector('[aria-label=Undo]').disabled)
  await click('Add a level')
  await page.getByLabel('World for this level').selectOption('lava')
  await shot('levels')
  await click('Hero')
  await click(/^3D/)
  await click('Look')
  await click(/^Pixel/)
  await click('Characters')
  await click('Add a character')
  await click('Hunter')
  await click('Place it in the level')
  await click('Rules')
  await page.getByRole('switch', { name: /Combos/ }).click()
  await click('Welcome message')
  await click('Test')
  await page.getByRole('button', { name: /^(Test|Play)/ }).last().click().catch(() => {})
  await page.locator('.mk-hud').waitFor()
  await click('Pause')
  await click('Back to editor')
  await click('Publish')
  await page.locator('.mk-dialog .mk-go').click()
  await page.getByText(`${title} is live!`).waitFor()
  await shot('published')
  await click('See it in Games')
  await slide.getByRole('heading', { name: title }).waitFor()
  await slide.getByText('by you').waitFor()
  await on('Remix')
  assert.equal(await page.getByLabel('Game title').inputValue(), `${title} remix`)
  await click('Back to my games')
  await click('Explore')
  await page.getByLabel('Search games').fill(`trot ${width}`)
  await button(`Play ${title}`).first().waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.explore .game-grid')[0]?.children.length === 1)
  await shot('explore')
  await button(`Play ${title}`).first().click()
  await page.locator('.mk-hud').waitFor()
  await click('Pause')
  await click('Back to games')

  // Sharing: the game's own page, for people who have never heard of BlockTok.
  await v.context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await click('Profile')
  await page.locator('.mine').getByRole('button', { name: 'Share' }).first().click()
  await shot('share')
  const places = await page.locator('.share-places a').evaluateAll(all => all.map(a => new URL(a.href).hostname))
  assert.deepEqual(places, ['x.com', 'www.reddit.com', 't.me', 'wa.me'])
  await page.locator('.share-line').first().click()
  const link = await page.evaluate(() => navigator.clipboard.readText()), id = link.match(/^https:\/\/blocktok\.example\/play\/(\d+)$/)?.[1]
  assert.ok(id, link)
  await click('Close')

  await click('Posts')
  const text = `My idea ${width}`
  await page.getByLabel('Post text').fill(text)
  await click('Post')
  await page.getByText(text).waitFor()
  const first = page.locator('.post-card').first()
  await first.getByLabel('Like', { exact: true }).click()
  await first.getByLabel('Unlike').waitFor()
  await first.getByLabel('Copy post link').click()
  await page.getByText('Link copied').waitFor()
  const post = await page.evaluate(() => navigator.clipboard.readText())
  await click('Random')
  await click('Profile')
  await page.getByText(text).waitFor()
  await shot('profile')
  await page.goto(post)
  await page.getByText('All posts').waitFor()
  await page.getByText(text).waitFor()
  await stranger(id, title, mobile)
  await click('Profile')
  await click(`Delete ${title}`)
  await click('Delete forever')
  await page.waitForFunction(() => !document.querySelector('.mine .game-card'))

  // Every built-in game opens, runs, pauses and returns.
  await click('Explore')
  for (const name of ['Rift Strike', 'Powder Rush', 'Blade Frenzy', 'Sky Stack', 'Reef Pop', 'Beat Flux', 'Hoop Heat', 'Nova Rush', 'Dune Derby', 'Crypt Breakout', 'Midnight Skate', 'Goblin Toss', 'Dragon Drop', 'Temple Dash']) {
    await button(`Play ${name}`).first().click()
    // The three richer games show their controls before the first round.
    if (['Rift Strike', 'Powder Rush', 'Blade Frenzy'].includes(name)) await click('Play')
    const stuck = step => async e => { await page.screenshot({ path: '.preview/stuck.png' }); throw Error(`${name} did not ${step}: ${e.message}`) }
    await button('Pause').waitFor().catch(stuck('start'))
    await page.waitForTimeout(700)
    await page.keyboard.press('p')
    await button('Resume').waitFor().catch(stuck('pause'))
    await click('Back to games')
    await button(`Play ${name}`).first().waitFor()
  }
  await click('Profile')
  await click('Log out')
  await button('Log in or sign up').first().waitFor()
  assert.equal(v.asked.messages, 1, 'one signature for the whole visit')
  assert.deepEqual(v.errors, [])
  await v.context.close()
}

// Someone who got the link: the page is the game. Inside another site it is only the game.
async function stranger(id, title, mobile) {
  const v = await open('stranger', mobile), { page, click, button, shot } = v
  await page.goto(`${base}play/${id}`)
  await page.getByRole('heading', { name: title }).waitFor()
  await shot('play')
  await click(`Play ${title}`)
  await page.locator('.mk-hud').waitFor()
  await page.waitForTimeout(500)
  await click('Pause')
  await click(/^Close|^Back/)
  await button(`Play ${title}`).waitFor()
  // Installed on a home screen it keeps working without a connection.
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await button(`Play ${title}`).waitFor()
  await page.waitForTimeout(800)
  await v.context.setOffline(true)
  await page.reload()
  await click(`Play ${title}`)
  await page.locator('.mk-hud').waitFor()
  await v.context.setOffline(false)
  // As strict as the frames social sites use: no storage, no pop-ups, no access to the page around it.
  await page.setContent(`<body style="margin:0"><iframe src="${base}embed/${id}" sandbox="allow-scripts" style="width:100%;height:480px;border:0"></iframe></body>`)
  const frame = page.frameLocator('iframe')
  await frame.getByRole('button', { name: `Play ${title}` }).click()
  await frame.locator('.mk-hud').waitFor()
  assert.equal(await frame.getByText(/log in|wallet/i).count(), 0, 'a framed game never asks for a wallet')
  await v.context.close()
}

try {
  for (const mobile of [false, true]) {
    await newcomer(mobile)
    console.log(`${mobile ? 'Mobile' : 'Desktop'}: landing, introduction, guest play, guided first game and the real sign-in window passed`)
    await member(mobile)
    console.log(`${mobile ? 'Mobile' : 'Desktop'}: wallet, feed, maker with levels, publishing, sharing, framed play, posts, 14 games and logout passed`)
  }
} catch (e) {
  // The last thing on screen explains most failures.
  for (const [i, page] of opened.filter(p => !p.isClosed()).entries()) await page.screenshot({ path: `.preview/shell-failed${i || ''}.png` }).catch(() => {})
  throw e
} finally { await browser.close(); await site.close() }
