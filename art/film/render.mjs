// Makes the launch film from start to finish with Bloodshot, the code-first film studio (github.com/anomalyco/bloodshot):
//   node art/film/render.mjs PATH_TO_BLOODSHOT [--keep]
// Records the app, cuts the fonts, checks and renders both shapes, then writes full-quality copies to art/film/out and web copies
// with their first pictures to client/public/film. --keep reuses the recordings of the last run.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const [studio, keep] = process.argv.slice(2).map((arg, i) => i ? arg === '--keep' : resolve(arg)), here = import.meta.dirname, target = join(studio ?? '', 'target'), footage = join(target, 'film'), out = join(here, 'out'), site = resolve(here, '../../client/public/film')
if (!studio || !existsSync(join(studio, 'workspace.blood'))) throw Error('Give the path of a Bloodshot checkout that has been set up. See docs/setup.md there.')
for (const dir of [footage, out, site, join(studio, 'src/examples/studies')]) mkdirSync(dir, { recursive: true })
const own = join(target, 'win/bin/ffmpeg.exe'), ffmpeg = process.env.FFMPEG || (existsSync(own) ? own : 'ffmpeg'), windows = process.platform === 'win32'
const run = (file, args, more = {}) => execFileSync(file, args, { stdio: 'inherit', env: { ...process.env, FFMPEG: ffmpeg }, ...more })
// Bloodshot's launcher is a bash script. On Windows it needs the one that comes with Git.
const shell = line => run(windows ? join(process.env.ProgramFiles, 'Git/bin/bash.exe') : 'bash', ['-c', `${windows ? 'source target/win/env.sh && ' : ''}${line}`], { cwd: studio })

if (!keep) {
  run(process.execPath, [join(here, 'capture.mjs'), footage])
  run(windows ? 'python' : 'python3', [join(here, 'fonts.py'), footage])
}
copyFileSync(join(here, 'blocktok.blood'), join(studio, 'src/examples/studies/blocktok.blood'))
shell('./scripts/bloodshot verify blocktok')
for (const [shape, size, still] of [['tall', '720:1280', 8], ['wide', '1280:720', 8]]) {
  const master = join(out, `blocktok-${shape}.mp4`), web = join(site, `blocktok-${shape}`)
  shell(`./target/blocktok${windows ? '.exe' : ''} --set shape=${shape} --render "${master.replaceAll('\', '/')}" --backend ffmpeg --crf 15`)
  run(ffmpeg, ['-y', '-loglevel', 'error', '-i', master, '-vf', `scale=${size}:flags=lanczos`, '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '26', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', `${web}.mp4`])
  run(ffmpeg, ['-y', '-loglevel', 'error', '-ss', String(still), '-i', master, '-frames:v', '1', '-vf', `scale=${size}:flags=lanczos`, '-c:v', 'libwebp', '-quality', '80', `${web}.webp`])
}
console.log(readdirSync(out).join(', '))
