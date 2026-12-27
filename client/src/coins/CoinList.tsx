import { useEffect, useRef, useState } from 'react'
import { Coins, Rocket } from 'lucide-react'
import { coins, SOL, sols } from '../../../shared/coin.ts'
import { useSocial } from '../library.tsx'
import { problemText } from '../maker/api.ts'
import { holdings, listCoins, stageText, transact, type Coin, type Holding, type Stage } from './api.ts'
import { CoinArt } from './Coin.tsx'

function CoinRow({ coin, children }: { coin: Coin; children?: React.ReactNode }) {
  const { open } = useSocial()
  return <article className="coin-row" style={{ '--tint': coin.tint } as React.CSSProperties}>
    <button onClick={() => open(`token/${coin.id}`)}>
      <CoinArt coin={coin}/>
      <span><b>{coin.name}</b><small>{coin.symbol} / {coin.title}</small></span>
      {coin.market && <em>{sols(coin.market.cap * SOL)} SOL<small>{coin.market.complete ? 'Graduated' : `${(coin.market.sold * 100).toFixed(0)}% sold`}</small></em>}
    </button>
    {children}
  </article>
}

export function CoinList({ find }: { find: string }) {
  const { token, open } = useSocial(), [sort, order] = useState<'top' | 'new'>('top'), [list, set] = useState<Coin[]>([]), [more, setMore] = useState(false), [state, settle] = useState<'loading' | 'ready'>('loading'), [error, warn] = useState(''), page = useRef(0), turn = useRef(0)
  async function load(n: number) {
    const mine = ++turn.current
    settle('loading')
    warn('')
    try {
      const got = await listCoins(token, sort, n, find)
      if (mine !== turn.current) return
      set(old => n ? [...old, ...got.items.filter(c => !old.some(x => x.id === c.id))] : got.items)
      setMore(got.more)
      page.current = n
    } catch (e) { if (mine === turn.current) { warn(problemText(e)); if (!n) set([]) } } finally { if (mine === turn.current) settle('ready') }
  }
  useEffect(() => { void load(0) }, [sort, find])
  return <>
    <header className="section-title"><h2>Tokens you can earn</h2>
      <div className="switch" role="group" aria-label="Sort tokens"><button aria-pressed={sort === 'top'} onClick={() => order('top')}>Top</button><button aria-pressed={sort === 'new'} onClick={() => order('new')}>New</button></div></header>
    {!!list.length && <div className="coin-rows">{list.map(c => <CoinRow key={c.id} coin={c}/>)}</div>}
    {state === 'loading' && !list.length && <div className="coin-rows" role="status" aria-label="Loading tokens">{[1, 2, 3, 4].map(i => <i className="coin-ghost" key={i}/>)}</div>}
    {error && <div className="notice"><p role="alert">{error}</p><button className="soft" onClick={() => void load(0)}>Try again</button></div>}
    {state === 'ready' && !list.length && !error && <div className="notice"><Coins/><p>{find ? 'No tokens match that yet.' : 'No tokens yet. Publish a game, then launch the first one.'}</p><button className="sun" onClick={() => open('create')}><Rocket/>Make a game</button></div>}
    {more && <button className="soft wide" disabled={state === 'loading'} onClick={() => void load(page.current + 1)}>{state === 'loading' ? 'Loading…' : 'More tokens'}</button>}
  </>
}

function Held({ coin, after }: { coin: Holding; after: () => void }) {
  const { token, wallet, say } = useSocial(), [stage, at] = useState<Stage>('')
  async function claim() {
    try { const got = await transact(token, wallet, `/${coin.id}/claim`, {}, `Receive the ${coin.symbol} you earned.`, at); say(`${coins(got.amount ?? coin.unclaimed)} ${coin.symbol} is in your wallet`) } catch (e) { say(problemText(e)) }
    after()
  }
  return <CoinRow coin={coin}>
    <footer><p><b>{coins(coin.held)}</b> in wallet{coin.moving > 0 && <> / {coins(coin.moving)} on its way</>}</p>
      {coin.unclaimed > 0 && <button className="sun" disabled={!!stage} onClick={claim}>{stage ? stageText[stage] : `Claim ${coins(coin.unclaimed)}`}</button>}</footer>
  </CoinRow>
}

// Shown on the profile once there is something to show.
export function MyCoins({ address, refresh }: { address?: string; refresh: unknown }) {
  const { token, wallet } = useSocial(), [list, set] = useState<Holding[]>([]), load = () => { if (address) void holdings(token, address, wallet?.address).then(got => set(got.items)).catch(() => {}) }
  useEffect(load, [address, wallet?.address, refresh])
  const earned = list.filter(c => !c.mine), made = list.filter(c => c.mine)
  return <>{[['Tokens you earned', earned], ['Tokens you launched', made]].map(([title, coins]) => !!coins.length && <section className="my-coins" key={title as string}><h2>{title as string}</h2>{(coins as Holding[]).map(c => <Held key={c.id} coin={c} after={load}/>)}</section>)}</>
}
