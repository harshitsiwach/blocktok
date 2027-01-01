// Turns a folder of shots into one page that compares every step of every game with the step before it.
//   node art/looks/page.mjs SHOTS_DIR [BEFORE_SPEED.json AFTER_SPEED.json]     writes art/looks/out/index.html
// SHOTS_DIR holds GAME/0.png for the old version and GAME/1.png to GAME/9.png for the steps, as capture.mjs makes them.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { official, sampleOf, samples } from '../../shared/official.ts'
import { builtIn, makers } from './games.mjs'

const [shots, ...speeds] = process.argv.slice(2), out = 'art/looks/out', [before, after] = speeds.map(file => JSON.parse(readFileSync(file, 'utf8')))
const steps = [
  ['Detailed models', 'Plain boxes and flat drawings become modelled pieces.'], ['Materials', 'Every surface gets its own colour, roughness and bumps.'], ['Storm sky', 'Moving clouds and lightning, and the sky now lights the scene.'],
  ['Water', 'Layered waves that mirror the sky, darken with depth and foam at the crests.'], ['Warm light', 'One lamp that spills onto whatever is near it.'], ['Rain', 'Falling rain or snow, wet surfaces, splashes and rings.'],
  ['Mist', 'Distance fades into the weather.'], ['Bloom', 'Bright parts glow softly.'], ['Colour grade', 'Final contrast, tint and edges.'],
]
const games = [...Object.keys(builtIn), ...Object.keys(makers)].filter(id => existsSync(resolve(shots, id, '9.png')))
for (const id of games) {
  mkdirSync(resolve(out, id), { recursive: true })
  for (let step = 0; step <= steps.length; step++) {
    const image = await loadImage(resolve(shots, id, `${step}.png`)), canvas = createCanvas(image.width, image.height)
    canvas.getContext('2d').drawImage(image, 0, 0)
    writeFileSync(resolve(out, id, `${step}.webp`), await canvas.encode('webp', 84))
  }
}
const data = games.map(id => ({ id, name: official[id]?.name ?? sampleOf(id).title, genre: official[id]?.genre ?? samples[id].type, was: before?.[id]?.median, now: after?.[id]?.median, late: after?.[id]?.p95 }))
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BlockTok, step by step</title>
<style>
:root{color-scheme:dark;--line:#262b3d;--dim:#9aa3bd;--warm:#ffb45e}
*{box-sizing:border-box}body{margin:0;background:#0b0e18;color:#eef1fa;font:16px/1.5 system-ui,sans-serif;display:grid;grid-template-columns:230px minmax(0,1fr);min-height:100dvh}
nav{position:sticky;top:0;height:100dvh;overflow:auto;border-right:1px solid var(--line);padding:18px 10px}nav b{display:block;padding:0 10px 10px;font-size:18px}
nav button{display:block;width:100%;text-align:left;border:0;border-radius:8px;background:none;color:inherit;font:inherit;padding:7px 10px;cursor:pointer}nav button small{display:block;color:var(--dim);font-size:12.5px;line-height:1.2}
nav button:hover{background:#171b2a}nav button[aria-current=true]{background:#232a42}button:focus-visible,input:focus-visible+i,a:focus-visible{outline:2px solid var(--warm);outline-offset:2px}
main{padding:26px clamp(16px,3vw,44px) 60px;max-width:1500px}h1{margin:0;font-size:30px;line-height:1.15}header p{margin:6px 0 20px;color:var(--dim)}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,560px),1fr));gap:30px 24px;margin-top:34px}
h2{margin:0;font-size:19px}section p{margin:2px 0 10px;color:var(--dim)}
.pair{position:relative;aspect-ratio:16/9;border-radius:10px;overflow:hidden;background:#000;user-select:none;--at:50%}.pair img{position:absolute;inset:0;width:100%;height:100%;display:block}.pair img+img{clip-path:inset(0 0 0 var(--at))}
.pair i{position:absolute;top:0;bottom:0;left:var(--at);width:2px;margin-left:-1px;background:#fff;pointer-events:none}.pair i::after{content:"";position:absolute;top:50%;left:50%;width:30px;height:30px;margin:-15px;border-radius:50%;background:#fff;box-shadow:0 1px 8px #0008}
.pair input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:ew-resize}.pair span{position:absolute;bottom:10px;padding:2px 9px;border-radius:6px;background:#0009;font-size:13px;pointer-events:none}.pair span:first-of-type{left:10px}.pair span:last-of-type{right:10px}
@media(max-width:760px){body{display:block}nav{position:static;height:auto;display:flex;gap:6px;border:0;border-bottom:1px solid var(--line);padding:10px}nav b,nav small{display:none!important}nav button{white-space:nowrap;width:auto}}
</style>
<nav><b>Before and after</b></nav><main></main>
<script>
const steps = ${JSON.stringify(steps)}, games = ${JSON.stringify(data)}, nav = document.querySelector('nav'), main = document.querySelector('main')
const pair = (id, a, b, left, right) => \`<div class="pair"><img src="\${id}/\${a}.webp" alt="\${left}" loading="lazy"><img src="\${id}/\${b}.webp" alt="\${right}" loading="lazy"><input type="range" min="0" max="100" value="50" step=".5" aria-label="Compare \${left} with \${right}"><i></i><span>\${left}</span><span>\${right}</span></div>\`
function show(id) {
  const g = games.find(g => g.id === id) ?? games[0]
  main.innerHTML = \`<header><h1>\${g.name}</h1><p>\${g.genre}\${g.now ? \`. One frame at 1920 × 1080 took \${g.was.toFixed(1)} ms before and \${g.now.toFixed(1)} ms now (slowest 5%: \${g.late.toFixed(1)} ms) on the computer that made this page. 60 frames a second allows 16.7 ms.\` : ''}</p></header>\${pair(g.id, 0, steps.length, 'Before', 'After all nine steps')}<div class="steps">\${steps.map(([name, text], i) => \`<section><h2>\${i + 1}. \${name}</h2><p>\${text}</p>\${pair(g.id, i, i + 1, 'Before', 'After')}</section>\`).join('')}</div>\`
  for (const b of nav.querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.id === g.id)
  scrollTo(0, 0)
}
for (const g of games) { const b = document.createElement('button'); b.dataset.id = g.id; b.innerHTML = \`\${g.name}<small>\${g.genre}</small>\`; b.onclick = () => { location.hash = g.id }; nav.append(b) }
main.addEventListener('input', e => e.target.closest('.pair').style.setProperty('--at', e.target.value + '%'))
addEventListener('hashchange', () => show(location.hash.slice(1)))
show(location.hash.slice(1))
</script></html>`
writeFileSync(resolve(out, 'index.html'), page)
console.log(`${games.length} games in ${resolve(out, 'index.html')}`)
