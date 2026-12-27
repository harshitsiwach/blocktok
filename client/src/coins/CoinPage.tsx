import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import { ArrowLeft, Check, Coins, Copy, ExternalLink, Gamepad2, Gift, Play, Rocket, Share2, ShoppingBag, Trophy, Wallet } from 'lucide-react'
import { coins, crowds, preview, SLIPPAGE, SOL, sols, UNIT, type Crowd } from '../../../shared/coin.ts'
import { entryOf, useSocial } from '../library.tsx'
import { ask, problemText, type Game } from '../maker/api.ts'
import { parseSOL } from '../sol.ts'
import { PayWith } from '../Wallets.tsx'
import { Trouble, useAction } from './act.tsx'
import { explore, getCoin, lookAtDrop, stageText, transact, type CoinDetail, type Drop } from './api.ts'
import { CoinArt } from './Coin.tsx'
import { planText } from './LaunchCoin.tsx'

// 0.00000000034 is unreadable. Exchanges write how many zeros there are instead: 0.0₉34.
function Tiny({ price }: { price: number }) {
  if (price >= .001) return <>{price.toLocaleString('en-US', { maximumSignificantDigits: 4 })}</>
  const [digits, power] = price.toExponential(2).split('e-')
  return <span aria-label={price.toFixed(Number(power) + 2)}>0.0<sub>{Number(power) - 1}</sub>{digits.replace('.', '').replace(/0+$/, '') || 0}</span>
}

function Chart({ prices, now }: { prices: [number, number][]; now?: number }) {
  const list = now && prices.length ? [...prices, [Date.now(), now] as [number, number]] : prices
  if (list.length < 2) return <div className="coin-chart empty"><p>The price line starts with the first trade.</p></div>
  const [t0] = list[0], span = Math.max(1, list.at(-1)![0] - t0), low = Math.min(...list.map(p => p[1])), room = Math.max(...list.map(p => p[1])) - low
  // The price holds until the next trade, so the line moves in steps.
  const at = list.map(([t, p]) => [(t - t0) / span * 100, room ? 36 - (p - low) / room * 32 : 22]), line = at.map(([x, y], i) => i ? `H${x.toFixed(2)}V${y.toFixed(2)}` : `M0 ${y.toFixed(2)}`).join('')
  const change = (list.at(-1)![1] / list[0][1] - 1) * 100
  return <div className={`coin-chart ${change < 0 ? 'down' : ''}`}>
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`Price ${change < 0 ? 'down' : 'up'} ${Math.abs(change).toFixed(1)} percent since launch`}><path className="fill" d={`${line}V40H0Z`}/><path className="line" d={line}/></svg>
    <b>{room ? `${change >= 0 ? '+' : ''}${change.toFixed(1)}% since launch` : 'No trades yet'}</b>
  </div>
}

function Trade({ coin, after }: { coin: CoinDetail; after: () => void }) {
  const { token, wallet, say } = useSocial(), [side, flip] = useState<'buy' | 'sell'>('buy'), [text, type] = useState(''), [purse, read] = useState<number>(), { stage, error, run, warn } = useAction(after)
  useEffect(() => { let live = true; void wallet?.balance().then(n => { if (live) read(Number(n)) }).catch(() => {}); return () => { live = false } }, [wallet?.address, stage === ''])
  const { market, symbol, id } = coin, buying = side === 'buy', amount = (() => { try { return buying ? Number(parseSOL(text)) : Math.floor(Number(text.replace(/,/g, '')) * UNIT) || 0 } catch { return 0 } })()
  if (!market) return <section className="coin-card"><h2>Trade</h2><p>Solana Devnet is not answering. The price will be back soon.</p></section>
  const { out, impact } = preview(side, amount, market), closed = market.complete && !market.pool, short = !buying && amount > coin.held
  const submit = () => run(async at => {
    if (!amount) throw Error(buying ? 'Enter how much SOL to spend.' : `Enter how much ${symbol} to sell.`)
    if (short) throw Error(`You only have ${coins(coin.held)} ${symbol}.`)
    const got = await transact(token, wallet, `/${id}/trade`, { side, amount }, buying ? `Buy about ${coins(out)} ${symbol} for ${sols(amount)} SOL.` : `Sell ${coins(amount)} ${symbol} for about ${sols(out)} SOL.`, at)
    say(buying ? `You bought about ${coins(got.out ?? out)} ${symbol}` : `You sold for about ${sols(got.out ?? out)} SOL`)
    type('')
  })
  return <section className="coin-card trade">
    <div className="switch" role="group" aria-label="Trade"><button aria-pressed={buying} onClick={() => { flip('buy'); type(''); warn('') }}>Buy</button><button aria-pressed={!buying} onClick={() => { flip('sell'); type(''); warn('') }}>Sell</button></div>
    <form onSubmit={e => { e.preventDefault(); void submit() }}>
      <label>{buying ? 'Spend' : 'Sell'}<span><input inputMode="decimal" autoComplete="off" placeholder="0" value={text} aria-label={buying ? 'Amount in SOL' : `Amount of ${symbol}`} onChange={e => type(e.target.value.replace(/[^\d.,]/g, '').slice(0, 20))}/><b>{buying ? 'SOL' : symbol}</b></span></label>
      <div className="coin-quick">{buying ? [.01, .05, .1].map(n => <button type="button" key={n} onClick={() => type(String(n))}>{n}</button>) : [25, 50, 100].map(n => <button type="button" key={n} disabled={!coin.held} onClick={() => type(String(Math.floor(coin.held * n / 100) / UNIT))}>{n === 100 ? 'All' : `${n}%`}</button>)}
        <small>You have {buying ? purse === undefined ? '…' : `${sols(purse)} SOL` : coins(coin.held)}</small></div>
      <p className="coin-out">You get about <b>{buying ? `${coins(out)} ${symbol}` : `${sols(out)} SOL`}</b>{impact > .1 && <small>This trade moves the price a lot.</small>}</p>
      <button className="sun" disabled={!!stage || closed}>{stage ? stageText[stage] : closed ? 'Waiting for the trading pool' : buying ? `Buy ${symbol}` : `Sell ${symbol}`}</button>
      <Trouble text={error}/>
      <PayWith label={buying ? 'Paying with' : 'Money goes to'}/>
      <small>Cancels itself if the price moves more than {SLIPPAGE}%. {market.fee / 100}% goes to pump.fun and the creator.</small>
    </form>
  </section>
}

function Earn({ coin, after }: { coin: CoinDetail; after: () => void }) {
  const { token, wallet, say, play, shop } = useSocial(), { pool, plan, symbol, id, unclaimed, moving } = coin, { stage, error, run } = useAction(after), [opening, open] = useState(false)
  const start = async (e: MouseEvent, items?: boolean) => {
    const at = { clientX: e.clientX, clientY: e.clientY }
    open(true)
    try { const entry = entryOf((await ask<Game>(token, `/${coin.game}`)).items[0]); if (items) shop(entry); else play(entry, at) } catch (e) { say(problemText(e)) } finally { open(false) }
  }
  const claim = () => run(async at => {
    const got = await transact(token, wallet, `/${id}/claim`, {}, `Receive the ${symbol} you earned.`, at)
    say(`${coins(got.amount ?? unclaimed)} ${symbol} is in your wallet`)
  })
  return <section className="coin-card earn">
    <header><h2>Play and earn</h2><CoinArt coin={coin}/></header>
    {pool && pool.round > 0 ? <>
      <p>{planText(plan, coin.goal)} A full reward is <b>{coins(pool.round)} {symbol}</b>, up to five times a day.</p>
      {(plan.first > 0 || plan.owners > 0 || plan.only) && <ul className="earn-extra">{plan.only && <li>Only players who own an item earn</li>}{plan.first > 0 && <li>+{plan.first}% on your first round each day</li>}{plan.owners > 0 && <li>+{plan.owners}% if you own an item</li>}</ul>}
      <div className="coin-bar" role="img" aria-label={`${Math.round(pool.left / pool.total * 100)} percent of the player pool left`}><i style={{ width: `${pool.left / pool.total * 100}%` }}/></div>
      <small>{coins(pool.left)} of {coins(pool.total)} left for players</small>
    </> : <p>{pool ? 'The player pool is empty. Anyone can add to it.' : 'The player pool could not be read just now.'}</p>}
    <button className="sun" disabled={opening} onClick={e => void start(e)}><Play fill="currentColor"/>{coin.mine ? 'Play your game' : 'Play to earn'}</button>
    {coin.items > 0 && <button className="night" disabled={opening} onClick={e => void start(e, true)}><ShoppingBag/>{coin.mine ? 'Your shop' : `See ${coin.items === 1 ? 'the item' : `${coin.items} items`}`}</button>}
    {coin.mine && <small>Creators don’t earn from their own game.</small>}
    {(unclaimed > 0 || moving > 0) && <div className="coin-claim">
      <p>{unclaimed > 0 ? <><b>{coins(unclaimed)} {symbol}</b> ready to claim</> : <><b>{coins(moving)} {symbol}</b> on its way</>}</p>
      {unclaimed > 0 && <button className="sun" disabled={!!stage} onClick={claim}>{stage ? stageText[stage] : 'Claim'}</button>}
      <Trouble text={error}/>
      {unclaimed > 0 && <PayWith label="Goes to"/>}
      {unclaimed > 0 && !coin.held && <small>The first claim opens a token account for about 0.002 test SOL.</small>}
    </div>}
  </section>
}

function Creator({ coin, after }: { coin: CoinDetail; after: () => void }) {
  const { token, wallet, say } = useSocial(), fees = useAction(after), pool = useAction(after), [text, type] = useState('')
  return <section className="coin-card creator">
    {coin.mine && <>
      <h2>Your token</h2>
      <p>You have earned <b>{sols(coin.fees)} SOL</b> in trading fees.</p>
      <button className="soft" disabled={!!fees.stage || !coin.fees} onClick={() => fees.run(async at => { await transact(token, wallet, `/${coin.id}/collect`, {}, 'Collect your trading fees.', at); say('Fees are in your wallet') })}><Wallet/>{fees.stage ? stageText[fees.stage] : 'Collect fees'}</button>
      <Trouble text={fees.error}/>
    </>}
    <form onSubmit={e => { e.preventDefault(); void pool.run(async at => {
      const amount = Math.floor(Number(text.replace(/,/g, '')) * UNIT)
      if (!(amount >= UNIT)) throw Error('Add at least 1 token.')
      if (amount > coin.held) throw Error(`You only have ${coins(coin.held)} ${coin.symbol}.`)
      await transact(token, wallet, `/${coin.id}/deposit`, { amount }, `Give ${coins(amount)} ${coin.symbol} to players. This cannot be undone.`, at)
      type('')
      say(`${coins(amount)} ${coin.symbol} added for players`)
    }) }}>
      <h2>Add to the player pool</h2>
      <p>Only players can take tokens out of the pool, by scoring.</p>
      <label><span><input inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`${coin.symbol} to add`} value={text} onChange={e => type(e.target.value.replace(/[^\d.,]/g, '').slice(0, 20))}/><b>{coin.symbol}</b></span></label>
      <button className="soft" disabled={!!pool.stage || !text}>{pool.stage ? stageText[pool.stage] : 'Add tokens'}</button>
      <Trouble text={pool.error}/>
    </form>
  </section>
}

// Thank players directly: every one of them can claim their part whenever they like.
function Reward({ coin, after }: { coin: CoinDetail; after: () => void }) {
  const { token, wallet, say } = useSocial(), { stage, error, run, warn } = useAction(after), [to, pick] = useState<Crowd>('top'), [text, type] = useState(''), [plan, show] = useState<Drop | string>('')
  const amount = Math.floor(Number(text.replace(/,/g, '')) * UNIT) || 0, short = amount > coin.held
  useEffect(() => {
    show('')
    if (amount < UNIT || short) return
    let live = true
    const id = setTimeout(() => lookAtDrop(token, coin.id, to, amount).then(got => { if (live) show(got) }, e => { if (live) show(problemText(e)) }), 450)
    return () => { live = false; clearTimeout(id) }
  }, [to, amount, short])
  return <section className="coin-card reward"><h2><Gift/>Reward your players</h2>
    <p>Send some of your own {coin.symbol} to the people who played. They claim it here, on top of what they earned.</p>
    <div className="item-perks" role="group" aria-label="Who gets it">{(Object.keys(crowds) as Crowd[]).map(k => <button type="button" key={k} aria-pressed={to === k} onClick={() => { pick(k); warn('') }}><b>{crowds[k][0]}</b><small>{crowds[k][1]}</small></button>)}</div>
    <form onSubmit={e => { e.preventDefault(); void run(async at => {
      const { people } = await transact(token, wallet, `/${coin.id}/drop`, { to, amount }, `Give ${coins(amount)} ${coin.symbol} to your players. This cannot be undone.`, at)
      type('')
      say(`${people} ${people === 1 ? 'player' : 'players'} can claim ${coin.symbol} now`)
    }) }}>
      <label><span><input inputMode="decimal" autoComplete="off" placeholder="0" aria-label={`${coin.symbol} to give`} value={text} onChange={e => type(e.target.value.replace(/[^\d.,]/g, '').slice(0, 20))}/><b>{coin.symbol}</b></span></label>
      <small>{!coin.held ? `You have no ${coin.symbol} yet. Buy some first.` : short ? `You only have ${coins(coin.held)} ${coin.symbol}.` : typeof plan === 'string' ? plan || `You have ${coins(coin.held)} ${coin.symbol}.` : plan.each === plan.most ? `${plan.people} ${plan.people === 1 ? 'player gets' : 'players get'} ${coins(plan.each)} ${coin.symbol} each.` : `${plan.people} players get between ${coins(plan.each)} and ${coins(plan.most)} ${coin.symbol}.`}</small>
      <button className="soft" disabled={!!stage || short || typeof plan === 'string'}>{stage ? stageText[stage] : 'Send it'}</button>
      <Trouble text={error}/>
    </form>
  </section>
}

export function CoinPage({ id, go }: { id: string; go: (hash: string) => void }) {
  const { session, token, wallet, say, launching, changed } = useSocial(), [coin, set] = useState<CoinDetail>(), [error, warn] = useState(''), [copied, copy] = useState(false), { me } = session, address = wallet?.address
  const load = useCallback(() => getCoin(token, id, me, address).then(next => { set(next); warn('') }).catch(e => warn(problemText(e))), [token, id, me, address])
  useEffect(() => {
    void load()
    const timer = setInterval(() => { if (!document.hidden) void load() }, 12_000)
    return () => clearInterval(timer)
  }, [load, launching, changed])
  const graduate = useAction(() => void load())
  if (!coin) return <section className="page coin-page"><button className="quiet" onClick={() => go('explore/tokens')}><ArrowLeft/>All tokens</button>
    {error ? <div className="notice"><p role="alert">{error}</p><button className="soft" onClick={() => void load()}>Try again</button></div> : <div className="coin-loading" role="status"><CoinArt coin={{ art: 'coin', tint: '#ffca29' }} spin/><p>Loading token…</p></div>}</section>
  const { market, symbol, name, mint } = coin, after = () => void load()
  const share = () => {
    const url = `${location.origin}${location.pathname}#token/${id}`
    if (navigator.share && matchMedia('(pointer: coarse)').matches) void navigator.share({ title: name, text: `Earn ${symbol} by playing ${coin.title}`, url }).catch(() => {})
    else void navigator.clipboard.writeText(url).then(() => say('Link copied'), () => say(url))
  }
  return <section className="page coin-page" style={{ '--tint': coin.tint } as React.CSSProperties}>
    <button className="quiet" onClick={() => go('explore/tokens')}><ArrowLeft/>All tokens</button>
    <header className="coin-head">
      <CoinArt coin={coin} spin/>
      <div><h1>{name}</h1><p><b>{symbol}</b> by {coin.mine ? 'you' : coin.by}<em>Solana Devnet</em></p></div>
      <dl><div><dt>Price</dt><dd>{market ? <Tiny price={market.price}/> : '…'}<small>SOL</small></dd></div><div><dt>Market cap</dt><dd>{market ? sols(market.cap * SOL) : '…'}<small>SOL</small></dd></div></dl>
      <button aria-label="Share token" title="Share" onClick={share}><Share2/></button>
    </header>
    <div className="coin-columns">
      <div>
        <Earn coin={coin} after={after}/>
        <Trade coin={coin} after={after}/>
        {coin.mine && <Reward coin={coin} after={after}/>}
        {(coin.mine || coin.held > 0) && <Creator coin={coin} after={after}/>}
      </div>
      <div>
        <section className="coin-card">
          <Chart prices={coin.prices} now={market?.price}/>
          {market && <div className="coin-curve">
            <p>{market.pool ? <><Check/>Graduated. It trades on PumpSwap now.</> : market.complete ? <><Rocket/>Sold out. It is ready to graduate.</> : <>Sold on the curve <b>{(market.sold * 100).toFixed(1)}%</b></>}</p>
            {!market.pool && <div className="coin-bar" role="img" aria-label={`${(market.sold * 100).toFixed(1)} percent sold`}><i style={{ width: `${Math.max(1, market.sold * 100)}%` }}/></div>}
            {!market.complete && <small>At 100% the token graduates and trading moves to PumpSwap.</small>}
            {market.complete && !market.pool && <><button className="sun" disabled={!!graduate.stage} onClick={() => graduate.run(async at => { await transact(token, wallet, `/${id}/graduate`, {}, `Open the PumpSwap trading pool for ${symbol}.`, at); say(`${symbol} graduated`) })}>{graduate.stage ? stageText[graduate.stage] : 'Open the trading pool'}</button><small>Anyone can do this. It only costs the network fee.</small><Trouble text={graduate.error}/></>}
          </div>}
        </section>
        <section className="coin-card coin-board">
          <h2><Trophy/>Top players</h2>
          {coin.board.length ? <ol>{coin.board.map((b, i) => <li key={i} className={b.mine ? 'me' : ''}><span>{i + 1}</span><b>{b.mine ? 'You' : b.by}</b><em>{b.score.toLocaleString('en-US')}</em><small>{coins(b.earned)} {symbol}</small></li>)}</ol> : <p>Nobody has a checked score yet. Be the first.</p>}
        </section>
        <section className="coin-card coin-facts">
          <h2><Coins/>How this token works</h2>
          <dl>
            <div><dt>Supply</dt><dd>1 billion, fixed</dd></div>
            <div><dt>Sold on the curve</dt><dd>79.3%</dd></div>
            <div><dt>PumpSwap pool</dt><dd>20.7%</dd></div>
            <div><dt>Fee per trade</dt><dd>{market ? market.fee / 100 : 1.25}%</dd></div>
          </dl>
          <p>It was made with pump.fun’s own program, so these rules cannot be changed by the creator or by BlockTok. Test network only: it has no real value.</p>
          <div className="coin-links">
            <button className="soft" onClick={() => go(`game/${coin.game}`)}><Gamepad2/>{coin.title}</button>
            <button className="soft" aria-label="Copy token address" onClick={() => void navigator.clipboard.writeText(mint).then(() => { copy(true); setTimeout(() => copy(false), 1600) }, () => say(mint))}>{copied ? <Check/> : <Copy/>}{mint.slice(0, 4)}…{mint.slice(-4)}</button>
            <a className="soft" href={explore(mint)} target="_blank" rel="noreferrer">Explorer<ExternalLink/></a>
          </div>
        </section>
      </div>
    </div>
  </section>
}
