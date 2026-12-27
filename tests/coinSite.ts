import assert from 'node:assert/strict'
import { once } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import type { TestContext } from 'node:test'
import express from 'express'
import { localCoins } from '../server/coinStore.ts'
import { localCreations } from '../server/creations.ts'
import { mount } from '../server/site.ts'
import { equip } from '../shared/items.ts'
import type { Creation } from '../shared/maker/doc.ts'
import { pilot } from '../shared/maker/pilot.ts'
import { Journey, Recorder, snap } from '../shared/maker/replay.ts'
import { starterOf } from '../shared/maker/starters.ts'
import { fakeChain } from './fakeChain.ts'

// The whole server on a throwaway port, with a made-up database and a stand-in for Solana.
export const ann = 'A'.repeat(44), bob = 'B'.repeat(44), cat = 'C'.repeat(44), phantom = 'P'.repeat(44)

export const bench = () => {
  const db = new DatabaseSync(':memory:'), games = localCreations(db), store = localCoins(db), base = { target: '', content: '', doc: '{}', parent: null, page: 0 }
  return {
    db, games, store,
    addGame: async (actor: string, content: string, doc = '{}') => Number((await games({ ...base, action: 'publish', actor, content, doc }))[0].id),
    removeGame: (actor: string, id: number) => games({ ...base, action: 'remove', actor, target: String(id) }),
    updateGame: (actor: string, id: number) => games({ ...base, action: 'update', actor, target: String(id), content: 'Fox Trot' }),
    report: (actor: string, id: number) => games({ ...base, action: 'report', actor, target: String(id) }),
  }
}

// A token here is just an address, optionally with the login it belongs to: "ADDRESS/login".
const address = async (token: string) => token.split('/')[0] || undefined
// Plays the way the app does: seed from the server, moves recorded, no score sent.
export function record(doc: Creation, seed: number, longest = 7200) {
  const game = new Journey(doc, seed), tape = new Recorder()
  while (!game.over && tape.ticks < longest) { const input = snap(pilot(game.world)); tape.add(input); game.step(input); game.world.moments.length = 0 }
  return { moves: tape.finish(), ...game.result }
}
export async function site(t: TestContext, change: (doc: Creation) => Creation = doc => doc) {
  const b = bench(), fake = fakeChain(), app = express()
  const all = mount(app, {
    creations: b.games, coins: b.store, chain: fake.chain, secret: 's'.repeat(40), origin: 'https://blocktok.example', patience: 1500, authenticate: address, prove: async (_token, _keys, proof) => proof || undefined, person: async token => `did:${token.split('/')[1] ?? token}`,
    html: async file => `<!doctype html><html><head><title>BlockTok</title><meta name="description" content="x"/><link rel="manifest" href="/m"/><link rel="apple-touch-icon" href="/i"/></head><body>${file}</body></html>`, walletLogin: async () => false, xPlayer: false, telegram: '',
  }), server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => { server.closeAllConnections(); server.close(); await all.close() })
  const { port } = server.address() as { port: number }, base = `http://127.0.0.1:${port}`
  const call = async (actor: string, path: string, body?: object, status = 200, method = body ? 'POST' : 'GET', wallet = '') => {
    const res = await fetch(`${base}${/^\/[tns]\//.test(path) ? path : `/api/${path}`}`, { method, headers: { authorization: actor ? `Bearer ${actor}` : '', 'content-type': 'application/json', ...(wallet ? { 'x-wallet-proof': wallet } : {}) }, body: body && JSON.stringify(body) })
    const text = await res.text()
    assert.equal(res.status, status, `${method} ${path} → ${res.status} ${text.slice(0, 200)}`)
    return JSON.parse(text)
  }
  const doc = change(starterOf('jump')!.make(12345)), game = await b.addGame(ann, 'Fox Trot', JSON.stringify(doc)), form = { game, name: 'Fox Coin', symbol: 'fox', art: 'fox', tint: '#ffca29', days: 30, goal: 1000, share: 10 }
  const sign = ({ ticket, tx }: { ticket: string; tx: string }) => ({ ticket, tx: `signed ${tx}` })
  const launch = async (more: object = {}, wallet = '') => { const made = await call(ann, 'coins', { ...form, ...more }, 200, 'POST', wallet); await call(ann, 'coins/send', sign(made)); return String(made.id) }
  const play = async (actor: string, age = 600, wallet = '') => {
    const start = await call(actor, 'coins/runs', { game }, 200, 'POST', wallet), { moves, score, won, gifts } = record(equip(doc, start.gear), start.seed)
    b.db.prepare('UPDATE coin_runs SET started = started - ? WHERE id = ?').run(age * 1000, start.run)
    return { start, moves, score, won, gifts }
  }
  const round = async (actor: string, wallet = '') => { const r = await play(actor, 600, wallet); return { ...r, ...await call(actor, `coins/runs/${r.start.run}`, { moves: r.moves }) as { earned: number; why: string } } }
  return { ...b, ...fake, base, call, doc, game, form, sign, launch, play, round }
}
