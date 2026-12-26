import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Compass, Gamepad2, LogOut, MessageSquareText, SquarePlus, UserRound } from 'lucide-react'
import { Comments } from './Comments.tsx'
import { Explore } from './Explore.tsx'
import { Launch, type Launching } from './Launch.tsx'
import { linkTo, SocialContext, tallyOf, type Entry, type Social } from './library.tsx'
import { ask, needsProof, problemText, Verify, type Tally } from './maker/api.tsx'
import { newDraft, saveDraft } from './maker/drafts.ts'
import { Posts, type Token } from './Posts.tsx'
import { Profile } from './Profile.tsx'
import type { QR } from './ProfileWallet.tsx'
import { Reels } from './Reels.tsx'
import type { WalletPort } from './sol.ts'
import './style.css'
import './shell.css'

const Maker = lazy(() => import('./maker/Maker.tsx'))

function Logo() { return <span className="bt-logo"><img alt="" src="/blocktok.svg"/><span>Block<b>Tok</b></span></span> }

export function Gate({ login, status }: { login?: () => void; status?: string }) {
  return <main className="bt gate">
    <div className="entry">
      <div className="entry-art" aria-hidden="true">
        <img className="ship" src="/ship-0.webp" alt=""/>
        {['fox', 'dragon', 'donut', 'invader', 'gem', 'soccer'].map(id => <img key={id} className={`toy ${id}`} src={`/stickers/${id}.webp`} alt=""/>)}
      </div>
      <section><Logo/>
        <h1><span>Play it.</span> <span>Make it.</span> <span>Share it.</span></h1>
        <p>Swipe through games, then build your own without code. New here? Your email creates an account and a wallet.</p>
        {login ? <button className="sun" onClick={login}>Log in or sign up <ArrowRight/></button> : <p role="status">{status}</p>}
        <small>Secured by Privy</small>
      </section>
    </div>
  </main>
}

interface Props { token: Token; email: string; logout: () => void; wallet?: WalletPort; qr: QR }
const tabs = [['games', 'Games', Gamepad2], ['explore', 'Explore', Compass], ['create', 'Create', SquarePlus], ['posts', 'Posts', MessageSquareText], ['profile', 'Profile', UserRound]] as const
type Tab = (typeof tabs)[number][0]
const go = (hash: string) => { location.hash = hash }

export function Shell({ email, logout, wallet, qr, token }: Props) {
  const [route, change] = useState(() => location.hash.slice(1))
  const [tallies, count] = useState<Record<string, Tally>>({}), [launching, launch] = useState<Launching | null>(null), [talking, discuss] = useState<Entry | null>(null)
  const [toast, say] = useState<{ id: number; text: string } | null>(null), [proof, prove] = useState<{ why: string; run: () => Promise<void> } | null>(null), [refresh, reload] = useState(0)
  const latest = useRef(tallies), later = useRef<Entry | undefined>(undefined)
  latest.current = tallies
  useEffect(() => {
    const update = () => { change(location.hash.slice(1)); launch(null); discuss(null) }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => { if (!toast) return; const id = setTimeout(() => say(null), 2600); return () => clearTimeout(id) }, [toast])

  const [page, detail = ''] = route.split('/')
  const tab: Tab = page === 'game' ? 'games' : page === 'publish' ? 'create' : tabs.find(([id]) => id === page)?.[0] ?? 'games'
  const title = launching?.entry.title ?? tabs.find(([id]) => id === tab)![1]
  useEffect(() => { document.title = `${title} | BlockTok` }, [title])
  // Coming back from the maker may mean there is a new game to show.
  const last = useRef(tab)
  useEffect(() => { if (last.current === 'create' && tab === 'games') reload(n => n + 1); last.current = tab }, [tab])

  const note = useCallback<Social['note']>(items => count(all => ({ ...all, ...Object.fromEntries(items.map(tallyOf).map(t => [t.target, t])) })), [])
  const tell = useCallback((text: string) => say({ id: Date.now(), text }), [])
  const attempt = useCallback<Social['attempt']>(async (why, run) => {
    try { await run(); return true } catch (e) { if (needsProof(e)) prove({ why, run }); else tell(problemText(e)); return false }
  }, [tell])
  const social = useMemo<Social>(() => ({
    token, tallies, note, attempt, say: tell, discuss,
    like(target, on) {
      const old = latest.current[target] ?? { target, likes: 0, liked: false, players: 0, comments: 0 }, liked = on ?? !old.liked
      if (liked === old.liked) return
      note([{ ...old, liked, likes: Math.max(0, old.likes + (liked ? 1 : -1)) }])
      void attempt('to like games', async () => note((await ask<Tally>(token, `/${target}/like`, liked ? 'PUT' : 'DELETE')).items)).then(ok => { if (!ok) note([old]) })
    },
    share({ title, target }) {
      const url = linkTo(target)
      if (navigator.share && matchMedia('(pointer: coarse)').matches) void navigator.share({ title, text: `Play ${title} on BlockTok`, url }).catch(() => {})
      else void navigator.clipboard.writeText(url).then(() => tell('Link copied. Paste it in a post or send it to a friend.'), () => tell(url))
    },
    play(entry, at) { launch({ entry, x: at?.clientX || innerWidth / 2, y: at?.clientY || innerHeight / 2, id: Date.now() }) },
    remix({ doc, title, made }) {
      if (!doc) return
      const draft = newDraft({ ...doc, title: `${title.slice(0, 26)} remix` }, '', made && String(made.id))
      if (!saveDraft(draft)) return tell('This browser is out of space for drafts.')
      go(`create/${draft.id}`)
    },
  }), [token, tallies, note, attempt, tell])

  return <SocialContext.Provider value={social}>
    <main className="bt app" inert={!!launching}>
      <nav aria-label="Main" className="dock" style={{ '--tab': tabs.findIndex(([id]) => id === tab) } as React.CSSProperties}>
        <button className="home" aria-label="BlockTok home" onClick={() => go('games')}><Logo/></button>
        {tabs.map(([id, label, Icon]) => <button key={id} className={`tab ${id}`} aria-pressed={tab === id} onClick={() => go(id)}><i><Icon/></i><span>{label}</span></button>)}
        <div className="who"><img src="/pilot.svg" alt=""/><span>{email}</span><button aria-label="Sign out" title="Sign out" onClick={logout}><LogOut/></button></div>
      </nav>
      <div className="view">
        <Reels visible={tab === 'games'} playing={launching?.entry.target} start={page === 'game' ? detail : ''} go={go} refresh={refresh} following={next => { later.current = next }}/>
        {tab !== 'games' && <div className={`page-scroll ${tab}`} key={tab === 'create' ? 'create' : route}>
          {tab === 'explore' && <Explore go={go}/>}
          {tab === 'create' && <Suspense fallback={<div className="page"><div className="game-grid" role="status" aria-label="Loading the maker">{[1, 2, 3, 4, 5, 6].map(i => <i className="ghost-card" key={i}/>)}</div></div>}><Maker token={token} route={page === 'create' ? detail : ''} go={go}/></Suspense>}
          {tab === 'posts' && <div className="page narrow"><Posts token={token} address={wallet?.address} post={/^\d+$/.test(detail) ? detail : undefined}/></div>}
          {tab === 'profile' && <Profile email={email} logout={logout} wallet={wallet} qr={qr} go={go}/>}
        </div>}
      </div>
    </main>
    {launching && <Launch key={launching.id} launching={launching} close={() => launch(null)} next={tab === 'games' ? later.current : undefined}/>}
    {talking && <Comments entry={talking} close={() => discuss(null)}/>}
    {proof && <ProofDialog token={token} why={proof.why} close={() => prove(null)} done={() => { const { run } = proof; prove(null); void run().catch(e => tell(problemText(e))) }}/>}
    {toast && <p className="toast" role="status" key={toast.id}>{toast.text}</p>}
  </SocialContext.Provider>
}

function ProofDialog({ token, why, close, done }: { token: Token; why: string; close: () => void; done: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  return <dialog className="sheet-dialog small" ref={box} aria-label="Verify your wallet" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <section><Verify token={token} why={why} done={done}/><button className="soft wide" onClick={close}>Not now</button></section>
  </dialog>
}
