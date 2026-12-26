import { copyFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { stickerGroups } from '../shared/maker/stickers.ts'

// Copies the maker's sticker library out of an unpacked @lobehub/fluent-emoji-3d (Microsoft Fluent Emoji, MIT):
//   npm pack @lobehub/fluent-emoji-3d@1.1.0 && tar xzf lobehub-fluent-emoji-3d-1.1.0.tgz
//   node art/stickers.mjs package/assets
const source = process.argv[2]
const target = new URL('../client/public/stickers/', import.meta.url)
await mkdir(target, { recursive: true })
let missing = 0
for (const [id, code] of Object.values(stickerGroups).flatMap(group => Object.entries(group))) {
  const file = [code, code.replaceAll('-fe0f', ''), code + '-fe0f'].map(name => `${source}/${name}.webp`).find(existsSync)
  if (file) await copyFile(file, new URL(`${id}.webp`, target))
  else { console.error(`No art for ${id} (${code})`); missing++ }
}
process.exitCode = Number(missing > 0)
