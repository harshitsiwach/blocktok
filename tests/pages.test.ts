import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import express from 'express'
import { localCreations } from '../server/creations.ts'
import { mount } from '../server/site.ts'
import { starterOf } from '../shared/maker/starters.ts'
import { originals } from '../shared/official.ts'

async function site(t: TestContext, more: object = {}) {
  const games = localCreations(new DatabaseSync(':memory:')), app = express(), all = mount(app, { creations: games, secret: 's'.repeat(40), origin: 'https://blocktok.example', html: async file => readFileSync(`client/${file}`, 'utf8'), walletLogin: async () => true, xPlayer: false, telegram: '', ...more }), server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => { server.closeAllConnections(); server.close(); await all.close() })
  const { port } = server.address() as { port: number }, get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`)
  const publish = async (title: string, about = 'Reach the flag') => Number((await games({ action: 'publish', actor: 'A'.repeat(44), target: '', content: title, doc: JSON.stringify({ ...starterOf('jump')!.make(3), title, about }), parent: null, page: 0 }))[0].id)
  return { get, publish }
}
const meta = (page: string, name: string) => page.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1]

test('every game has a page of its own that says what it is before any code runs', async t => {
  const { get, publish } = await site(t), id = await publish('Fox Trot'), res = await get(`/play/${id}`), page = await res.text()
  assert.equal(res.status, 200)
  assert.deepEqual(['og:title', 'og:description', 'og:url', 'og:image', 'twitter:card', 'description', 'blocktok-mode', 'blocktok-wallet-login'].map(n => meta(page, n)), ['Fox Trot', 'Reach the flag', `https://blocktok.example/play/${id}`, `https://blocktok.example/cover/${id}.png`, 'summary_large_image', 'Reach the flag', 'play', 'on'])
  assert.match(page, /<title>Fox Trot \| BlockTok<\/title>/)
  assert.equal(JSON.parse(page.match(/<script type="application\/json" id="game">(.*?)<\/script>/s)![1]).doc.title, 'Fox Trot')
  // Installable: its own name, icon and start page, and never the whole of BlockTok.
  assert.match(page, new RegExp(`<link rel="manifest" href="/play/${id}/app.webmanifest"/>`))
  const app = await (await get(`/play/${id}/app.webmanifest`)).json()
  assert.deepEqual([app.name, app.start_url, app.scope, app.display], ['Fox Trot', `/play/${id}?app=1`, `/play/${id}`, 'fullscreen'])
  for (const { src, sizes } of app.icons.filter((i: { purpose: string }) => i.purpose === 'any')) {
    const icon = await get(src), png = Buffer.from(await icon.arrayBuffer())
    assert.deepEqual([icon.headers.get('content-type'), `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`], ['image/png', sizes])
  }
  const cover = Buffer.from(await (await get(`/cover/${id}.png`)).arrayBuffer())
  assert.deepEqual([cover.readUInt32BE(16), cover.readUInt32BE(20)], [1200, 630])
  for (const game of originals) assert.equal((await get(`/play/${game}`)).status, 200, game)
  for (const bad of ['999', 'nope', '0', '__proto__', '1e3', '%3Cscript%3E']) assert.equal((await get(`/play/${bad}`)).status, 404, bad)
  assert.equal((await get('/cover/999.png')).status, 404)
  assert.equal((await get('/play/999/app.webmanifest')).status, 404)
})

test('a title can never become part of the page', async t => {
  const { get, publish } = await site(t), title = '</script><script>x=1//', about = '"><img src=x onerror=alert(1)> $& $` \u2028', id = await publish(title, about)
  for (const path of ['play', 'embed']) {
    const page = await (await get(`/${path}/${id}`)).text()
    assert.ok(!page.includes('<script>x=1') && !page.includes('<img src=x'), path)
    assert.equal(JSON.parse(page.match(/<script type="application\/json" id="game">(.*?)<\/script>/s)![1]).title, title)
    assert.equal(page.match(/<\/head>/g)!.length, 1)
  }
  assert.equal((await (await get(`/play/${id}/app.webmanifest`)).json()).name, title)
})

test('framed pages can be put anywhere, and never offer a wallet', async t => {
  const { get, publish } = await site(t), id = await publish('Fox Trot'), embed = await get(`/embed/${id}`), page = await embed.text()
  assert.match(embed.headers.get('content-security-policy')!, /frame-ancestors \*/)
  assert.equal(meta(page, 'blocktok-mode'), 'embed')
  const telegram = await get('/tg')
  assert.match(telegram.headers.get('content-security-policy')!, /frame-ancestors https:\/\/web\.telegram\.org/)
  assert.equal(meta(await telegram.text(), 'blocktok-mode'), 'telegram')
  assert.equal((await get(`/play/${id}`)).headers.get('content-security-policy'), null)
  assert.equal(meta(page, 'twitter:player'), undefined)
  const x = await site(t, { xPlayer: true }), other = await x.publish('Fox Trot'), card = await (await x.get(`/play/${other}`)).text()
  assert.deepEqual([meta(card, 'twitter:card'), meta(card, 'twitter:player')], ['player', `https://blocktok.example/embed/${other}`])
})
