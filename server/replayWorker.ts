import { parentPort } from 'node:worker_threads'
import { RATE } from '../shared/maker/engine.ts'
import { pilot } from '../shared/maker/pilot.ts'
import { Journey, LONGEST, replay } from '../shared/maker/replay.ts'
import type { Job, Par } from './replay.ts'

// What the built-in player scores, so a creator starts from a sensible target instead of a guess.
function par({ doc }: Job): Par {
  const began = performance.now()
  let ticks = 0
  const scores = [11, 22, 33, 44, 55].map(seed => {
    const game = new Journey(doc, seed)
    let spent = 0
    for (; !game.over && spent < 90 * RATE; spent++) { game.step(pilot(game.world)); game.world.moments.length = 0 }
    ticks += spent
    return game.result.score
  }).sort((a, b) => a - b)
  const spent = performance.now() - began
  return { best: scores[4], typical: scores[2], heavy: spent > 400 && spent / ticks * LONGEST > 4000 }
}
parentPort!.on('message', (job: Job) => {
  try { parentPort!.postMessage({ value: 'par' in job ? par(job) : replay(job.doc, job.seed, job.moves) }) } catch (e) { parentPort!.postMessage({ error: e instanceof Error ? e.message : 'failed' }) }
})
