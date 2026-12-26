import { useEffect, useState, type CSSProperties } from 'react'
import { ArrowLeft, Check, ChevronRight, Eye, EyeOff, Layers, Pencil, Plus, Send, Shuffle, Trophy } from 'lucide-react'
import { MAX_TITLE, VALID_NAME, type Draft, type Remix, type RemixPage } from '../../shared/api.ts'
import { games, type GameId } from '../../shared/catalog.ts'
import { layouts, validLayout, type Layout } from '../../shared/layout.ts'
import { api } from './api.ts'
import { BoardNotice, CodeEntry, GameArt, GameStrip, RankedPilot, ShareLink, useBoard } from './Arcade.tsx'
import { PlayIcon } from './Lobby.tsx'
import { format, type OpenPanel, type Profile } from './profile.ts'
import type { Launch } from './session.ts'
import { RemixActions } from './Social.tsx'
import './studio.css'

const templates = {
  nova:  { title: 'Orbit Switch', label: 'Meteors per wall', options: ['1', '2', '4'],
    hint: 'Plot 12 crystal lanes from left to right. Top is the far left lane. The path loops.' },
  stack: { title: 'Cloud Steps', label: 'Floor goal', options: ['12', '20', '30'],
    hint: 'Set the speed of eight repeating floors. Higher dots make blocks move faster.' },
  reef:  { title: 'Bubble Garden', label: 'Moves', options: ['8', '16', '24'],
    hint: 'Pick a creature, then tap cells to paint the starting reef. Aim for 5,000 points.' },
  beat:  { title: 'Night Signal', label: 'Beat spacing', options: ['Half time', 'On beat', 'Double'],
    hint: 'Write a 16-step loop. Rows are D, F, J, K. Tap a lit pad again for a rest.' },
  hoops: { title: 'Sunset Bounce', label: 'Rim movement', options: ['Fixed', 'Drift', 'Fast'],
    hint: 'Set nine starting positions for the hoop. Top is far left. The sequence plays twice.' },
}

function randomPattern(game: GameId) {
  const { steps, choices } = layouts[game]
  return Array.from({ length: steps }, () => Math.floor(Math.random()*(game === 'beat' ? 4 : choices)))
}

function template(game: GameId): Draft {
  return { game, title: templates[game].title, layout: { setting: layouts[game].settings[1], pattern: randomPattern(game) } }
}

const playCount = (n: number) => `${format(n)} ${n === 1 ? 'play' : 'plays'}`

function Pearl({ color }: { color: number }) {
  return <i className="pearl" style={{ backgroundPosition: `${color*25}% center` }}/>
}

function Composer({ game, layout, change }: { game: GameId; layout: Layout; change: (value: Layout) => void }) {
  const [brush, paint] = useState(0)
  const { pattern, setting } = layout
  const { steps, choices, settings } = layouts[game]
  const { label, hint, options } = templates[game]
  function write(index: number, value: number) {
    const next = [...pattern]
    next[index] = game === 'beat' && next[index] === value ? 4 : value
    change({ ...layout, pattern: next })
  }
  return <>
    <div className="line section-title">{games[game].name}
      <button onClick={() => change({ ...layout, pattern: randomPattern(game) })}><Shuffle/>Shuffle</button>
    </div>
    <p className="note">{hint}</p>
    {game === 'reef' ? <div className="reef-editor">
      <div className="brushes">{['Fish', 'Ray', 'Turtle', 'Jellyfish', 'Star'].map((name,i) =>
        <button key={name} aria-label={name} aria-pressed={brush === i} onClick={() => paint(i)}>
          <Pearl color={i}/>{brush === i && <Check/>}
        </button>)}</div>
      <div className="reef-board">{pattern.map((color, i) =>
        <button key={i} aria-label={`Cell ${i+1}`} onPointerEnter={e=>{if(e.buttons===1 && e.pointerType==='mouse') write(i,brush)}} onClick={() => write(i,brush)}><Pearl color={color}/></button>)}
      </div>
    </div> : <div className={`step-grid grid-${game}`} style={{ '--steps': game === 'beat' ? 8 : steps } as CSSProperties}>
      {pattern.map((value, i) => <div className="step" key={i}>
        {Array.from({ length: game === 'beat' ? 4 : choices }, (_, row) => {
          const n = game === 'stack' ? choices-1-row : row
          return <button key={n} aria-label={`Step ${i+1}, ${game === 'beat' ? 'DFJK'[n] : n+1}`}
            aria-pressed={value === n} onPointerEnter={e=>{if(e.buttons===1 && e.pointerType==='mouse' && value!==n) write(i,n)}} onClick={() => write(i,n)}><i/></button>
        })}
        <small>{i+1}</small>
      </div>)}
    </div>}
    <div className="section-title">{label}</div>
    <div className="segment">
      {options.map((text,i) => <button key={text} aria-pressed={setting === settings[i]}
        onClick={() => change({ ...layout, setting: settings[i] })}>{text}</button>)}
    </div>
  </>
}

interface Props {
  profile: Profile
  open: OpenPanel
  save: (draft: Draft) => void
  game: GameId
  launch: Launch
  initial: string
}

function Editor({ draft, save:store, launch, name, view }: {
  draft: Draft; save: Props['save']; launch: Launch; name: string; view: (code: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const { game, title, layout } = draft
  const [undo,history]=useState<Draft[]>([])
  const [redo,future]=useState<Draft[]>([])
  const [prompt,describe]=useState('')
  const designer=useBoard<{enabled:boolean}>('designer')
  function save(next:Draft) {
    history(prev=>[...prev.slice(-39),draft])
    future([])
    store(next)
  }
  async function generate(){
    setBusy(true)
    warn('')
    try { save(await api<Draft>('designer',{game,prompt},30000)) }
    catch(e){warn((e as Error).message)}
    finally {setBusy(false)}
  }
  const valid = validLayout(game, layout)
  const named = VALID_NAME.test(title.trim())
  async function publish() {
    setBusy(true)
    warn('')
    try {
      const { code } = await api<{ code: string }>('remixes', { ...draft, name })
      view(code)
    } catch (e) {
      warn((e as Error).message)
      setBusy(false)
    }
  }
  return <div className="editor">
    <fieldset disabled={busy} className="draft-controls">
    <div className="line">
      <button disabled={!undo.length} onClick={()=>{future([...redo,draft]);store(undo.at(-1)!);history(undo.slice(0,-1))}}>Undo</button>
      <button disabled={!redo.length} onClick={()=>{history([...undo,draft]);store(redo.at(-1)!);future(redo.slice(0,-1))}}>Redo</button>
    </div>
    <GameStrip game={game} select={id => { if (id !== game) save(template(id)) }}/>
    <label className="section-title" htmlFor="game-title">Game title</label>
    <input id="game-title" maxLength={MAX_TITLE} value={title} onChange={e => save({ ...draft, title: e.target.value })}/>
    {designer.data?.enabled && <details className="network">
      <summary>AI layout assistant</summary>
      <p>Describe a pattern for {games[game].name}. Your prompt is sent to OpenAI. Review the draft before publishing.</p>
      <input maxLength={300} aria-label="Layout description" value={prompt} onChange={e=>describe(e.target.value)}/>
      <button className="secondary" disabled={!prompt.trim()} onClick={generate}>{busy?'Working…':'Generate draft'}</button>
    </details>}
    <Composer game={game} layout={layout} change={layout => save({ ...draft, layout })}/>
    </fieldset>
    <p className="note">{!named ? 'Start with a letter or number. Spaces, - and _ are OK.' :
      !valid ? 'Set at least one note before testing.' : `Draft saved here. Publishing shares this version publicly as ${name}.`}</p>
    {error && <p className="board-error" role="alert">{error}</p>}
    <div className="action-pair">
      <button className="secondary" disabled={!valid || busy} onClick={() => launch(game, { type: 'preview', draft })}><PlayIcon/>Playtest</button>
      <button className="primary" disabled={!valid || !named || busy} onClick={publish}><Send/>{busy ? 'Publishing...' : 'Publish'}</button>
    </div>
  </div>
}

function Gallery({ mine, create, view }: { mine: boolean; create: () => void; view: (code: string) => void }) {
  const board = useBoard<Remix[]>(`remixes${mine ? '?scope=mine' : ''}`)
  return <>
    <CodeEntry type="remix" view={view}/>
    {!board.data ? <BoardNotice {...board}/> : board.data.length ? <div className="board-list">
      {board.data.map(r => <button key={r.code} className="game-row" onClick={() => view(r.code)}>
        <GameArt game={r.game}/><span>{r.title}<small>{r.author} &middot; {playCount(r.plays)}{!r.listed && ' / Link only'}</small></span>
        <ChevronRight/>
      </button>)}
    </div> : <GameArt game="stack">
      <div className="poster-info">
        <span className="eyebrow"><Layers/>Five templates</span>
        <h3>Build a game</h3>
        <p>{mine ? 'Your games will appear here.' : 'Publish the first community game.'}</p>
        <button className="primary small" onClick={create}><Pencil/>Open editor</button>
      </div>
    </GameArt>}
    <p className="note">Community games have their own verified scores. They do not award XP, crystals or testnet tickets.</p>
  </>
}

function Detail({ code, back, launch, edit, open }: {
  code: string; back: () => void; launch: Launch; edit: (draft: Draft) => void; open: OpenPanel
}) {
  const board = useBoard<RemixPage>(`remixes/${code}`)
  const [error, warn] = useState('')
  const r = board.data?.remix
  const leaders = board.data?.leaders
  async function visibility(listed: boolean) {
    try {
      await api(`remixes/${code}/visibility`, { listed })
      warn('')
      board.reload()
    } catch (e) { warn((e as Error).message) }
  }
  return <>
    <button className="back" onClick={back}><ArrowLeft/>Gallery</button>
    {!r ? <BoardNotice {...board}/> : <>
      <GameArt game={r.game}>
        <div className="poster-info">
          <span className="eyebrow">{games[r.game].name} remix</span>
          <h3>{r.title}</h3>
          <p>By {r.handle ? <button className="player-link" onClick={() => open('player',r.handle)}>@{r.handle}</button> : r.author}
            {' '}&middot; {playCount(r.plays)}</p>
          <button className="primary small" onClick={() => launch(r.game, { type: 'remix', remix: r })}><PlayIcon/>Play game</button>
        </div>
      </GameArt>
      {r.listed && <RemixActions code={r.code} title={r.title} open={open}/>}
      <ShareLink type="remix" code={code} game={r.game}/>
      <div className="line remix-tools">
        <button onClick={() => edit({ game: r.game, layout: r.layout, title: r.title })}><Layers/>Remix in editor</button>
        {r.mine && <button onClick={() => visibility(!r.listed)}>{r.listed ? <><EyeOff/>Make link only</> : <><Eye/>List publicly</>}</button>}
      </div>
      {error && <p className="board-error" role="alert">{error}</p>}
      <div className="section-title"><Trophy/>Top scores</div>
      {leaders?.length ? <ol className="rankings">
        {leaders.map((entry,i) => <li key={i} className={entry.me ? 'me' : ''}>
          <i>{i+1}</i>
          <RankedPilot row={entry} open={open}/><b>{format(entry.score)}</b>
        </li>)}
      </ol> : <p className="note">Finish a round to set the first verified score.</p>}
      <p className="note">Community scores only. No official rewards or progression.</p>
    </>}
  </>
}

export function Studio({ profile, save, game, launch, initial, open }: Props) {
  const [tab, select] = useState(initial === 'edit' ? 'Create' : initial === 'mine' ? 'My games' : 'Community')
  const [code, view] = useState(initial === 'edit' || initial === 'mine' ? '' : initial)
  useEffect(() => {
    if (tab === 'Create' && !profile.draft) save(template(game))
  },[tab, profile.draft, game, save])
  function edit(draft?: Draft) {
    if (draft || !profile.draft) save(draft ?? template(game))
    select('Create')
    view('')
  }
  if (code) return <Detail code={code} launch={launch} open={open} edit={edit} back={() => { view(''); select('Community') }}/>
  return <>
    <div className="segment">
      {['Community', 'My games', 'Create'].map(name => <button key={name} aria-pressed={name === tab}
        onClick={() => name === 'Create' ? edit() : select(name)}>{name === 'Create' && <Plus/>}{name}</button>)}
    </div>
    {tab === 'Create'
      ? profile.draft && <Editor draft={profile.draft} save={save} view={view} name={profile.name} launch={launch}/>
      : <Gallery key={tab} mine={tab === 'My games'} view={view} create={() => edit()}/>}
  </>
}
