import assert from 'node:assert/strict'
import test from 'node:test'
import { BeatFlux, LEAD } from '../shared/games/beat.ts'
import { FLIGHT_TIME, HoopHeat, SHOT_RANGE } from '../shared/games/hoops.ts'
import { ReefPop } from '../shared/games/reef.ts'
import { SkyStack } from '../shared/games/stack.ts'
import { replayTape } from '../shared/tape.ts'

test('stack clips only the overhang and a subsequent miss ends the tower', () => {
  const sim = new SkyStack(4)
  for (let i=0; i<40; i++) sim.step()
  sim.step(1)
  assert.equal(sim.height,1)
  assert.equal(sim.top.width,520)
  assert.equal(sim.top.depth,1000)
  for (let i=0; i<10; i++) sim.step()
  sim.step(1)
  assert.ok(sim.over)
  assert.equal(sim.height,1)
})

test('reef does not wrap across rows and a wave clears disconnected matches', () => {
  const sim = new ReefPop(32)
  sim.board.fill(1)
  for (const i of [0,1,2,3,4,5,12]) sim.board[i] = 2
  sim.board[6] = 3
  assert.equal(sim.group(5).length,6)
  sim.step(6)
  assert.equal(sim.removed.length,7)
  assert.equal(sim.board[12],3)
  assert.equal(sim.moves,23)
})

test('beat windows reward accuracy, not repeated taps on every pad', () => {
  const track = new BeatFlux(52)
  const perfect = replayTape(new BeatFlux(52),track.notes.map(n => [n.at-1,n.lane+1]))
  const late = replayTape(new BeatFlux(52),track.notes.map(n => [n.at+5,n.lane+1]))
  assert.ok(perfect.cleared && late.cleared && perfect.score > late.score)
  for (let i=0; i<LEAD+5; i++) track.step(i%4+1)
  assert.equal(track.lives,0)
  assert.equal(track.score,0)
})

test('a basketball cannot be redirected or re-shot in flight', () => {
  const game = new HoopHeat(65)
  game.step(SHOT_RANGE+1)
  for (let i=0; i<FLIGHT_TIME; i++) game.step(1)
  assert.equal(game.shots,1)
  assert.equal(game.baskets,1)
  assert.equal(game.score,340)
})
