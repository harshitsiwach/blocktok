import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import test, { type TestContext } from 'node:test'
import express from 'express'
import { creationsRouter, localCreations } from '../server/creations.ts'
import { starterOf } from '../shared/maker/starters.ts'

const wallet = (letter: string) => letter.repeat(44)
async function site(t: TestContext) {
  const db = new DatabaseSync(':memory:')
  const app = express().use('/api/creations', creationsRouter(localCreations(db), async token => token ? wallet(token) : undefined))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); db.close() })
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/creations`
  return async (who: string, path = '', method = 'GET', body?: object, status = 200) => {
    const res = await fetch(url + path, { method, headers: { ...(who ? { authorization: `Bearer ${who}` } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    const data = await res.json()
    assert.equal(res.status, status, `${method} ${path}: ${JSON.stringify(data).slice(0, 200)}`)
    return data
  }
}
const game = (title = 'Sky Fox') => ({ ...starterOf('jump')!.make(4), title })

test('anyone can browse published games, but publishing and reacting need a verified wallet', async t => {
  const call = await site(t)
  await call('', '', 'POST', { doc: game() }, 401)
  const [made] = (await call('A', '', 'POST', { doc: game() }, 201)).items
  assert.equal(made.title, 'Sky Fox')
  assert.equal(made.mine, true)
  const [seen] = (await call('')).items
  assert.equal(seen.author, 'AAAAAA…AAAAA')
  assert.ok(!JSON.stringify(seen).includes(wallet('A')), 'full wallet addresses stay on the server')
  assert.equal(seen.mine, false)
  assert.deepEqual(seen.doc, game())
  await call('', `/${made.id}/like`, 'PUT', undefined, 401)
  // A creator's own page is public, so it opens before any signature. It just cannot say what the viewer liked.
  await call('', '?feed=mine', 'GET', undefined, 400)
  assert.equal((await call('B', '?feed=mine')).items.length, 0)
  assert.equal((await call('A', '?feed=mine')).items.length, 1)
})

test('only valid, winnable-by-design games are stored, exactly as the reader understood them', async t => {
  const call = await site(t), doc = game()
  for (const bad of [null, {}, { ...doc, map: 'x' }, { ...doc, title: '' }, { ...doc, hero: { ...doc.hero, art: '../../etc' } }, { ...doc, things: [] }, { ...doc, look: { ...doc.look, ground: 'url(x)' } }]) await call('A', '', 'POST', { doc: bad }, 400)
  assert.match((await call('A', '', 'POST', { doc: { ...doc, places: [] } }, 400)).error, /finish/i)
})

test('hearts, players and comments count people once; owners alone can delete', async t => {
  const call = await site(t), { id } = (await call('A', '', 'POST', { doc: game() }, 201)).items[0]
  for (const who of ['B', 'B', 'C']) await call(who, `/${id}/like`, 'PUT')
  for (const who of ['B', 'B', 'D']) await call(who, `/${id}/play`, 'POST', {})
  const stats = (await call('B', `/${id}/like`, 'DELETE')).items[0]
  assert.deepEqual(stats, { target: String(id), likes: 1, liked: false, players: 2, comments: 0 })
  await call('B', `/${id}/comments`, 'POST', { text: '  ' }, 400)
  await call('B', `/${id}/comments`, 'POST', { text: 'x'.repeat(281) }, 400)
  await call('B', `/${id}/comments`, 'POST', { text: 'So good\u202e!' }, 201)
  const [comment] = (await call('C', `/${id}/comments`)).items
  assert.equal(comment.body, 'So good !')
  assert.equal(comment.mine, false)
  await call('C', `/${id}/comments/${comment.id}`, 'DELETE', undefined, 403)
  assert.equal((await call('B', `/${id}/comments/${comment.id}`, 'DELETE')).items[0].comments, 0)
  await call('B', `/${id}`, 'PUT', { doc: game('Stolen') }, 403)
  assert.equal((await call('A', `/${id}`, 'PUT', { doc: game('Sky Fox 2') })).items[0].title, 'Sky Fox 2')
  await call('A', `/${id}`, 'PUT', { doc: { ...game(), map: '' } }, 400)
  await call('B', `/${id}`, 'DELETE', undefined, 403)
  await call('A', `/${id}`, 'DELETE')
  await call('A', `/${id}`, 'GET', undefined, 404)
  await call('B', `/${id}/like`, 'PUT', undefined, 404)
})

test('remixes credit their source, top follows hearts, search matches titles and reported games leave the feed', async t => {
  const call = await site(t), first = (await call('A', '', 'POST', { doc: game('Lava Llama') }, 201)).items[0]
  const second = (await call('B', '', 'POST', { doc: game('Llama 2'), parent: first.id }, 201)).items[0]
  assert.deepEqual(second.remix, { id: first.id, title: 'Lava Llama' })
  await call('C', `/${first.id}/like`, 'PUT')
  const titles = async (path: string) => (await call('', path)).items.map((g: { title: string }) => g.title)
  assert.deepEqual(await titles(''), ['Llama 2', 'Lava Llama'])
  assert.deepEqual(await titles('?feed=top'), ['Lava Llama', 'Llama 2'])
  assert.deepEqual(await titles('?q=lava'), ['Lava Llama'])
  for (const who of ['C', 'D', 'E', 'F', 'G']) await call(who, `/${second.id}/report`, 'POST', {})
  assert.deepEqual(await titles(''), ['Lava Llama'])
  assert.equal((await call('', `/${second.id}`)).items[0].title, 'Llama 2')
})

test('built-in games share the same hearts and comments', async t => {
  const call = await site(t)
  await call('A', '/strike/like', 'PUT')
  await call('A', '/nova/comments', 'POST', { text: 'Classic' }, 201)
  await call('A', '/doom/like', 'PUT', undefined, 404)
  const { items } = await call('A', '/stats?ids=strike,nova,doom')
  assert.deepEqual(items.map((s: { target: string; likes: number; comments: number }) => [s.target, s.likes, s.comments]), [['strike', 1, 0], ['nova', 0, 1]])
})
