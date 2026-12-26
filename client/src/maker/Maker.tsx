import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy, Download, Flag, Ghost, LayoutGrid, Palette, PersonStanding, Play, Redo2, Rocket, Sparkles, Trash2, TriangleAlert, Undo2, Upload } from 'lucide-react'
import { LIMITS, problems, type Creation } from '../../../shared/maker/doc.ts'
import { starters } from '../../../shared/maker/starters.ts'
import { SAMPLE_SEED } from '../../../shared/official.ts'
import type { Token } from '../Posts.tsx'
import { ask, needsProof, problemText, Verify, type Game } from './api.tsx'
import { LiveCover, Poster } from './Cover.tsx'
import { download, dropDraft, fromStarter, loadDrafts, newDraft, reshuffle, saveDraft, surprise, upload, type Draft } from './drafts.ts'
import { CastPanel, HeroPanel, LookPanel, RulesPanel } from './panels.tsx'
import { goalText, Player } from './Player.tsx'
import { Stage, type Brush } from './Stage.tsx'
import './maker.css'

const ago = (time: number) => {
  const m = Math.floor((Date.now() - time) / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : `${Math.floor(m / 1440)}d ago`
}
const samples = starters.map(s => ({ ...s, doc: s.make(SAMPLE_SEED), cover: s.id.startsWith('blank') ? undefined : `/arcade/made-${s.id}.webp` }))

export default function Maker({ token, route, go }: { token: Token; route: string; go: (hash: string) => void }) {
  const [drafts, set] = useState(loadDrafts)
  const draft = drafts.find(d => d.id === route)
  useEffect(() => { set(loadDrafts()) }, [route])
  const open = (d: Draft) => { saveDraft(d); set(loadDrafts()); go(`create/${d.id}`) }
  if (draft) return <Editor key={draft.id} first={draft} token={token} close={() => go('create')} go={go}/>
  return <MakerHome drafts={drafts} open={open} drop={id => { dropDraft(id); set(loadDrafts()) }}/>
}

function MakerHome({ drafts, open, drop }: { drafts: Draft[]; open: (d: Draft) => void; drop: (id: string) => void }) {
  const [error, warn] = useState(''), [sure, ask] = useState('')
  const file = useRef<HTMLInputElement>(null)
  async function read(list: FileList | null) {
    if (!list?.[0]) return
    try { open(newDraft(await upload(list[0]))) } catch (e) { warn(problemText(e)) }
  }
  return <section className="mk-home">
    <header className="mk-hero">
      <div>
        <h1>Make a game</h1>
        <p>Pick a type, change anything, publish it to everyone. No code.</p>
        <div className="mk-hero-actions">
          <button className="mk-go" onClick={() => open(surprise())}><Sparkles/>Surprise me</button>
          <button className="mk-ghost" onClick={() => file.current!.click()}><Upload/>Upload a game file</button>
          <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Game file" onChange={e => { void read(e.target.files); e.target.value = '' }}/>
        </div>
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="mk-parade" aria-hidden="true">{['fox', 'invader', 'donut', 'rocket', 'dragon', 'cool', 'gem', 'ghost'].map(id => <img key={id} src={`/stickers/${id}.webp`} alt=""/>)}</div>
    </header>
    {!!drafts.length && <>
      <h2>Your drafts</h2>
      <div className="mk-drafts">{drafts.map(d => <article key={d.id}>
        <button onClick={() => open({ ...d, edited: Date.now() })}><Poster doc={d.doc}/><b>{d.doc.title}</b><small>{ago(d.edited)}</small></button>
        {sure === d.id ? <span className="mk-sure"><button onClick={() => drop(d.id)}>Delete</button><button onClick={() => ask('')}>Keep</button></span>
          : <button className="bin" aria-label={`Delete ${d.doc.title}`} onClick={() => ask(d.id)}><Trash2/></button>}
      </article>)}</div>
    </>}
    <h2>Start with a type</h2>
    <div className="mk-starters">{samples.map((s, i) => <button key={s.id} style={{ animationDelay: `${Math.min(i, 9) * 35}ms` }} onClick={() => open(fromStarter(s.id))}>
      <Poster doc={s.doc} id={`starter-${s.id}`} src={s.cover}/><span><small>{s.type}</small><b>{s.name}</b><i>{s.pitch}</i></span>
    </button>)}</div>
  </section>
}

const tabs = [['level', 'Level', LayoutGrid], ['hero', 'Hero', PersonStanding], ['cast', 'Characters', Ghost], ['look', 'Look', Palette], ['rules', 'Rules', Flag]] as const
type Tab = (typeof tabs)[number][0]

function Editor({ first, token, close, go }: { first: Draft; token: Token; close: () => void; go: (hash: string) => void }) {
  const [draft, setDraft] = useState(first), { doc } = draft
  const [past, setPast] = useState<Creation[]>([]), [future, setFuture] = useState<Creation[]>([])
  const [tab, show] = useState<Tab>('level'), [who, focus] = useState<number | null>(null)
  const [brush, setBrush] = useState<Brush>(() => doc.things.length ? { kind: 'thing', index: 0 } : { kind: 'tile', tile: '#' })
  const [testing, test] = useState(false), [sharing, share] = useState(false), [full, warnFull] = useState(false)
  const now = useRef(draft), group = useRef({ key: '', time: 0 })
  now.current = draft

  useEffect(() => {
    if (draft === first) return
    const id = setTimeout(() => warnFull(!saveDraft({ ...draft, edited: Date.now() })), 350)
    return () => clearTimeout(id)
  }, [draft])
  useEffect(() => () => { if (now.current !== first) saveDraft({ ...now.current, edited: Date.now() }) }, [])

  function change(next: Creation, key = '') {
    const { doc: before } = now.current, time = Date.now()
    // One brush stroke or slider drag should be one undo step.
    if (!key || key !== group.current.key || time - group.current.time > (key.startsWith('stroke') ? 1e5 : 900)) setPast(list => [...list.slice(-59), before])
    group.current = { key, time }
    setFuture([])
    now.current = { ...now.current, doc: next }
    setDraft(now.current)
  }
  function travel(back: boolean) {
    const from = back ? past : future, target = from.at(-1)
    if (!target) return
    group.current.key = ''
    if (back) { setPast(past.slice(0, -1)); setFuture([...future, doc]) } else { setFuture(future.slice(0, -1)); setPast([...past, doc]) }
    now.current = { ...now.current, doc: target }
    setDraft(now.current)
    if (brush.kind === 'thing' && brush.index >= target.things.length) setBrush({ kind: 'pan' })
    if (who !== null && who >= target.things.length) focus(null)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (testing || sharing || !(e.ctrlKey || e.metaKey) || (e.target as Element).closest('input,textarea')) return
      if (e.key === 'z' || e.key === 'y') { e.preventDefault(); travel(e.key === 'z' && !e.shiftKey) }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const mixer = !draft.starter.startsWith('blank') && samples.find(s => s.id === draft.starter)?.doc.control === doc.control

  if (testing) return <div className="mk-full"><Player doc={doc} test exit={() => test(false)} exitLabel="Back to editor"
    actions={<button className="mk-ghost" onClick={() => { test(false); share(true) }}><Rocket/>Publish</button>}/></div>
  return <section className={`mk-editor on-${tab}`}>
    <header className="mk-bar">
      <button aria-label="Back to my games" onClick={close}><ArrowLeft/></button>
      <input aria-label="Game title" maxLength={LIMITS.title} value={doc.title} placeholder="Name your game" onChange={e => change({ ...doc, title: e.target.value }, 'title')}/>
      <span className="mk-history">
        <button aria-label="Undo" disabled={!past.length} onClick={() => travel(true)}><Undo2/></button>
        <button aria-label="Redo" disabled={!future.length} onClick={() => travel(false)}><Redo2/></button>
      </span>
      <button className="mk-test" onClick={() => test(true)}><Play fill="currentColor"/>Test</button>
      <button className="mk-publish" aria-label="Publish" onClick={() => share(true)}><Rocket/><span>Publish</span></button>
    </header>
    {full && <p className="mk-full-note" role="alert"><TriangleAlert/>This browser is out of space. Delete old drafts or save this game as a file.</p>}
    <nav className="mk-nav" aria-label="Editor">{tabs.map(([id, name, Icon]) => <button key={id} data-tab={id} aria-pressed={tab === id} onClick={() => { show(id); if (id === 'cast') focus(null) }}><Icon/>{name}</button>)}</nav>
    {tab === 'level'
      ? <Stage doc={doc} brush={brush} setBrush={setBrush} change={change} shuffle={mixer ? () => change(reshuffle(draft)) : undefined} addThing={() => { show('cast'); focus(-1) }}/>
      : <>
        <div className="mk-panel" key={tab}>
          {tab === 'hero' && <HeroPanel doc={doc} change={change}/>}
          {tab === 'cast' && <CastPanel doc={doc} change={change} open={who} show={i => { focus(i); if (i !== null && i >= 0) setBrush({ kind: 'thing', index: i }) }}/>}
          {tab === 'look' && <LookPanel doc={doc} change={change}/>}
          {tab === 'rules' && <RulesPanel doc={doc} change={change}/>}
          {tab === 'cast' && who !== null && who >= 0 && !doc.places.some(([i]) => i === who) && !doc.waves.some(w => w.thing === who) && <button className="mk-place" onClick={() => show('level')}><LayoutGrid/>Place it in the level</button>}
        </div>
        <div className="mk-watch"><LiveCover doc={doc} active/><small>Live preview. The game is playing itself.</small></div>
      </>}
    {sharing && <Publish draft={draft} token={token} change={change} close={() => share(false)} go={go} linked={from => { now.current = { ...now.current, from }; setDraft(now.current); saveDraft(now.current) }}/>}
  </section>
}

function Publish({ draft, token, change, close, go, linked }: { draft: Draft; token: Token; change: (next: Creation, key?: string) => void; close: () => void; go: (hash: string) => void; linked: (from: string) => void }) {
  const { doc } = draft, [busy, lock] = useState(false), [error, warn] = useState(''), [proof, need] = useState(false), [made, publish] = useState<Game | null>(null), [copied, copy] = useState(false)
  const box = useRef<HTMLDialogElement>(null), issues = [...(doc.title.trim() ? [] : ['Give your game a name.']), ...problems(doc)]
  const live = draft.from?.startsWith('live:') ? draft.from.slice(5) : '', parent = draft.from && !live ? Number(draft.from) : undefined
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  async function send(update: boolean) {
    lock(true)
    warn('')
    try {
      const { items: [game] } = update ? await ask<Game>(token, `/${live}`, 'PUT', { doc }) : await ask<Game>(token, '', 'POST', { doc, parent })
      publish(game)
      linked(`live:${game.id}`)
    } catch (e) { if (needsProof(e)) need(true); else warn(problemText(e)) } finally { lock(false) }
  }
  const link = made ? `${location.origin}${location.pathname}#game/${made.id}` : ''
  return <dialog className="mk-dialog" ref={box} aria-label="Publish" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div>
      {made ? <div className="mk-made">
        {Array.from({ length: 26 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 9) * 60}ms`, background: ['#ffca29', '#ff5f8f', '#51dffb', '#7dff9a'][i % 4] }}/>)}
        <Poster doc={made.doc}/>
        <h2>{made.title} is live!</h2>
        <p>It is in everyone’s Games feed now.</p>
        <button className="mk-go" onClick={() => go(`game/${made.id}`)}><Play fill="currentColor"/>See it in Games</button>
        <button className="mk-ghost" onClick={() => void navigator.clipboard.writeText(link).then(() => copy(true), () => warn(link))}>{copied ? <><Check/>Link copied</> : <><Copy/>Copy link</>}</button>
        {error && <p role="alert">{error}</p>}
        <button className="mk-quiet" onClick={close}>Keep editing</button>
      </div> : <>
        <h2>Publish your game</h2>
        <Poster doc={doc}/>
        <label className="mk-field-label">Name<input maxLength={LIMITS.title} value={doc.title} onChange={e => change({ ...doc, title: e.target.value }, 'title')}/></label>
        <label className="mk-field-label">What do players do?<textarea rows={2} maxLength={LIMITS.about} value={doc.about} placeholder={goalText(doc)} onChange={e => change({ ...doc, about: e.target.value }, 'about')}/></label>
        {issues.map(text => <p className="mk-issue" key={text}><TriangleAlert/>{text}</p>)}
        {proof && <Verify token={token} why="to publish" done={() => { need(false); void send(!!live) }}/>}
        {error && <p role="alert">{error}</p>}
        {!proof && <button className="mk-go" disabled={busy || !!issues.length} onClick={() => send(!!live)}><Rocket/>{busy ? 'Publishing…' : live ? 'Update published game' : 'Publish'}</button>}
        {live && !proof && <button className="mk-quiet" disabled={busy || !!issues.length} onClick={() => send(false)}>Publish as a new game</button>}
        <div className="mk-pair"><button className="ghost" onClick={() => download(doc)}><Download/>Save as file</button><button className="ghost" onClick={close}>Not yet</button></div>
        <small>Published games are public and anyone can remix them.</small>
      </>}
    </div>
  </dialog>
}
