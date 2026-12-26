import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import type { TestContext } from 'node:test'
import express from 'express'
import { createApi } from '../server/api.ts'
import type { Treasuries } from '../server/treasury.ts'

export async function fixture(t: TestContext, treasuries: Treasuries = {}, db = new DatabaseSync(':memory:')) {
  let now = Date.UTC(2026, 0, 1)
  const app = express().use('/api', createApi(db, treasuries, () => now))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => { server.close(); db.close() })
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  function player() {
    const jar = new Map<string,string>()
    return async (route: string, body?: object, status = 200) => {
      const cookie = [...jar].map(([key,value]) => `${key}=${value}`).join('; ')
      const res = await fetch(`${origin}/api/${route}`, {
        method: body ? 'POST' : 'GET',
        headers: { cookie, 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      })
      for (const line of res.headers.getSetCookie()) {
        const [key,value] = line.split(';')[0].split('=')
        if (value) jar.set(key,value)
        else jar.delete(key)
      }
      const result = await res.json()
      assert.equal(res.status, status, `${route}: ${JSON.stringify(result)}`)
      return result
    }
  }
  return { origin, player, advance: (ms: number) => { now += ms }, now: () => now }
}
