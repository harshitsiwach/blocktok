import { Worker } from 'node:worker_threads'
import type { Creation } from '../shared/maker/doc.ts'
import type { Replayed } from '../shared/maker/replay.ts'

export type Job = { doc: Creation; seed: number; moves: string } | { doc: Creation; par: true }
// `heavy` games would take too long to check, so they cannot pay out.
export interface Par { best: number; typical: number; heavy: boolean }
export interface Referee { replay(doc: Creation, seed: number, moves: string): Promise<Replayed>; par(doc: Creation): Promise<Par>; close(): Promise<void> }

// Heavy work happens away from the web server, one job at a time. One that takes too long loses its turn instead of stopping the site.
export function crew(file: string, limit: number, megabytes = 192) {
  let worker: Worker | undefined, queue: Promise<unknown> = Promise.resolve(), waiting = 0
  const run = <T>(job: unknown): Promise<T> => {
    if (waiting >= 40) return Promise.reject(Error('busy'))
    waiting++
    const next = queue.then(() => new Promise<T>((resolve, reject) => {
      const w = worker ??= new Worker(new URL(file, import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: megabytes } })
      w.unref()
      const stop = (e: Error) => { finish(); worker = undefined; void w.terminate(); reject(e) }
      const timer = setTimeout(() => stop(Error('too slow')), limit)
      const message = ({ value, error }: { value: T; error?: string }) => { finish(); if (error) reject(Error(error)); else resolve(value) }
      const finish = () => { clearTimeout(timer); w.off('message', message); w.off('error', stop) }
      w.on('message', message)
      w.on('error', stop)
      w.postMessage(job)
    }))
    queue = next.catch(() => {})
    return next.finally(() => { waiting-- })
  }
  return { run, close: async () => { await worker?.terminate() } }
}

// Plays finished rounds again to see what they were really worth.
export function referee(limit = 8000): Referee {
  const { run, close } = crew('./replayWorker.ts', limit)
  return { replay: (doc, seed, moves) => run({ doc, seed, moves }), par: doc => run({ doc, par: true }), close }
}
