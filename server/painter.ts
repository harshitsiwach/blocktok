import type { Creation } from '../shared/maker/doc.ts'
import { crew } from './replay.ts'

export type Picture = { kind: 'cover'; title: string; by: string; doc?: Creation; image?: string } | { kind: 'badge'; art: string; tint: string; shape: 'coin' | 'card'; size?: number }
export interface Painter { paint(key: string, picture: Picture): Promise<Buffer>; close(): Promise<void> }

// Link previews, app icons and the pictures wallets show for tokens and items.
export function painter(keep = 200): Painter {
  const { run, close } = crew('./painterWorker.ts', 20_000, 320), done = new Map<string, Promise<Buffer>>()
  return {
    close,
    paint(key, picture) {
      let made = done.get(key)
      if (!made) {
        made = run<Uint8Array>(picture).then(bytes => Buffer.from(bytes))
        done.set(key, made)
        made.catch(() => done.delete(key))
        if (done.size > keep) done.delete(done.keys().next().value!)
      }
      return made
    },
  }
}
