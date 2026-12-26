import { useEffect, useState } from 'react'
import { LogOut, Pencil, SquarePlus, Trash2, Trophy } from 'lucide-react'
import { GameCard } from './Explore.tsx'
import { bests, compact, entryOf, originalOf, useSocial, type Entry } from './library.tsx'
import { ask, needsProof, problemText, Verify, type Game } from './maker/api.tsx'
import { loadDrafts, newDraft, saveDraft } from './maker/drafts.ts'
import { Posts } from './Posts.tsx'
import { ProfileWallet, type QR } from './ProfileWallet.tsx'
import type { WalletPort } from './sol.ts'

function MyGames({ go, counted }: { go: (hash: string) => void; counted: (games: Entry[]) => void }) {
  const { token, note, say, attempt } = useSocial()
  const [games, set] = useState<Entry[]>([]), [more, setMore] = useState(false), [page, turn] = useState(0), [state, settle] = useState<'loading' | 'ready' | 'proof'>('loading'), [error, warn] = useState(''), [sure, confirm] = useState('')
  async function load(n: number) {
    settle('loading')
    warn('')
    try {
      const got = await ask<Game>(token, `?feed=mine&page=${n}`), next = got.items.map(entryOf)
      note(got.items)
      set(list => n ? [...list, ...next] : next)
      setMore(got.more)
      turn(n)
      settle('ready')
    } catch (e) { if (needsProof(e)) settle('proof'); else { warn(problemText(e)); settle('ready') } }
  }
  useEffect(() => { void load(0) }, [])
  useEffect(() => counted(games), [games])
  function edit({ made, doc }: Entry) {
    const link = `live:${made!.id}`, draft = loadDrafts().find(d => d.from === link) ?? newDraft(doc!, '', link)
    saveDraft(draft)
    go(`create/${draft.id}`)
  }
  return <section className="mine">
    <header className="section-title"><h2>Your games</h2>{!!games.length && <button className="soft" onClick={() => go('create')}><SquarePlus/>New game</button>}</header>
    {!!games.length && <div className="game-grid">{games.map(e => <GameCard key={e.target} entry={e}>
      {sure === e.target ? <div className="card-tools"><button className="danger" onClick={() => void attempt('to delete your game', async () => { await ask(token, `/${e.target}`, 'DELETE'); set(list => list.filter(x => x.target !== e.target)); say(`${e.title} deleted`) }).then(() => confirm(''))}>Delete forever</button><button onClick={() => confirm('')}>Keep</button></div>
        : <div className="card-tools"><button onClick={() => edit(e)}><Pencil/>Edit</button><button aria-label={`Delete ${e.title}`} onClick={() => confirm(e.target)}><Trash2/></button></div>}
    </GameCard>)}</div>}
    {state === 'loading' && !games.length && <div className="game-grid" role="status" aria-label="Loading your games">{[1, 2].map(i => <i className="ghost-card" key={i}/>)}</div>}
    {state === 'proof' && <Verify token={token} why="to see your games" done={() => void load(0)}/>}
    {error && <p className="notice" role="alert">{error}</p>}
    {state === 'ready' && !games.length && !error && <div className="notice"><p>You have not published a game yet.</p><button className="sun" onClick={() => go('create')}><SquarePlus/>Make your first game</button></div>}
    {more && <button className="soft wide" disabled={state === 'loading'} onClick={() => void load(page + 1)}>More</button>}
  </section>
}

export function Profile({ email, logout, wallet, qr, go }: { email: string; logout: () => void; wallet?: WalletPort; qr: QR; go: (hash: string) => void }) {
  const { token, tallies, play } = useSocial(), [games, set] = useState<Entry[]>([])
  const scores = Object.entries(bests()).flatMap(([target, { score }]) => { const entry = originalOf(target); return entry ? [{ entry, score }] : [] })
  const total = (key: 'likes' | 'players') => games.reduce((n, g) => n + (tallies[g.target]?.[key] ?? 0), 0)
  return <section className="bt-profile page">
    <h1 className="unseen">Profile</h1>
    <header className="me">
      <img src="/pilot.svg" alt=""/>
      <div><b>{email.split('@')[0]}</b><small>{email}</small></div>
      <dl><div><dd>{games.length}</dd><dt>Games</dt></div><div><dd>{compact(total('likes'))}</dd><dt>Likes</dt></div><div><dd>{compact(total('players'))}</dd><dt>Players</dt></div></dl>
      <button onClick={logout} aria-label="Log out" title="Log out"><LogOut/></button>
    </header>
    <div className="profile-columns">
      <div>
        {wallet ? <ProfileWallet key={wallet.address} wallet={wallet} qr={qr}/>
          : <section className="bt-wallet"><h2>Solana wallet</h2><p role="status">Waiting for your Privy wallet.</p><button className="night" onClick={() => location.reload()}>Reload</button></section>}
        {!!scores.length && <section className="scores"><h2>Best scores</h2>{scores.sort((a, b) => b.score - a.score).slice(0, 8).map(({ entry, score }) => <button key={entry.target} aria-label={`Play ${entry.title}. Best ${score}`} onClick={e => play(entry, e)}><img src={entry.cover} alt=""/><span>{entry.title}</span><b><Trophy/>{score.toLocaleString('en-US')}</b></button>)}</section>}
      </div>
      <div><MyGames go={go} counted={set}/><Posts token={token} address={wallet?.address} mine/></div>
    </div>
  </section>
}
