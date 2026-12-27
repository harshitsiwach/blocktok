import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Lock, Plus, Rocket, Trash2, X } from 'lucide-react'
import { coins, inkable, NAME, paceOf, shares, simplePlan, sols, spans, SUPPLY, TICKER, tickerFrom, tickerProblem, ways, type EarnPlan, type Way } from '../../../shared/coin.ts'
import { isSticker } from '../../../shared/maker/stickers.ts'
import { bests, useSocial, type Entry } from '../library.tsx'
import { problemText } from '../maker/api.ts'
import { PayWith } from '../Wallets.tsx'
import { FreeSol } from './act.tsx'
import { planFor, stageText, transact, type Plan, type Stage } from './api.ts'
import { CoinArt } from './Coin.tsx'

// Two clean leading digits read as a target. 1,337 reads as a mistake.
const round = (n: number) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1); return Math.max(1, Math.floor(n / step) * step) }
const NEEDS = 8_000_000, extras = [0, 25, 50, 100] as const, whole = (text: string) => Math.min(1e9, Number(text.replace(/\D/g, '')) || 0)
const ladder = (goal: number): [number, number][] => [[round(goal * .25), 25], [round(goal * .6), 60], [goal, 100]]
export const planText = ({ by, steps }: EarnPlan, goal: number) => by === 'win' ? 'Finish the game for a full reward.' : by === 'steps' ? `Unlock more at ${steps.map(([need]) => need.toLocaleString('en-US')).join(', ')} points.` : by === 'rules' ? 'The game itself gives tokens out as you play.' : `Score ${goal.toLocaleString('en-US')} for a full reward. Lower scores earn a share.`

export function LaunchCoin({ entry, close, done }: { entry: Entry; close: () => void; done: (entry: Entry) => void }) {
  const { token, wallet, open } = useSocial(), box = useRef<HTMLDialogElement>(null), doc = entry.doc!, game = entry.made!.id
  const faces = useMemo(() => [...new Set([doc.hero.art, ...doc.things.map(t => t.art), 'coin', 'gem', 'rocket', 'crown', 'star'])].filter(isSticker).slice(0, 12), [doc])
  const [form, set] = useState(() => ({ name: entry.title.slice(0, NAME), symbol: tickerFrom(entry.title), art: faces[0], tint: inkable[game % inkable.length] as string, days: 30, share: 10, goal: 0 })), [rules, rule] = useState<EarnPlan>(simplePlan)
  const [plan, know] = useState<Plan>(), [purse, read] = useState<number>(), [stage, at] = useState<Stage>(''), [error, warn] = useState(''), [made, finish] = useState(''), [more, expand] = useState(false)
  const best = bests()[entry.target]?.score ?? 0, put = (next: Partial<typeof form>) => { set(f => ({ ...f, ...next })); warn('') }, bend = (next: Partial<EarnPlan>) => { rule(r => ({ ...r, ...next })); warn('') }
  const look = () => void wallet?.balance().then(n => read(Number(n))).catch(() => { /* Checked again before anything is sent. */ })
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  function prepare() {
    warn('')
    planFor(token, game).then(next => { know(next); if (next.gives) bend({ by: 'rules' }); set(f => f.goal ? f : { ...f, goal: round(Math.max(next.par.best, best)) }) }).catch(e => warn(problemText(e)))
    look()
  }
  useEffect(prepare, [wallet?.address])
  const cost = plan?.costs.find(c => c.percent === form.share)?.cost, total = cost === undefined ? undefined : cost + NEEDS, broke = total !== undefined && purse !== undefined && purse < total
  const pace = paceOf(SUPPLY / 100 * form.share, form.days), climbs = rules.steps.every(([need], i, all) => need > 0 && (!i || need > all[i - 1][0]))
  const trouble = !form.name.trim() ? 'Give your token a name' : tickerProblem(form.symbol) || (!plan ? '' : rules.by === 'score' && !(form.goal >= 1) ? 'Set a target score' : rules.by === 'steps' && (!rules.steps.length || !climbs) ? 'Each step needs a higher score' : '')
  const pick = (by: Way) => bend({ by, steps: by === 'steps' ? rules.steps.length ? rules.steps : ladder(form.goal || 1000) : [] })
  async function launch() {
    warn('')
    try {
      const { id } = await transact(token, wallet, '', { game, ...form, goal: Math.max(1, form.goal), plan: rules, name: form.name.trim() }, `Create ${form.symbol} and give ${coins(SUPPLY / 100 * form.share)} of it to players.`, at)
      finish(id!)
      done({ ...entry, made: { ...entry.made!, coin: { id: id!, name: form.name.trim(), symbol: form.symbol, art: form.art, tint: form.tint } } })
    } catch (e) { warn(problemText(e)); look() }
  }
  const leave = () => { if (!stage) close() }
  return <dialog className="sheet-dialog coin-launch" ref={box} aria-label="Launch a token" onCancel={e => { e.preventDefault(); leave() }} onClick={e => { if (e.target === e.currentTarget) leave() }}>
    {made ? <section className="coin-born">
      {Array.from({ length: 28 }, (_, i) => <i key={i} style={{ left: `${(i * 61) % 100}%`, animationDelay: `${(i * 5 % 13) * 85}ms`, background: inkable[i % 6] }}/>)}
      <CoinArt coin={form} spin/>
      <h2>{form.symbol} is live!</h2>
      <p>Players can earn it in {entry.title} right now, and anyone can trade it.</p>
      <button className="sun" onClick={() => { close(); open(`token/${made}`) }}>See your token</button>
      <button className="soft wide" onClick={close}>Done</button>
    </section> : <section>
      <header><h2>Launch a token</h2><button aria-label="Close" disabled={!!stage} onClick={leave}><X/></button></header>
      <p>Like tickets at an arcade: people win {form.symbol || 'them'} by playing {entry.title} well, and can keep or trade what they win. Everything below is filled in for you.</p>
      <div className="coin-preview"><CoinArt coin={form} spin/><div><b>{form.name || 'Your token'}</b><span>{form.symbol || 'TICKER'}</span></div></div>
      <ul className="coin-deal">
        <li><b>{coins(SUPPLY / 100 * form.share)} {form.symbol}</b> for players, spread over {form.days} days</li>
        <li>{plan ? planText(rules, Math.max(1, form.goal)) : 'Our robot player is trying your game to set a fair target…'}</li>
        <li>Costs about <b>{total === undefined ? '…' : `${sols(total)} test SOL`}</b>, which is free and not real money</li>
      </ul>
      <button className="soft coin-more" aria-expanded={more} onClick={() => expand(!more)}>{more ? 'Hide details' : 'Change details'}<ChevronDown/></button>
      {more && <fieldset disabled={!!stage}>
        <div className="coin-pair">
          <label>Name<input maxLength={NAME} value={form.name} onChange={e => put({ name: e.target.value })}/></label>
          <label>Ticker<input maxLength={TICKER} value={form.symbol} autoCapitalize="characters" onChange={e => put({ symbol: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}/></label>
        </div>
        <div className="coin-faces" role="group" aria-label="Picture">{faces.map(art => <button type="button" key={art} aria-label={art} aria-pressed={form.art === art} onClick={() => put({ art })}><img src={`/stickers/${art}.webp`} alt=""/></button>)}</div>
        <div className="coin-tints" role="group" aria-label="Colour">{inkable.map((tint, i) => <button type="button" key={tint} aria-label={`Colour ${i + 1}`} aria-pressed={form.tint === tint} style={{ background: tint }} onClick={() => put({ tint })}/>)}</div>
        <h3>Give players</h3>
        <div className="coin-options" role="group" aria-label="Share for players">{shares.map(n => <button type="button" key={n} aria-pressed={form.share === n} onClick={() => put({ share: n })}><b>{n}%</b><small>{plan ? `${sols(plan.costs.find(c => c.percent === n)!.cost)} SOL` : '…'}</small></button>)}</div>
        <p>You buy these tokens at the opening price and they all go into the player pool. You start with none, so the launch is fair.</p>
        <h3>Make it last</h3>
        <div className="coin-options" role="group" aria-label="How long the pool lasts">{spans.map(n => <button type="button" key={n} aria-pressed={form.days === n} onClick={() => put({ days: n })}><b>{n} days</b><small>{coins(pace.round * form.days / n)} a round</small></button>)}</div>
        <h3>How do players earn it?</h3>
        <div className="item-perks" role="group" aria-label="How players earn">{(Object.keys(ways) as Way[]).map(k => { const off = k === 'rules' && !!plan && !plan.gives; return <button type="button" key={k} disabled={off} aria-pressed={rules.by === k} onClick={() => pick(k)}><b>{ways[k][0]}</b><small>{off ? 'Add a “give tokens” rule in the maker first' : ways[k][1]}</small></button> })}</div>
        {rules.by === 'score' && <><label className="coin-goal">Score for a full reward<input inputMode="numeric" value={form.goal || ''} placeholder={plan ? '1' : 'Testing your game…'} onChange={e => put({ goal: whole(e.target.value) })}/></label>
          <p>{plan ? plan.par.best || best ? <>{plan.par.best > 0 && `Our robot player scored ${plan.par.best.toLocaleString('en-US')}. `}{best > 0 && `Your best is ${best.toLocaleString('en-US')}. `}Lower scores earn a share.</> : 'Our robot could not score in this game. Check that it gives points, or nobody can earn.' : 'Our robot player is trying your game to suggest a target.'}</p></>}
        {rules.by === 'steps' && <div className="coin-steps">{rules.steps.map(([need, percent], i) => { const put = (next: [number, number]) => bend({ steps: rules.steps.map((s, k) => k === i ? next : s) }); return <div key={i}>
          <label>Score<input inputMode="numeric" value={need || ''} onChange={e => put([whole(e.target.value), percent])}/></label><label>Reward<select value={percent} onChange={e => put([need, Number(e.target.value)])}>{[10, 25, 40, 50, 60, 75, 90, 100].map(n => <option key={n} value={n}>{n}%</option>)}</select></label>
          <button type="button" aria-label={`Remove step ${i + 1}`} disabled={rules.steps.length < 2} onClick={() => bend({ steps: rules.steps.filter((_, k) => k !== i) })}><Trash2/></button></div> })}
          {rules.steps.length < 5 && <button type="button" className="soft" onClick={() => bend({ steps: [...rules.steps, [round((rules.steps.at(-1)?.[0] ?? 500) * 1.5), 100]] })}><Plus/>Add a step</button>}</div>}
        <h3>Bonuses</h3>
        <div className="coin-pair even">
          <label>First round each day<select value={rules.first} onChange={e => bend({ first: Number(e.target.value) })}>{extras.map(n => <option key={n} value={n}>{n ? `+${n}%` : 'No bonus'}</option>)}</select></label>
          <label>Players who own your items<select value={rules.owners} onChange={e => bend({ owners: Number(e.target.value) })}>{extras.map(n => <option key={n} value={n}>{n ? `+${n}%` : 'No bonus'}</option>)}</select></label>
        </div>
        <button type="button" className="coin-switch" role="switch" aria-checked={rules.only} onClick={() => bend({ only: !rules.only })}><span>Only item owners can earn<small>Everyone can still play. You can sell items after the launch.</small></span><i/></button>
      </fieldset>}
      <div className="coin-lock"><Lock/><p>Launching is public and permanent. It locks this version of your game so scores stay fair. You can still publish new versions as new games.</p></div>
      {error && <p className="coin-trouble" role="alert">{error}{!plan && <button onClick={prepare}>Try again</button>}</p>}
      {broke && <p className="coin-trouble">You have {sols(purse!)} SOL and need about {sols(total!)}.<FreeSol done={look}/></p>}
      <PayWith/>
      <button className="sun" disabled={!!stage || !!trouble || !plan || broke} onClick={launch}><Rocket/>{stage ? stageText[stage] : trouble || `Launch ${form.symbol}`}</button>
      <small className="coin-cost">Made with pump.fun’s own program on Solana Devnet. Test network only, no real value.</small>
    </section>}
  </dialog>
}
