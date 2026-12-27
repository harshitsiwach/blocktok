// Tokens, items and outside wallets with the real Privy SDK. Solana itself is a stand-in, so nothing leaves this computer.
import assert from 'node:assert/strict'
import { Keypair } from '@solana/web3.js'
import { chromium } from 'playwright-core'
import { fakeChain, solana as paper } from './fakeChain.ts'
import { access, installWallet, signIn } from './privy.mjs'
import { openSite } from './site.mjs'

const { chain, paid } = fakeChain(paper), site = await openSite({ ...access, chain }), { base, db } = site, blockhash = Keypair.generate().publicKey.toBase58()
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] })
const solana = method => method === 'getBalance' ? { context: { slot: 1 }, value: 1e9 } : method === 'getLatestBlockhash' ? { context: { slot: 1 }, value: { blockhash, lastValidBlockHeight: 100 } } : method === 'getFeeForMessage' ? { context: { slot: 1 }, value: 5000 } : { context: { slot: 1 }, value: null }

async function person(name, mobile, phantom) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 850 }, isMobile: mobile, hasTouch: mobile }), me = await signIn(context, { name, solana }), outside = phantom && await installWallet(context), page = await context.newPage(), errors = []
  await context.addInitScript(() => { localStorage.setItem('blocktok:met', '1'); localStorage.setItem('blocktok:inside', '1') })
  page.setDefaultTimeout(20_000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.url().startsWith(base) && r.status() >= 400 && r.status() !== 401) errors.push(`${r.status()} ${r.url()}`) })
  const privy = page.locator('#privy-modal-content')
  // A window that opens underneath one of ours looks fine to a script and is useless to a person. Check what is really on top.
  const press = async label => {
    const button = privy.getByRole('button', { name: label, exact: true }).last()
    await button.waitFor()
    await page.waitForTimeout(350)
    assert.ok(await privy.evaluate(el => { const { x, y, width, height } = el.getBoundingClientRect(), top = document.elementFromPoint(x + width / 2, y + height / 2); return el.contains(top) }), `Privy's "${label}" window is reachable`)
    await button.click()
  }
  return {
    ...me, outside, page, privy, errors, press, click: name => page.getByRole('button', { name, exact: true }).click(), toast: text => page.locator('.toast').filter({ hasText: text }).waitFor({ timeout: 30_000 }),
    approve: async () => { await press('Approve'); await privy.getByText('Approved', { exact: true }).waitFor(); await press('Close'); await page.waitForFunction(() => !document.getElementById('privy-modal-content')) },
    shot: async label => {
      await page.waitForTimeout(300)
      const wide = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.bt,.page-scroll,.page,.coin-card,.sheet-dialog')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName))
      assert.deepEqual(wide, [], `${label} fits`)
      await page.screenshot({ path: `.preview/tokens-${label}${mobile ? '-phone' : ''}.png` })
    },
  }
}

try {
  for (const mobile of [false, true]) {
    const maker = await person(mobile ? 'mia' : 'max', mobile, true), player = await person(mobile ? 'pia' : 'pat', mobile), title = `Flag Run ${mobile ? 2 : 1}`
    db.prepare('INSERT INTO posts(author, body, created) VALUES (?, ?, ?)').run(maker.address, `Hello from ${title}`, new Date().toISOString())

    // The profile shows everything straight away. Looking at your own page needs no signature.
    await maker.page.goto(`${base}#profile`)
    await maker.page.getByText(`Hello from ${title}`).waitFor()
    await maker.page.getByText('You have not published a game yet.').waitFor()
    assert.deepEqual(maker.asked, { messages: 0, transactions: 0 })
    assert.equal(await maker.page.getByRole('alert').count(), 0)

    // Publishing asks once, in a window above our own dialog, and carries on by itself.
    await maker.click('Create')
    await maker.page.locator('.mk-starters button').filter({ hasText: 'Blank side view' }).or(maker.page.getByRole('button', { name: /blank.*side/i })).first().click()
    await maker.page.getByLabel('Game title').fill(title)
    await maker.click('Publish')
    await maker.page.locator('.mk-dialog .mk-go').click()
    await maker.press('Sign and continue')
    await maker.page.getByText(`${title} is live!`).waitFor()

    // Launch a token for it.
    await maker.click('Launch a token for it')
    const launch = maker.page.locator('.coin-launch'), go = launch.getByRole('button', { name: /^Launch [A-Z]/ })
    // One tap would do. Everything can be changed, and the button says what is wrong while it is.
    await go.waitFor()
    await maker.click('Change details')
    await launch.getByLabel('Ticker').fill('USDC')
    await launch.getByRole('button', { name: /well-known token/ }).waitFor()
    const ticker = mobile ? 'RUNB' : 'RUNA'
    await launch.getByLabel('Ticker').fill(ticker)
    await launch.getByLabel('Score for a full reward').fill('1000')
    await go.waitFor()
    await launch.getByLabel('First round each day').selectOption('50')
    await maker.shot('launch')
    await go.click()
    await maker.approve()
    await launch.getByText(`${ticker} is live!`).waitFor()
    await maker.click('See your token')
    await maker.page.getByText('Creators don’t earn from their own game.').waitFor()
    await maker.shot('creator')
    assert.deepEqual(maker.asked, { messages: 1, transactions: 1 })

    // The signature is remembered, and a game with a token can no longer be changed or deleted.
    await maker.page.goto(`${base}#profile`)
    await maker.page.reload()
    await maker.page.locator('.my-coins').getByText('Tokens you launched').waitFor()
    await maker.page.locator('.mine .coin-tool').first().waitFor()
    assert.equal(await maker.page.getByRole('button', { name: `Delete ${title}` }).count(), 0)
    await maker.page.goto(`${base}#games`)
    await maker.page.locator('.reel.on').getByRole('button', { name: 'Like', exact: true }).click()
    await maker.page.locator('.reel.on').getByRole('button', { name: 'Unlike' }).waitFor()
    assert.equal(maker.asked.messages, 1)

    // She connects a wallet of her own and sells something in the game. The money goes there, and Privy's wallet is not asked again.
    await maker.page.goto(`${base}#profile`)
    await maker.page.locator('.which').click()
    await maker.click('Connect another wallet')
    await maker.privy.getByRole('button', { name: /Phantom/ }).first().click()
    await maker.page.locator('.which').filter({ hasText: 'Phantom' }).waitFor()
    await maker.page.waitForFunction(() => !document.getElementById('privy-modal-content'))
    await maker.page.reload()
    await maker.page.locator('.which').filter({ hasText: 'Phantom' }).waitFor()
    await maker.shot('own-wallet')
    await maker.page.locator('.mine').getByRole('button', { name: 'Sell items' }).first().click()
    await maker.page.getByLabel('Name', { exact: true }).fill('Sky Boots')
    await maker.page.getByRole('button', { name: /^Extra jump/ }).click()
    await maker.shot('item')
    await maker.click('Put it in my shop')
    await maker.toast('Sky Boots is in your shop')
    assert.deepEqual([maker.outside.asked, maker.asked], [{ messages: 1, transactions: 1 }, { messages: 1, transactions: 1 }])

    // Someone else finds the token, plays one round and gets paid for the score the server saw.
    await player.page.goto(`${base}#explore/tokens`)
    await player.page.locator('.coin-row button').filter({ hasText: ticker }).first().click()
    await player.click('See the item')
    await player.page.locator('.shop-list li').getByRole('button', { name: '0.05 SOL' }).click()
    await player.press('Sign and continue')
    await player.approve()
    await player.toast('Sky Boots #1 is yours')
    assert.deepEqual(paid.splice(0), [[maker.outside.address, 50_000_000]])
    await player.shot('bought')
    await player.page.locator('.sheet-dialog').getByRole('button', { name: 'Close', exact: true }).click()
    await player.click('Play to earn')
    await player.page.locator('.earn-chip').waitFor()
    await player.page.keyboard.down('ArrowRight')
    await player.page.locator('.earn-result strong').waitFor({ timeout: 60_000 })
    await player.page.keyboard.up('ArrowRight')
    await player.page.waitForTimeout(1100)
    const [run] = db.prepare('SELECT score, earned, gear FROM coin_runs WHERE actor = ? AND done').all(player.address), shown = Number((await player.page.locator('.mk-total').innerText()).replace(/,/g, ''))
    assert.equal(shown, run.score)
    assert.ok(run.score > 900 && run.earned > 0)
    assert.equal(JSON.parse(run.gear)[0].perk, 'jump', 'the boots were on')
    await player.shot('earned')
    await player.click(`Claim your ${ticker}`)
    await player.click('Claim')
    await player.approve()
    await player.toast('is in your wallet')
    assert.deepEqual(db.prepare('SELECT state, amount FROM coin_claims WHERE actor = ?').all(player.address).map(c => [c.state, c.amount]), [['paid', run.earned]])
    await player.page.locator('.coin-board .me').waitFor()

    // Trading. Closing Privy without approving changes nothing.
    await player.page.getByLabel('Amount in SOL').fill('0.05')
    await player.click(`Buy ${ticker}`)
    await player.privy.getByRole('button', { name: 'Approve' }).waitFor()
    await player.page.waitForTimeout(400)
    await player.privy.getByRole('button', { name: /close/i }).first().click()
    await player.page.getByText('Nothing was signed, so nothing changed.').waitFor()
    await player.click(`Buy ${ticker}`)
    await player.approve()
    await player.toast('You bought about 5')
    await player.shot('trade')

    // The boots go to a friend, and the creator thanks her players with tokens she bought.
    await player.page.goto(`${base}#profile`)
    await player.page.locator('.my-items li').waitFor()
    await player.click('Give Sky Boots away')
    await player.page.getByLabel('Their wallet address').fill(maker.outside.address)
    await player.shot('items')
    await player.click('Give')
    await player.approve()
    await player.toast('on its way')
    await maker.page.goto(`${base}#profile`)
    await maker.page.reload()
    await maker.page.locator('.my-items li').filter({ hasText: 'Sky Boots' }).waitFor()
    await maker.page.locator('.my-coins button').first().click()
    await maker.page.getByLabel('Amount in SOL').fill('0.05')
    await maker.click(`Buy ${ticker}`)
    await maker.toast('You bought about 5')
    await maker.page.getByLabel(`${ticker} to give`).fill('2')
    await maker.page.getByText(/1 player gets 2/).waitFor()
    await maker.shot('reward')
    await maker.click('Send it')
    await maker.toast(`1 player can claim ${ticker} now`)
    await player.page.locator('.my-coins').getByRole('button', { name: 'Claim 2' }).or(player.page.getByRole('button', { name: /^Claim/ })).first().waitFor({ timeout: 1000 }).catch(() => player.page.reload())
    await player.page.getByRole('button', { name: 'Claim 2' }).click()
    await player.approve()
    await player.toast('is in your wallet')
    assert.deepEqual([maker.errors, player.errors], [[], []])
    await maker.page.context().close()
    await player.page.context().close()
    console.log(`${mobile ? 'Mobile' : 'Desktop'}: real Privy signing, token launch, an outside wallet, items, verified earning, claims, trades and rewards passed`)
  }
} finally { await browser.close(); await site.close() }
