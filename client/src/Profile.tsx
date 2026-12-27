import { useEffect, useState } from 'react'
import { CircleHelp, Coins, LogOut, Pencil, Share2, ShoppingBag, SquarePlus, Trash2, Trophy, WandSparkles } from 'lucide-react'
import { CoinArt } from './coins/Coin.tsx'
import { MyCoins } from './coins/CoinList.tsx'
import { MyItems } from './coins/Items.tsx'
import { GameCard } from './Explore.tsx'
import { bests, compact, entryOf, originalOf, useSocial, type Entry } from './library.tsx'
import { ask, problemText, type Game } from './maker/api.ts'
import { loadDrafts, newDraft, saveDraft } from './maker/drafts.ts'
import { Posts } from './Posts.tsx'
import { ProfileWallet } from './ProfileWallet.tsx'

function MyGames({ address, go, counted }: { address?: string; go: (hash: string) => void; counted: (games: Entry[]) => void }) {
  const { token, note, say, attempt, mint, stock, shop, share, open, remix, changed } = useSocial()
  const [games, set] = useState<Entry[]>([]), [more, setMore] = useState(false), [page, turn] = useState(0), [state, settle] = useState<'loading' | 'ready'>('loading'), [error, warn] = useState(''), [sure, confirm] = useState('')
  async function load(n: number) {
    if (!address) return
    settle('loading')
    warn('')
    try {
      const got = await ask<Game>(token, `?feed=mine&author=${address}&page=${n}`), next = got.items.map(entryOf)
      note(got.items)
      set(list => n ? [...list, ...next] : next)
      setMore(got.more)
      turn(n)
      settle('ready')
    } catch (e) { warn(problemText(e)); settle('ready') }
  }
  // The wallet arrives a moment after the page does.
  useEffect(() => { void load(0) }, [address, changed])
  useEffect(() => counted(games), [games])
  function edit({ made, doc }: Entry) {
    const link = `live:${made!.id}`, draft = loadDrafts().find(d => d.from === link) ?? newDraft(doc!, '', link)
    saveDraft(draft)
    go(`create/${draft.id}`)
  }
  const sell = (e: Entry) => <button onClick={() => e.made!.items ? shop(e) : stock(e)}><ShoppingBag/>{e.made!.items ? 'Shop' : 'Sell items'}</button>
  return <section className="mine">
    <header className="section-title"><h2>Your games</h2>{!!games.length && <button className="soft" onClick={() => go('create')}><SquarePlus/>New game</button>}</header>
    {!!games.length && <div className="game-grid">{games.map(e => <GameCard key={e.target} entry={e}>
      {sure === e.target ? <div className="card-tools"><button className="danger" onClick={() => void attempt(async () => { await ask(token, `/${e.target}`, 'DELETE'); set(list => list.filter(x => x.target !== e.target)); say(`${e.title} deleted`) }).then(() => confirm(''))}>Delete forever</button><button onClick={() => confirm('')}>Keep</button></div>
        : e.made!.coin ? <div className="card-tools"><button className="coin-tool" onClick={() => open(`token/${e.made!.coin!.id}`)}><CoinArt coin={e.made!.coin}/>{e.made!.coin.symbol}</button>{sell(e)}<button onClick={() => share(e)}><Share2/>Share</button><button onClick={() => remix(e)}><WandSparkles/>New version</button></div>
        : <div className="card-tools"><button onClick={() => mint(e)}><Coins/>Launch token</button>{sell(e)}<button onClick={() => share(e)}><Share2/>Share</button><button onClick={() => edit(e)}><Pencil/>Edit</button><button aria-label={`Delete ${e.title}`} onClick={() => confirm(e.target)}><Trash2/></button></div>}
    </GameCard>)}</div>}
    {state === 'loading' && !games.length && <div className="game-grid" role="status" aria-label="Loading your games">{[1, 2].map(i => <i className="ghost-card" key={i}/>)}</div>}
    {error && <div className="notice"><p role="alert">{error}</p><button className="soft" onClick={() => void load(0)}>Try again</button></div>}
    {state === 'ready' && !games.length && !error && <div className="notice"><p>You have not published a game yet.</p><button className="sun" onClick={() => go('create')}><SquarePlus/>Make your first game</button></div>}
    {more && <button className="soft wide" disabled={state === 'loading'} onClick={() => void load(page + 1)}>More</button>}
  </section>
}

export function Profile({ go }: { go: (hash: string) => void }) {
  const { session, token, tallies, play, changed } = useSocial(), [games, set] = useState<Entry[]>([]), { me, email, wallet } = session
  const scores = Object.entries(bests()).flatMap(([target, { score }]) => { const entry = originalOf(target); return entry ? [{ entry, score }] : [] })
  const total = (key: 'likes' | 'players') => games.reduce((n, g) => n + (tallies[g.target]?.[key] ?? 0), 0)
  const best = !!scores.length && <section className="scores"><h2>Best scores</h2>{scores.sort((a, b) => b.score - a.score).slice(0, 8).map(({ entry, score }) => <button key={entry.target} aria-label={`Play ${entry.title}. Best ${score}`} onClick={e => play(entry, e)}><img src={entry.cover} alt=""/><span>{entry.title}</span><b><Trophy/>{score.toLocaleString('en-US')}</b></button>)}</section>
  if (session.state !== 'in') return <section className="bt-profile page">
    <h1 className="unseen">Profile</h1>
    <div className="stranger"><img src="/pilot.svg" alt=""/>
      {session.state === 'checking' ? <p role="status">Signing you in…</p> : <><h2>Keep what you win</h2><p>Log in with your email to publish games, like and comment, and win tokens. A wallet is made for you, or connect the one you have.</p>
        <button className="sun" onClick={session.login}>Log in or sign up</button><button className="quiet" onClick={() => go('welcome')}><CircleHelp/>How BlockTok works</button></>}
      {session.trouble && <p role="alert">{session.trouble}</p>}
    </div>
    {best}
  </section>
  return <section className="bt-profile page">
    <h1 className="unseen">Profile</h1>
    <header className="me">
      <img src="/pilot.svg" alt=""/>
      <div><b>{email.split('@')[0]}</b><small>{email}</small></div>
      <dl><div><dd>{games.length}</dd><dt>Games</dt></div><div><dd>{compact(total('likes'))}</dd><dt>Likes</dt></div><div><dd>{compact(total('players'))}</dd><dt>Players</dt></div></dl>
      <button onClick={() => void session.logout()} aria-label="Log out" title="Log out"><LogOut/></button>
    </header>
    <div className="profile-columns">
      <div>
        {wallet ? <ProfileWallet key={wallet.address} wallet={wallet} session={session}/>
          : <section className="bt-wallet"><h2>Your wallet</h2><p role="status">Getting your wallet ready…</p><button className="night" onClick={() => location.reload()}>Reload</button></section>}
        <MyCoins address={me} refresh={changed}/>
        <MyItems/>
        {best}
      </div>
      <div><MyGames address={me} go={go} counted={set}/><Posts token={token} address={me} mine/></div>
    </div>
    <button className="quiet help" onClick={() => go('welcome')}><CircleHelp/>How BlockTok works</button>
  </section>
}
