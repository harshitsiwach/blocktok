import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { MAX_COMMENT, type SocialFeed } from '../shared/api.ts'
import { fixture } from './fixture.ts'

const game = { game: 'stack', name: 'Sky', title: 'Cloud Nine', layout: { setting: 12, pattern: [1,0,2,1,1,3,2,0] } }

test('a new guest can react and play concurrently without splitting ownership', async t => {
  const { player, advance } = await fixture(t)
  const guest = player()
  assert.equal(await guest('account'),null)
  const [run] = await Promise.all([
    guest('start',{ game: 'stack' }),
    guest('games/stack/like',{ liked: true }),
    guest('games/stack/comments',{ name: 'Pilot', body: 'Going for 30!' }),
  ])
  advance(60_000)
  await guest('finish',{ id: run.id, tape: [[67,1]], name: 'Pilot' })
  const { reactions } = await guest('games/stack/comments')
  assert.equal(reactions.liked,true)
  assert.equal(reactions.latest.mine,true)
})

test('game reactions belong to one pilot across registration and devices, not to a browser login', async t => {
  const { player, now } = await fixture(t)
  const desktop = player(), phone = player()
  const path = 'games/nova'
  for (let i=0; i<2; i++) {
    assert.equal((await desktop(`${path}/like`,{ liked: true })).likes,1)
  }
  const guest = await desktop(`${path}/comments`,{ name: 'Jet', body: ' First run! ', handle: 'someone' })
  const { id } = guest.items[0]
  assert.deepEqual(guest.items,[{ id, name: 'Jet', color: 0, body: 'First run!', created: now(), mine: true }])
  const visitor = await phone(`${path}/comments`)
  assert.equal(visitor.reactions.liked,false)
  assert.equal(visitor.reactions.latest.mine,false)
  await phone(`${path}/comments/${id}/delete`,{},403)
  await phone(`${path}/like`,{ liked: true })
  const login = { handle: 'jet', password: randomUUID() }
  await desktop('account/register',{ ...login, name: 'Jetpack' })
  await phone('account/login',login)
  const stats = await phone(`${path}/like`,{ liked: false })
  assert.equal(stats.likes,1)
  assert.equal(stats.latest.handle,'jet')
  assert.equal(stats.latest.name,'Jetpack')
  assert.equal(stats.latest.mine,true)
  assert.deepEqual((await phone('account')).progress.favorites,[])
  await desktop('games/reef/comments',{ name: 'Impostor', body: 'Reef' })
  await phone(`games/reef/comments/${id}/delete`,{},403)
  assert.equal((await phone(`${path}/comments/${id}/delete`,{})).reactions.latest,null)
  await phone('account/logout',{})
  assert.equal((await phone(`${path}/comments`)).reactions.liked,true)
  assert.equal((await phone('games/reef/comments')).items[0].name,'Jetpack')
})

test('Home and Following only surface public releases and verified player highlights', async t => {
  const { player, advance } = await fixture(t)
  const creator = player(), fan = player(), guest = player()
  await creator('account/register',{ name: 'Mia', handle: 'mia', password: randomUUID() })
  await fan('account/register',{ name: 'Sky', handle: 'sky', password: randomUUID() })
  const { code } = await creator('remixes',game)
  const { id } = await creator('start',{ game: 'stack' })
  advance(60_000)
  await creator('finish',{ id, tape: [[67,1]], name: 'Guest' })
  await guest('feed?scope=following',undefined,401)
  await guest(`games/${code}/like`,{ liked: true })
  await guest(`games/${code}/comments`,{ name: 'Sam', body: 'So close!' })
  const feed: SocialFeed = await guest('feed')
  assert.equal(feed.originals.length,5)
  const sky = feed.originals.find(g => g.game === 'stack')!
  assert.equal(sky.highlight?.handle,'mia')
  assert.equal(sky.highlight?.score,150)
  assert.equal(sky.reactions.likes,0)
  assert.equal(sky.reactions.comments,0)
  assert.equal(feed.releases[0].reactions.likes,1)
  assert.equal(feed.releases[0].reactions.latest?.body,'So close!')
  assert.deepEqual(await fan('feed?scope=following'),{ originals: [], releases: [], more: false })
  await fan('players/mia/follow',{ following: true })
  const following: SocialFeed = await fan('feed?scope=following')
  assert.deepEqual(following.originals,[sky])
  assert.equal(following.releases[0].reactions.liked,false)
  assert.equal(following.releases[0].remix.code,code)
  await creator(`remixes/${code}/visibility`,{ listed: false })
  assert.deepEqual((await fan('feed?scope=following')).releases,[])
  assert.deepEqual((await guest('feed')).releases,[])
  await guest(`games/${code}/comments`,undefined,404)
  await guest(`games/${code}/like`,{ liked: false },404)
  await creator(`remixes/${code}/visibility`,{ listed: true })
  assert.equal((await guest(`games/${code}/comments`)).reactions.comments,1)
})

test('discussions validate game targets, comment length and stable pagination', async t => {
  const { player } = await fixture(t)
  const send = player(), path = 'games/reef/comments'
  await send('games/missing/like',{ liked: true },404)
  await send('games/reef/like',{ liked: 'false' },400)
  await send(`${path}?before=-1`,undefined,400)
  for (const body of ['  ', 'a'.repeat(MAX_COMMENT+1), 23]) await send(path,{ body, name: 'Jet' },400)
  await send(path,{ name: 'Jet', body: 'a'.repeat(MAX_COMMENT) })
  await send(path,{ name: 'Jet', body: 'Next!' })
  const latest = await send(path)
  const older = await send(`${path}?before=${latest.items[0].id}`)
  assert.equal(older.items.length,1)
  assert.equal(older.items[0].body.length,MAX_COMMENT)
  assert.equal(older.reactions.comments,2)
})
