// The whole app on a throwaway port: the real routes and the real Privy SDK, with a made-up database and whatever chain it is given.
import { once } from 'node:events'
import { mkdirSync, mkdtempDisposableSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import express from 'express'
import { build } from 'vite'
import { localCoins } from '../server/coinStore.ts'
import { localCreations } from '../server/creations.ts'
import { localPosts } from '../server/posts.ts'
import { mount } from '../server/site.ts'

export async function openSite({ plugins = [], walletLogin = false, port = 0, ...options }) {
  mkdirSync('.preview', { recursive: true })
  const temp = mkdtempDisposableSync(resolve('.preview', 'site-')), db = new DatabaseSync(':memory:'), games = localCreations(db), app = express()
  await build({ logLevel: 'error', plugins, build: { outDir: temp.path, license: false, chunkSizeWarningLimit: 9000 } })
  const site = mount(app, {
    posts: localPosts(db), creations: games, coins: localCoins(db), secret: 't'.repeat(40), origin: 'https://blocktok.example', html: async file => readFileSync(join(temp.path, file), 'utf8'), walletLogin: async () => walletLogin, xPlayer: false, telegram: '', dist: temp.path, ...options,
  })
  const server = app.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const publish = async (author, doc) => Number((await games({ action: 'publish', actor: author, target: '', content: doc.title, doc: JSON.stringify(doc), parent: null, page: 0 }))[0].id)
  return { base: `http://127.0.0.1:${server.address().port}/`, db, publish, close: async () => { server.closeAllConnections(); server.close(); await site.close(); temp.remove() } }
}
