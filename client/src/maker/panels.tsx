import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Brush, Check, ChevronRight, Copy, Eraser, FlipHorizontal2, ImagePlus, PaintBucket, Plus, Trash2, Undo2 } from 'lucide-react'
import { acts, canSeeThroughEyes, controls, inkKey, inkOf, inks, LIMITS, loops, moods, moves, newThen, newThing, origins, PIX, powers, scenes, styles, touches, views, weathers, whens, wins, type Creation, type Hero, type Rule, type Then, type Thing } from '../../../shared/maker/doc.ts'
import { colours } from '../../../shared/maker/starters.ts'
import { stickerGroups, type StickerGroup } from '../../../shared/maker/stickers.ts'
import { mix } from './art.ts'
import { dropThing, tidy } from './drafts.ts'
import { backdrop } from './paint.ts'
import { drawingFrom } from './picture.ts'
import { problemText } from './api.ts'
import { Sound } from './sound.ts'
import { Swatch } from './Stage.tsx'
import { actWords, controlWords, moodWords, moveWords, originWords, powerWords, sceneWords, styleWords, touchWords, viewWords, weatherWords, whenWords, winWords } from './words.ts'

export type Change = (next: Creation, group?: string) => void
interface PanelProps { doc: Creation; change: Change }

export function Slide({ label, value, min, max, step = 1, change, low, high, show }: { label: string; value: number; min: number; max: number; step?: number; change: (n: number) => void; low?: string; high?: string; show?: string }) {
  return <label className="mk-slide"><span>{label}<b>{show ?? value}</b></span>
    <input type="range" min={min} max={max} step={step} value={value} style={{ '--at': `${(value - min) / (max - min) * 100}%` } as React.CSSProperties} onChange={e => change(Number(e.target.value))}/>
    {(low || high) && <small><i>{low}</i><i>{high}</i></small>}
  </label>
}
export function Switch({ label, note, on, change }: { label: string; note?: string; on: boolean; change: (on: boolean) => void }) {
  return <button className="mk-switch" role="switch" aria-checked={on} onClick={() => change(!on)}><span>{label}{note && <small>{note}</small>}</span><i/></button>
}
export function Options<K extends string>({ label, options, value, words, choose, icon }: { label: string; options: readonly K[]; value: K; words: Record<K, [string, string] | string>; choose: (k: K) => void; icon?: (k: K) => ReactNode }) {
  return <fieldset className={`mk-options ${icon ? 'pictured' : ''}`}><legend>{label}</legend>
    {options.map(k => { const w = words[k], [name, note] = typeof w === 'string' ? [w, ''] : w; return <button key={k} aria-pressed={k === value} onClick={() => choose(k)}>{icon?.(k)}<b>{name}</b>{note && <small>{note}</small>}</button> })}
  </fieldset>
}
const Num = ({ value, change, min = 0, max = 100_000, label }: { value: number; change: (n: number) => void; min?: number; max?: number; label: string }) => {
  const [text, edit] = useState(String(value))
  useEffect(() => { if (Number(text) !== value) edit(String(value)) }, [value])
  return <input className="mk-num" aria-label={label} inputMode="numeric" value={text} onChange={e => {
    const raw = e.target.value.replace(/[^\d-]/g, '').slice(0, 6)
    edit(raw)
    if (raw && raw !== '-') change(Math.max(min, Math.min(max, Number(raw))))
  }} onBlur={() => edit(String(value))}/>
}

// Pictures: a searchable sticker library and a small pixel editor.
export function PicturePicker({ doc, value, change, choose }: { doc: Creation; value: string; change: Change; choose: (art: string, doc?: Creation) => void }) {
  const [group, show] = useState<StickerGroup | 'Yours'>(() => /^p\d$/.test(value) ? 'Yours' : (Object.keys(stickerGroups) as StickerGroup[]).find(g => Object.hasOwn(stickerGroups[g], value)) ?? 'Heroes')
  const [find, search] = useState(''), [drawing, draw] = useState<number | null>(null), [problem, warn] = useState(''), file = useRef<HTMLInputElement>(null), room = doc.pixels.length < LIMITS.pixels
  const list = find ? Object.values(stickerGroups).flatMap(g => Object.keys(g)).filter(id => id.includes(find.toLowerCase())) : group === 'Yours' ? [] : Object.keys(stickerGroups[group])
  if (drawing !== null) return <PixelEditor data={doc.pixels[drawing]} done={data => {
    if (data) change({ ...doc, pixels: doc.pixels.map((p, i) => i === drawing ? data : p) })
    draw(null)
  }}/>
  function blank() {
    const pixels = [...doc.pixels, '.'.repeat(PIX * PIX)]
    choose(`p${pixels.length - 1}`, { ...doc, pixels })
    draw(pixels.length - 1)
  }
  // A photo or logo becomes a drawing in the maker's own style, so it fits every art style and stays plain data.
  async function bring(picked?: File) {
    if (!picked) return
    warn('')
    try { const pixels = [...doc.pixels, await drawingFrom(picked)]; choose(`p${pixels.length - 1}`, { ...doc, pixels }); show('Yours') } catch (e) { warn(problemText(e)) }
  }
  return <div className="mk-pictures">
    <div className="mk-find"><input type="search" placeholder="Search pictures" aria-label="Search pictures" value={find} onChange={e => search(e.target.value)}/>
      <button disabled={!room} title={room ? undefined : 'A game can hold ten drawings'} onClick={() => file.current!.click()}><ImagePlus/>Your picture</button>
      <input ref={file} type="file" accept="image/*" hidden aria-label="Picture file" onChange={e => { void bring(e.target.files?.[0]); e.target.value = '' }}/></div>
    {problem && <p role="alert">{problem}</p>}
    {!find && <div className="mk-tabs" role="group" aria-label="Picture groups">{(['Yours', ...Object.keys(stickerGroups)] as (StickerGroup | 'Yours')[]).map(g => <button key={g} aria-pressed={g === group} onClick={() => show(g)}>{g === 'Yours' ? 'Draw' : g}</button>)}</div>}
    <div className="mk-grid">
      {group === 'Yours' && !find && <>
        {doc.pixels.map((_, i) => <button key={i} aria-label={`Drawing ${i + 1}`} aria-pressed={value === `p${i}`} onClick={() => choose(`p${i}`)}><Swatch doc={doc} art={`p${i}`} size={44}/></button>)}
        {room && <button className="new" onClick={blank}><Brush/>Draw new</button>}
        {/^p\d$/.test(value) && <button className="new" onClick={() => draw(Number(value[1]))}><Brush/>Edit</button>}
      </>}
      {list.map(id => <button key={id} title={id} aria-label={id} aria-pressed={id === value} onClick={() => choose(id)}><img src={`/stickers/${id}.webp`} alt="" width="44" height="44" loading="lazy" draggable={false}/></button>)}
      {find && !list.length && <p>No pictures called “{find}”.</p>}
    </div>
  </div>
}

export function PixelEditor({ data, done }: { data: string; done: (data?: string) => void }) {
  const [cells, set] = useState(data), [ink, pick] = useState(13), [tool, use] = useState<'draw' | 'erase' | 'fill'>('draw'), [past, remember] = useState<string[]>([])
  const canvas = useRef<HTMLCanvasElement>(null), last = useRef<[number, number] | null>(null), now = useRef(cells)
  useEffect(() => {
    now.current = cells
    const c = canvas.current!.getContext('2d')!, s = canvas.current!.width / PIX
    for (let i = 0; i < cells.length; i++) {
      const x = i % PIX, y = i / PIX | 0
      c.fillStyle = cells[i] === '.' ? (x + y) % 2 ? '#1c2136' : '#232942' : inkOf(cells[i])
      c.fillRect(x * s, y * s, s, s)
    }
  }, [cells])
  function touch(e: React.PointerEvent<HTMLCanvasElement>, fresh: boolean) {
    const box = e.currentTarget.getBoundingClientRect(), x = Math.floor((e.clientX - box.left) / box.width * PIX), y = Math.floor((e.clientY - box.top) / box.height * PIX)
    if (x < 0 || y < 0 || x >= PIX || y >= PIX) return
    const next = [...now.current], colour = tool === 'erase' ? '.' : inkKey(ink)
    if (tool === 'fill') {
      if (!fresh) return
      const from = next[y * PIX + x], stack = [[x, y]]
      if (from === colour) return
      while (stack.length) {
        const [cx, cy] = stack.pop()!
        if (cx < 0 || cy < 0 || cx >= PIX || cy >= PIX || next[cy * PIX + cx] !== from) continue
        next[cy * PIX + cx] = colour
        stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1])
      }
    } else {
      const [fx, fy] = fresh || !last.current ? [x, y] : last.current, n = Math.max(Math.abs(x - fx), Math.abs(y - fy), 1)
      for (let i = 0; i <= n; i++) next[Math.round(fy + (y - fy) * i / n) * PIX + Math.round(fx + (x - fx) * i / n)] = colour
      last.current = [x, y]
    }
    now.current = next.join('')
    set(now.current)
  }
  return <div className="mk-pixels">
    <canvas ref={canvas} width={480} height={480} aria-label="Drawing pad" onContextMenu={e => e.preventDefault()}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); remember(p => [...p.slice(-30), cells]); touch(e, true) }} onPointerMove={e => { if (e.buttons) touch(e, false) }} onPointerUp={() => { last.current = null }}/>
    <div className="mk-tools">
      {([['draw', Brush, 'Draw'], ['fill', PaintBucket, 'Fill'], ['erase', Eraser, 'Erase']] as const).map(([id, Icon, name]) => <button key={id} aria-pressed={tool === id} onClick={() => use(id)}><Icon/>{name}</button>)}
      <button aria-label="Mirror" onClick={() => { remember(p => [...p, cells]); set([...cells].map((_, i) => cells[(i / PIX | 0) * PIX + PIX - 1 - i % PIX]).join('')) }}><FlipHorizontal2/></button>
      <button aria-label="Undo drawing" disabled={!past.length} onClick={() => { set(past.at(-1)!); remember(past.slice(0, -1)) }}><Undo2/></button>
    </div>
    <div className="mk-inks">{inks.map((c, i) => <button key={c} aria-label={`Colour ${i + 1}`} aria-pressed={ink === i} style={{ background: c }} onClick={() => { pick(i); if (tool === 'erase') use('draw') }}/>)}</div>
    <div className="mk-pair"><button className="ghost" onClick={() => done()}>Cancel</button><button className="solid" onClick={() => done(cells)}><Check/>Use drawing</button></div>
  </div>
}

function Picture({ doc, art, label, change, choose }: { doc: Creation; art: string; label: string; change: Change; choose: (art: string, doc?: Creation) => void }) {
  const [open, toggle] = useState(false)
  return <div className={`mk-picture ${open ? 'open' : ''}`}>
    <button onClick={() => toggle(!open)} aria-expanded={open}><Swatch doc={doc} art={art} size={62}/><span><small>{label}</small><b>{open ? 'Close pictures' : 'Change picture'}</b></span><ChevronRight/></button>
    {open && <PicturePicker doc={doc} value={art} change={change} choose={choose}/>}
  </div>
}

export function HeroPanel({ doc, change }: PanelProps) {
  const { hero: h, control } = doc, set = (values: Partial<Hero>, group?: string, base = doc) => change(tidy({ ...base, hero: { ...h, ...values } }), group)
  const jumps = control === 'run' || (control === 'dash' && h.jumps > 0) || (control === 'fly' && !h.hold)
  return <>
    {control !== 'tap' && <Picture doc={doc} art={h.art} label="Your hero" change={change} choose={(art, base) => set({ art }, undefined, base)}/>}
    <Options label="How do you play?" options={controls} value={control} words={controlWords} choose={k => change(tidy({ ...doc, control: k }))}/>
    <Options label="Camera" options={views.filter(v => v !== 'eyes' || canSeeThroughEyes(control))} value={doc.view} words={viewWords} choose={view => change({ ...doc, view })}/>
    {(control === 'aim' || control === 'slide' || control === 'tap') && <Switch label="Side view" note="Things fall down" on={doc.side} change={side => change(tidy({ ...doc, side }))}/>}
    {control !== 'tap' && <>
      {control !== 'aim' && <Slide label="Speed" value={h.speed} min={1} max={10} low="Slow" high="Fast" change={speed => set({ speed }, 'speed')}/>}
      {jumps && <Slide label={control === 'fly' ? 'Flap power' : 'Jump height'} value={h.jump} min={1} max={10} low="Low" high="High" change={jump => set({ jump }, 'jump')}/>}
      {control === 'aim' && <Slide label="Launch power" value={h.jump} min={1} max={10} low="Soft" high="Huge" change={jump => set({ jump }, 'jump')}/>}
      {control === 'drive' && <Slide label="Turning" value={h.jump} min={1} max={10} low="Wide" high="Sharp" change={jump => set({ jump }, 'jump')}/>}
      {(doc.side || control === 'drive') && <Slide label={control === 'drive' ? 'Grip' : 'Gravity'} value={h.gravity} min={1} max={10} low={control === 'drive' ? 'Drifty' : 'Floaty'} high={control === 'drive' ? 'Sticky' : 'Heavy'} change={gravity => set({ gravity }, 'gravity')}/>}
      {(control === 'run' || control === 'dash') && <Slide label="Jumps in a row" value={Math.max(control === 'run' ? 1 : 0, h.jumps)} min={control === 'run' ? 1 : 0} max={3} show={h.jumps === 0 ? 'None' : undefined} change={n => set({ jumps: n }, 'jumps')}/>}
      {control === 'fly' && <Switch label="Hold to rise" note="Off means tap to flap" on={h.hold} change={hold => set({ hold })}/>}
      <Slide label="Size" value={h.size} min={.5} max={3} step={.1} low="Tiny" high="Giant" change={size => set({ size }, 'size')}/>
      <Slide label={control === 'aim' ? 'Shots' : 'Lives'} value={h.lives} min={1} max={9} change={lives => set({ lives }, 'lives')}/>
      {control !== 'aim' && <Options label="Special move" options={powers} value={h.power} words={powerWords} choose={power => set({ power })}/>}
      {h.power !== 'none' && control !== 'aim' && <>
        <Slide label="How often" value={h.rate} min={1} max={10} low="Slow" high="Rapid" change={rate => set({ rate }, 'rate')}/>
        <Switch label="Do it automatically" note="No button needed" on={h.auto} change={auto => set({ auto })}/>
        {(h.power === 'shoot' || h.power === 'spread') && <Picture doc={doc} art={h.shot} label="What you shoot" change={change} choose={(shot, base) => set({ shot }, undefined, base)}/>}
      </>}
    </>}
    {control === 'tap' && <Slide label="Lives" value={h.lives} min={1} max={9} change={lives => set({ lives }, 'lives')}/>}
  </>
}

const presets: [string, Partial<Thing>][] = [
  ['Treasure', { name: 'Star', art: 'star', touch: 'collect', points: 10, size: .8 }], ['Enemy', { name: 'Baddie', art: 'goblin', touch: 'hurt', move: 'patrol', speed: 3, hp: 1, stomp: true, points: 50 }], ['Hunter', { name: 'Hunter', art: 'ghost', touch: 'hurt', move: 'chase', speed: 3, hp: 2, points: 80 }],
  ['Boss', { name: 'Boss', art: 'dragon', touch: 'hurt', move: 'chase', speed: 2, hp: 15, shoots: 3, size: 2.4, points: 500 }], ['Finish', { name: 'Finish', art: 'redflag', touch: 'win', size: 1.5, points: 100 }], ['Friend', { name: 'Friend', art: 'owl', touch: 'talk', say: 'Good luck out there!', points: 0 }],
  ['Magnet', { name: 'Magnet', art: 'magnet', touch: 'magnet', size: .9, points: 10 }], ['Double points', { name: 'Double', art: 'bolt', touch: 'double', size: .9, points: 10 }], ['Giant', { name: 'Mushroom', art: 'mushroom', touch: 'big', size: .9, points: 10 }],
  ['Portal', { name: 'Portal', art: 'portal', touch: 'portal', points: 0 }], ['Platform', { name: 'Platform', art: 'wood', touch: 'carry', move: 'patrol', float: true, speed: 2, points: 0 }], ['Extra life', { name: 'Heart', art: 'heart', touch: 'heal', size: .8, points: 0 }],
]

export function CastPanel({ doc, change, open, show }: PanelProps & { open: number | null; show: (index: number | null) => void }) {
  if (open === -1) return <>
    <button className="mk-back" onClick={() => show(null)}><ArrowLeft/>All characters</button>
    <h3>What are you adding?</h3>
    <div className="mk-presets">{presets.map(([name, values]) => <button key={name} onClick={() => { change({ ...doc, things: [...doc.things, newThing(values)] }); show(doc.things.length) }}><Swatch doc={doc} art={values.art} size={52}/><b>{name}</b></button>)}</div>
  </>
  const t = open === null ? undefined : doc.things[open]
  if (!t || open === null) return <>
    <p className="mk-note">Everything in your game that is not a block. Tap one to change it.</p>
    <div className="mk-cast">
      {doc.things.map((t, i) => <button key={i} onClick={() => show(i)}><Swatch doc={doc} art={t.art} size={52}/><span><b>{t.name}</b><small>{moveWords[t.move]} / {touchWords[t.touch].toLowerCase()}</small></span><ChevronRight/></button>)}
      {doc.things.length < LIMITS.things && <button className="add" onClick={() => show(-1)}><Plus/>Add a character</button>}
    </div>
  </>
  const set = (values: Partial<Thing>, group?: string, base = doc) => change({ ...base, things: base.things.map((x, i) => i === open ? { ...x, ...values } : x) }, group && `${group}-${open}`)
  const at = doc.waves.findIndex(w => w.thing === open), wave = doc.waves[at], setWave = (values: object, group?: string) => change({ ...doc, waves: doc.waves.map((w, i) => i === at ? { ...w, ...values } : w) }, group && `${group}-${at}`)
  return <>
    <button className="mk-back" onClick={() => show(null)}><ArrowLeft/>All characters</button>
    <label className="mk-field-label">Name<input maxLength={LIMITS.name} value={t.name} onChange={e => set({ name: e.target.value }, 'name')}/></label>
    <Picture doc={doc} art={t.art} label="Picture" change={change} choose={(art, base) => set({ art }, undefined, base)}/>
    <Options label="How does it move?" options={moves} value={t.move} words={moveWords} choose={move => set({ move })}/>
    {t.move !== 'still' && <Slide label="Speed" value={t.speed} min={1} max={10} low="Slow" high="Fast" change={speed => set({ speed }, 'speed')}/>}
    <Options label="When the hero touches it" options={touches} value={t.touch} words={touchWords} choose={touch => set({ touch })}/>
    {t.touch === 'talk' && <label className="mk-field-label">It says<input maxLength={LIMITS.say} value={t.say} onChange={e => set({ say: e.target.value }, 'say')}/></label>}
    <Slide label="Points" value={t.points} min={0} max={t.points > 500 ? 1000 : 500} step={5} change={points => set({ points }, 'points')}/>
    <Slide label="Size" value={t.size} min={.5} max={4} step={.1} low="Tiny" high="Giant" change={size => set({ size }, 'size')}/>
    <Slide label="Hits to defeat" value={t.hp} min={0} max={t.hp > 20 ? 50 : 20} show={t.hp ? undefined : 'Can’t be'} change={hp => set({ hp }, 'hp')}/>
    <Slide label="Shoots at you" value={t.shoots} min={0} max={5} show={['Never', 'Rarely', 'Sometimes', 'Often', 'A lot', 'Non-stop'][t.shoots]} change={shoots => set({ shoots }, 'shoots')}/>
    {doc.side && <Switch label="Floats" note="Ignores gravity" on={t.float} change={float => set({ float })}/>}
    {doc.side && t.hp > 0 && <Switch label="Can be stomped" note="Jump on its head" on={t.stomp} change={stomp => set({ stomp })}/>}
    <Switch label="Lose a life if it gets away" on={t.miss} change={miss => set({ miss })}/>
    <Switch label="Keeps arriving" note="New ones appear during the game" on={!!wave} change={on => change({ ...doc, waves: on ? [...doc.waves, { thing: open, from: doc.side || doc.control === 'slide' ? 'right' : 'edges', every: 3, after: 2, ramp: true }] : doc.waves.filter((_, i) => i !== at) })}/>
    {wave && <div className="mk-nest">
      <Options label="From" options={origins} value={wave.from} words={originWords} choose={from => setWave({ from })}/>
      <Slide label="Every" value={wave.every} min={.3} max={20} step={.1} show={`${wave.every}s`} change={every => setWave({ every }, 'every')}/>
      <Slide label="Starting after" value={wave.after} min={0} max={60} step={1} show={`${wave.after}s`} change={after => setWave({ after }, 'after')}/>
      <Switch label="Gets faster" on={wave.ramp} change={ramp => setWave({ ramp })}/>
    </div>}
    <div className="mk-pair">
      <button className="ghost" disabled={doc.things.length >= LIMITS.things} onClick={() => { change({ ...doc, things: [...doc.things, { ...t, name: `${t.name.slice(0, LIMITS.name - 2)} 2` }] }); show(doc.things.length) }}><Copy/>Copy</button>
      <button className="danger" onClick={() => { change(dropThing(doc, open)); show(null) }}><Trash2/>Delete</button>
    </div>
  </>
}

export function SceneArt({ doc, scene }: { doc: Creation; scene: Creation['look']['scene'] }) {
  const canvas = useRef<HTMLCanvasElement>(null), { style, ground } = doc.look
  useEffect(() => {
    const id = setTimeout(() => {
      const c = canvas.current?.getContext('2d')
      if (!c) return
      const b = backdrop({ ...doc.look, scene })
      c.imageSmoothingEnabled = !b.crisp
      for (const layer of [b.sky, b.far, b.near]) c.drawImage(layer, layer.width * .18, 0, layer.width * .6, layer.height, 0, 0, 168, 104)
      c.fillStyle = colours[scene][0]
      c.fillRect(0, 92, 168, 12)
    }, 20)
    return () => clearTimeout(id)
  }, [style, scene, style === 'lcd' ? ground : ''])
  return <canvas ref={canvas} width={168} height={104} aria-hidden="true"/>
}

export function LookPanel({ doc, change }: PanelProps) {
  const { look } = doc, set = (values: Partial<Creation['look']>, group?: string) => change({ ...doc, look: { ...look, ...values } }, group), sound = useRef<Sound | null>(null)
  useEffect(() => () => sound.current?.dispose(), [])
  const samples = useMemo(() => Object.fromEntries(styles.map(style => [style, { ...doc, look: { ...look, style } }])), [doc])
  return <>
    <Options label="Art style" options={styles} value={look.style} words={styleWords} choose={style => set({ style })} icon={style => <Swatch doc={samples[style]} art={doc.control === 'tap' ? doc.things[0]?.art ?? 'star' : doc.hero.art} size={46}/>}/>
    <Options label="World" options={scenes} value={look.scene} words={sceneWords} choose={scene => set({ scene, ground: colours[scene][0], block: colours[scene][1] })} icon={scene => <SceneArt doc={doc} scene={scene}/>}/>
    <div className="mk-colours">
      <label>Ground<input type="color" value={look.ground} onChange={e => set({ ground: e.target.value }, 'ground')}/></label>
      <label>Blocks<input type="color" value={look.block} onChange={e => set({ block: e.target.value }, 'block')}/></label>
      <button onClick={() => set({ ground: mix(look.block, '#ffffff', .1), block: look.ground })}>Swap</button>
    </div>
    <Options label="Weather" options={weathers} value={look.weather} words={weatherWords} choose={weather => set({ weather })}/>
    <Switch label="Lights out" note="Only the hero glows" on={look.dark} change={dark => set({ dark })}/>
    <Options label="Music" options={moods} value={doc.music} words={moodWords} choose={music => {
      change({ ...doc, music })
      sound.current?.dispose()
      sound.current = new Sound(music)
      sound.current.play()
      setTimeout(s => s.stop(), 6500, sound.current)
    }}/>
  </>
}

const things = ({ things: list }: Creation) => list.map((t, i) => <option key={i} value={i}>{t.name}</option>)
function ThenRow({ doc, then, set, drop }: { doc: Creation; then: Then; set: (t: Then) => void; drop: () => void }) {
  const who = <select aria-label="Which character" value={then.thing} onChange={e => set({ ...then, thing: Number(e.target.value) })}>{things(doc)}</select>
  const n = (label: string, min: number, max: number) => <Num label={label} value={then.n} min={min} max={max} change={v => set({ ...then, n: v })}/>
  return <div className="mk-then">
    <select aria-label="Then" value={then.do} onChange={e => set(newThen(e.target.value as Then['do']))}>{acts.map(a => <option key={a} value={a}>{actWords[a]}</option>)}</select>
    {then.do === 'score' && <>by {n('Points', -10_000, 10_000)}</>}
    {then.do === 'life' && <>by {n('Lives', -9, 9)}</>}
    {then.do === 'say' && <input className="wide" aria-label="Message" placeholder="Type a message" maxLength={LIMITS.say} value={then.text} onChange={e => set({ ...then, text: e.target.value })}/>}
    {then.do === 'spawn' && <>{n('How many', 1, 8)} {who}</>}
    {then.do === 'clear' && who}
    {then.do === 'turn' && <>{who} into <select aria-label="Into" value={then.n} onChange={e => set({ ...then, n: Number(e.target.value) })}>{things(doc)}</select></>}
    {then.do === 'gift' && <>worth {n('Percent of a full reward', 1, 100)}% of a full reward</>}
    {['fast', 'freeze', 'double', 'magnet'].includes(then.do) && <>for {n('Seconds', 1, 60)} seconds</>}
    <button aria-label="Remove action" onClick={drop}><Trash2/></button>
  </div>
}

const ideas: [string, (doc: Creation) => Rule | null][] = [
  ['Welcome message', () => ({ when: 'start', thing: 0, n: 0, then: [{ ...newThen('say'), text: 'Let’s go!' }] })],
  ['Surprise drop every 10s', d => d.things.length ? { when: 'every', thing: 0, n: 10, then: [{ ...newThen('spawn'), n: 2 }] } : null],
  ['Speed up at 500 points', () => ({ when: 'score', thing: 0, n: 500, then: [{ ...newThen('fast'), n: 10 }, { ...newThen('say'), text: 'Turbo!' }] })],
  ['Double points on a 10 combo', () => ({ when: 'combo', thing: 0, n: 10, then: [{ ...newThen('double'), n: 6 }, { ...newThen('say'), text: 'On fire!' }] })],
  ['Boss at 45s', d => { const at = d.things.findIndex(t => t.hp >= 10); return at < 0 ? null : { when: 'time', thing: 0, n: 45, then: [{ ...newThen('spawn'), thing: at, n: 1 }, { ...newThen('say'), text: 'Here it comes…' }, newThen('shake')] } }],
  ['Give tokens at 500 points', () => ({ when: 'score', thing: 0, n: 500, then: [{ ...newThen('gift'), n: 25 }] })],
  ['Lights out after 20s', () => ({ when: 'time', thing: 0, n: 20, then: [newThen('dark'), newThen('shake')] })],
]

export function RulesPanel({ doc, change }: PanelProps) {
  const { goal } = doc, set = (values: Partial<Creation['goal']>, group?: string) => change({ ...doc, goal: { ...goal, ...values } }, group), setRule = (at: number, rule: Rule, group?: string) => change({ ...doc, rules: doc.rules.map((r, i) => i === at ? rule : r) }, group)
  const wide = { reach: 0, collect: 0, defeat: 0, score: 1000, survive: 60, laps: 3, endless: 0 }
  return <>
    <Options label="How do you win?" options={wins} value={goal.win} words={winWords} choose={win => set({ win, n: wide[win], time: win === 'endless' && !loops.includes(doc.control) && !goal.time ? 60 : goal.time })}/>
    {goal.win === 'score' && <Slide label="Target score" value={goal.n} min={50} max={5000} step={50} change={n => set({ n }, 'goal')}/>}
    {goal.win === 'survive' && <Slide label="Seconds to survive" value={goal.n} min={10} max={180} step={5} change={n => set({ n }, 'goal')}/>}
    {goal.win === 'laps' && <Slide label="Laps" value={goal.n} min={1} max={9} change={n => set({ n }, 'goal')}/>}
    {(goal.win === 'collect' || goal.win === 'defeat') && <Slide label="How many" value={goal.n} min={0} max={100} show={goal.n ? undefined : 'All of them'} change={n => set({ n }, 'goal')}/>}
    <Slide label="Time limit" value={goal.time} min={0} max={180} step={5} show={goal.time ? `${goal.time}s` : 'None'} change={time => set({ time }, 'time')}/>
    {loops.includes(doc.control) && <Options label="The level" options={['0', '1', '2'] as const} value={String(doc.loop) as '0' | '1' | '2'} words={{ 0: ['Ends', 'One time through'], 1: ['Loops', 'Same order forever'], 2: ['Shuffles', 'Mixes its pieces up'] }} choose={k => change(tidy({ ...doc, loop: Number(k) as 0 | 1 | 2 }))}/>}
    <Switch label="Combos" note="Scoring without a pause is worth up to five times more" on={doc.combo} change={combo => change({ ...doc, combo })}/>
    <h3>Your own rules</h3>
    {!doc.rules.length && <p className="mk-note">Make things happen: messages, surprise enemies, power-ups, plot twists.</p>}
    {doc.rules.map((rule, i) => <section className="mk-rule" key={i}>
      <header>When<button aria-label="Delete rule" onClick={() => change({ ...doc, rules: doc.rules.filter((_, k) => k !== i) })}><Trash2/></button></header>
      <div className="mk-then">
        <select aria-label="When" value={rule.when} onChange={e => { const when = e.target.value as Rule['when']; setRule(i, { ...rule, when, n: when === 'every' || when === 'combo' ? 10 : when === 'time' ? 20 : when === 'score' ? 500 : 0 }) }}>{whens.map(w => <option key={w} value={w}>{whenWords[w]}</option>)}</select>
        {(rule.when === 'every' || rule.when === 'time') && <><Num label="Seconds" value={rule.n} min={1} max={600} change={n => setRule(i, { ...rule, n })}/> seconds</>}
        {rule.when === 'combo' && <><Num label="Points in a row" value={rule.n} min={2} max={100} change={n => setRule(i, { ...rule, n })}/> in a row</>}
        {rule.when === 'score' && <Num label="Score" value={rule.n} min={1} change={n => setRule(i, { ...rule, n })}/>}
        {['touch', 'zap', 'gone', 'half'].includes(rule.when) && <select aria-label="Which character" value={rule.thing} onChange={e => setRule(i, { ...rule, thing: Number(e.target.value) })}>{things(doc)}</select>}
      </div>
      <header>Then</header>
      {rule.then.map((then, k) => <ThenRow key={k} doc={doc} then={then} set={t => setRule(i, { ...rule, then: rule.then.map((x, j) => j === k ? t : x) }, `then-${i}-${k}`)} drop={() => setRule(i, { ...rule, then: rule.then.filter((_, j) => j !== k) })}/>)}
      {rule.then.length < LIMITS.then && <button className="mk-more" onClick={() => setRule(i, { ...rule, then: [...rule.then, newThen('say')] })}><Plus/>And also…</button>}
    </section>)}
    {doc.rules.length < LIMITS.rules && <>
      <button className="mk-more big" onClick={() => change({ ...doc, rules: [...doc.rules, { when: 'touch', thing: 0, n: 0, then: [{ ...newThen('say'), text: 'Hello!' }] }] })}><Plus/>Add a rule</button>
      <div className="mk-ideas"><small>Ideas</small>{ideas.map(([name, make]) => { const rule = make(doc); return rule && <button key={name} onClick={() => change({ ...doc, rules: [...doc.rules, rule] })}>{name}</button> })}</div>
      {doc.rules.some(r => r.then.some(t => t.do === 'gift')) && <p className="mk-note">“Give tokens” does something once this game has a token. Launch one after publishing and choose “Your own rules”.</p>}
    </>}
  </>
}
