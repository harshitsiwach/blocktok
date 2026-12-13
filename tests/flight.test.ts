import assert from 'node:assert/strict'
import test from 'node:test'
import { Flight, replay, TICKET_SCORE, type Input } from '../shared/flight.ts'

test('following the crystal trail clears every sector, even while boosting', () => {
  for (const seed of [0, 42, 1403, 94873, 0xffffffff]) {
    const run = new Flight(seed)
    const inputs: Input[] = []
    while (!run.over) {
      const trail = run.items.slice(run.cursor, run.cursor+6).find(item => item.kind !== 'rock')!
      const action = run.charge === 100 ? 2 : trail.lane < run.lane ? -1 : trail.lane > run.lane ? 1 : 0
      if (action) inputs.push([run.tick, action])
      run.step(action)
    }
    assert.ok(run.cleared)
    assert.equal(run.hull, 3)
    assert.ok(run.boosts > 0 && run.score >= TICKET_SCORE)
    assert.equal(replay(seed, inputs).score, run.score)
    assert.ok(replay(seed, []).score < TICKET_SCORE)
  }
})

test('rejects malformed, out-of-order and post-crash input', () => {
  for (const tape of [null, [null], [[0, '1']], [[0, 3]], [[1.5, 1]], [[0, 1], [0, 1]], [[4900, 1]]]) {
    assert.throws(() => replay(1, tape))
  }
})
