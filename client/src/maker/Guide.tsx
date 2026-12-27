import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Brush, ImagePlus, Play } from 'lucide-react'
import { PIX, scenes, styles, type Scene, type Style } from '../../../shared/maker/doc.ts'
import { starterOf } from '../../../shared/maker/starters.ts'
import { problemText } from './api.ts'
import { LiveCover } from './Cover.tsx'
import { wish, type Draft } from './drafts.ts'
import { PixelEditor, SceneArt } from './panels.tsx'
import { drawingFrom } from './picture.ts'
import { Swatch } from './Stage.tsx'
import { sceneWords, styleWords } from './words.ts'
import './maker.css'

const kinds = ['jump', 'kart', 'space', 'doom', 'hopper', 'survivor', 'golf', 'flap', 'catch', 'maze', 'sling', 'whack']
const faces = ['fox', 'cat', 'robot', 'dragon', 'unicorn', 'ninja', 'astronaut', 'superhero', 'penguin', 'alien', 'mage', 'trex', 'cool', 'ghost', 'panda', 'frog', 'donut', 'rocket']
const levels = [['Easy', 'More lives, slower enemies'], ['Just right', 'A fair fight'], ['Hard', 'For people who like losing']] as const
const adjectives = ['Tiny', 'Turbo', 'Midnight', 'Wobbly', 'Golden', 'Sneaky', 'Mega', 'Cosmic'], nouns: Record<string, string> = { jump: 'Dash', kart: 'Derby', space: 'Blaster', doom: 'Escape', hopper: 'Crossing', survivor: 'Swarm', golf: 'Golf', flap: 'Flight', catch: 'Feast', maze: 'Vault', sling: 'Launch', whack: 'Attack' }

// Four questions, each answered with one tap, and the game beside them already shows the answer.
export function Guide({ close, done }: { close: () => void; done: (draft: Draft) => void }) {
  const [step, turn] = useState(0), [kind, sort] = useState('jump'), [art, cast] = useState('fox'), [pixels, draw] = useState<string>(), [scene, place] = useState<Scene>('meadow'), [style, paint] = useState<Style>('toy'), [hard, tune] = useState<0 | 1 | 2>(1), [title, name] = useState('')
  const [drawing, open] = useState(false), [problem, warn] = useState(''), file = useRef<HTMLInputElement>(null), base = useMemo(() => starterOf(kind)!.make(1), [kind]), tapped = base.control === 'tap'
  const draft = useMemo(() => wish({ kind, art, pixels, scene, style, hard, title: '' }), [kind, art, pixels, scene, style, hard]), hint = `${adjectives[(kind.length + art.length * 3 + scene.length) % adjectives.length]} ${art[0].toUpperCase()}${art.slice(1)} ${nouns[kind]}`.slice(0, 32)
  const pick = (id: string) => { const { look } = starterOf(id)!.make(1); sort(id); place(look.scene); paint(look.style); turn(1) }
  const finish = () => done({ ...draft, doc: { ...draft.doc, title: title.trim() || hint } })
  async function bring(picked?: File) { if (!picked) return; warn(''); try { draw(await drawingFrom(picked)) } catch (e) { warn(problemText(e)) } }
  const asks = ['What kind of game?', tapped ? 'Who pops up?' : 'Who is the hero?', 'Where does it happen?', 'Last touches']
  return <section className="mk-guide">
    <header><button aria-label={step ? 'Back' : 'Leave'} onClick={() => step ? turn(step - 1) : close()}><ArrowLeft/></button><ol aria-label={`Step ${step + 1} of 4`}>{asks.map((_, i) => <li key={i} className={i <= step ? 'on' : ''}/>)}</ol></header>
    <div className="mk-ask" key={step}>
      <h1>{asks[step]}</h1>
      {step === 0 && <div className="mk-kinds">{kinds.map(id => { const s = starterOf(id)!; return <button key={id} aria-pressed={kind === id} onClick={() => pick(id)}><img src={`/arcade/made-${id}.webp`} alt="" loading="lazy"/><b>{s.name}</b><small>{s.pitch}</small></button> })}</div>}
      {step === 1 && (drawing ? <PixelEditor data={pixels ?? '.'.repeat(PIX * PIX)} done={data => { if (data && /[^.]/.test(data)) draw(data); open(false) }}/> : <>
        <div className="mk-faces">{faces.map(id => <button key={id} aria-label={id} aria-pressed={!pixels && art === id} onClick={() => { cast(id); draw(undefined) }}><img src={`/stickers/${id}.webp`} alt=""/></button>)}</div>
        <div className="mk-own"><button aria-pressed={!!pixels} onClick={() => open(true)}><Brush/>{pixels ? 'Change drawing' : 'Draw my own'}</button><button onClick={() => file.current!.click()}><ImagePlus/>Use a picture</button>
          <input ref={file} type="file" accept="image/*" hidden aria-label="Picture file" onChange={e => { void bring(e.target.files?.[0]); e.target.value = '' }}/></div>
        {problem && <p role="alert">{problem}</p>}</>)}
      {step === 2 && <><div className="mk-places">{scenes.map(id => <button key={id} aria-pressed={scene === id} onClick={() => place(id)}><SceneArt doc={draft.doc} scene={id}/><b>{sceneWords[id]}</b></button>)}</div>
        <h2>Drawn like</h2><div className="mk-manners">{styles.map(id => <button key={id} aria-pressed={style === id} onClick={() => paint(id)}><Swatch doc={{ ...draft.doc, look: { ...draft.doc.look, style: id } }} art={tapped ? draft.doc.things[0].art : draft.doc.hero.art} size={44}/><b>{styleWords[id][0]}</b></button>)}</div></>}
      {step === 3 && <><label className="mk-field-label">Name your game<input maxLength={32} value={title} placeholder={hint} onChange={e => name(e.target.value)}/></label>
        <h2>How hard should it be?</h2><div className="mk-hardness">{levels.map(([label, note], i) => <button key={label} aria-pressed={hard === i} onClick={() => tune(i as 0 | 1 | 2)}><b>{label}</b><small>{note}</small></button>)}</div></>}
    </div>
    <aside><LiveCover key={JSON.stringify([kind, scene, style, art, pixels?.length, hard])} doc={draft.doc} active/><p><b>{title.trim() || (step ? hint : base.title)}</b>{step ? 'It is already playable.' : 'Tap a kind to begin.'}</p></aside>
    {!drawing && step > 0 && <footer>{step < 3 ? <button className="mk-go" onClick={() => turn(step + 1)}>Next<ArrowRight/></button> : <button className="mk-go" onClick={finish}><Play fill="currentColor"/>Create and play</button>}</footer>}
  </section>
}
