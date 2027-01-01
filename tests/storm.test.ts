import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { Pace } from '../client/src/storm/finish.ts'
import { join, put, rock, slab } from '../client/src/storm/parts.ts'

// Plays `seconds` on a machine that needs `cost` milliseconds for a full picture, on a screen that shows `hz` pictures a second.
const scales = [1, .78, .58, .44, .32, .26]
function play(pace: Pace, cost: number, seconds: number, hz = 60) {
  let late = 0, frames = 0
  for (let t = 0; t < seconds; frames++) { const dt = Math.ceil(cost * scales[pace.level] / (1000 / hz) - 1e-6) / hz; pace.sample(dt); t += dt; if (dt > .0185) late++ }
  return late / frames
}

test('a fast machine keeps the full picture, whatever happens once', () => {
  const changes: number[] = [], pace = new Pace(level => changes.push(level))
  pace.start(3)
  play(pace, 3, 20)
  // Loading, switching tabs, one slow frame now and then.
  for (const dt of [.4, 1.5, .09, .05]) { pace.sample(dt); play(pace, 3, 3) }
  assert.deepEqual(changes, [])
})

test('a slow machine draws less until it reaches 60 frames a second', () => {
  for (const cost of [20, 30, 45, 60]) {
    const pace = new Pace(() => {})
    pace.start(cost)
    play(pace, cost, 8)
    assert.ok(play(pace, cost, 20) < .02, `${cost} ms a frame ends at level ${pace.level}`)
  }
})

test('a machine that slows down later draws less from then on', () => {
  const pace = new Pace(() => {})
  pace.start(8)
  play(pace, 8, 10)
  assert.equal(pace.level, 0)
  play(pace, 27, 10)
  assert.ok(pace.level > 0)
  assert.ok(play(pace, 27, 10) < .02)
})

test('a pessimistic first test is made up for', () => {
  const pace = new Pace(() => {})
  pace.start(40)
  assert.ok(pace.level > 2)
  play(pace, 5, 10)
  assert.equal(pace.level, 0)
})

test('missing one frame in ten is already too much', () => {
  // The full picture is late now and then, anything less is always on time.
  for (const first of [10, 20]) {
    const pace = new Pace(() => {})
    pace.start(first)
    let late = 0
    for (let i = 0; i < 1500; i++) { const miss = pace.level === 0 && i % 10 === 0; pace.sample(miss ? 1 / 30 : 1 / 60); if (miss && i > 600) late++ }
    assert.equal(pace.level, 1)
    assert.equal(late, 0)
  }
})

test('a slow screen does not cost any sharpness', () => {
  const pace = new Pace(() => {})
  pace.start(4)
  play(pace, 4, 30, 30)
  assert.equal(pace.level, 0)
})

const size = (g: T.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.getSize(new T.Vector3()).toArray().map(n => Math.round(n * 1e4) / 1e4) }

test('models have the size they are given, so nothing looks bigger than what you hit', () => {
  assert.deepEqual(size(slab(2, .3, 1.2, .05, 3)), [2, .3, 1.2])
  assert.deepEqual(size(slab(.02, 1, 1)), [.02, 1, 1])
  assert.deepEqual(size(join([put(slab(1, 1, 1), 2, 0, 0), [put(slab(1, 1, 1), -2, 0, 0), 0xff0000]])), [5, 1, 1])
  assert.deepEqual(size(put(slab(1, 2, 3), 0, 0, 0, [0, Math.PI / 2])), [3, 2, 1])
})

test('joined pieces keep smooth, outward normals and measure their surface in metres', () => {
  const g = join([slab(2, 2, 2, .1), rock(4, 2, [1, .8, 1])]), { position, normal, uv } = g.attributes, v = new T.Vector3()
  for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(v.fromBufferAttribute(normal, i).length() - 1) < 1e-3)
  let across = 0
  for (let i = 0; i < uv.count; i++) across = Math.max(across, Math.abs(uv.getX(i)))
  assert.ok(across > .9 && across <= 1.3)
  assert.equal(position.count, uv.count)
})

test('building scenery never uses up the luck a round depends on', () => {
  const was = Math.random
  let calls = 0
  Math.random = () => { calls++; return was() }
  try { rock(900, 2); join([slab(1, 1, 1), put(rock(901, 2), 1)]) } finally { Math.random = was }
  // three.js names every shape by chance and that is all there is, so a picture can only differ in names.
  assert.ok(calls % 4 === 0)
  assert.deepEqual([...rock(7, 2).attributes.position.array.slice(0, 30)], [...rock(7, 2).attributes.position.array.slice(0, 30)])
})
