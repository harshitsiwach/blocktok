import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Compass, Gamepad2, LogIn, LogOut, MessageSquareText, SquarePlus, UserRound } from 'lucide-react'
import { CoinPage } from './coins/CoinPage.tsx'
import { Explore } from './Explore.tsx'
import { Intro, isNew } from './Intro.tsx'
import { Landing } from './Landing.tsx'
import { forgetEntries } from './library.tsx'
import { Posts } from './Posts.tsx'
import { Profile } from './Profile.tsx'
import { Reels } from './Reels.tsx'
import type { Session } from './session.tsx'
import { useStage } from './stage.tsx'
import './style.css'
import './shell.css'

const Maker = lazy(() => import('./maker/Maker.tsx'))

const tabs = [['games', 'Games', Gamepad2], ['explore', 'Explore', Compass], ['create', 'Create', SquarePlus], ['posts', 'Posts', MessageSquareText], ['profile', 'Profile', UserRound]] as const
type Tab = (typeof tabs)[number][0]
const go = (hash: string) => { location.hash = hash }
const SEEN = 'blocktok:inside', inside = () => { try { return localStorage.getItem(SEEN) === '1' } catch { return false } }

export function Shell({ session }: { session: Session }) {
  const [route, change] = useState(() => location.hash.slice(1)), [refresh, reload] = useState(0), [meeting, meet] = useState(isNew)
  const { social, layers, launching, changed, later, clear, Provider } = useStage(session, { open: go }), { token, me } = session, guest = session.state === 'guest'
  useEffect(() => {
    const update = () => { change(location.hash.slice(1)); clear() }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  // What is "yours" changes with the person, so nothing remembered from the last one may stay.
  useEffect(() => forgetEntries, [session.id])

  const [page, detail = ''] = route.split('/')
  const tab: Tab = page === 'game' ? 'games' : page === 'publish' ? 'create' : page === 'token' ? 'explore' : tabs.find(([id]) => id === page)?.[0] ?? 'games'
  const front = page === 'welcome' || (!route && guest && !inside())
  const title = launching?.entry.title ?? (front ? 'Play it. Make it. Share it.' : tabs.find(([id]) => id === tab)![1])
  useEffect(() => { document.title = `${title} | BlockTok` }, [title])
  useEffect(() => { if (!front) try { localStorage.setItem(SEEN, '1') } catch { /* The front page simply shows again. */ } }, [front])
  // Coming back from the maker may mean there is a new game to show.
  const last = useRef(tab)
  useEffect(() => { if (last.current === 'create' && tab === 'games') reload(n => n + 1); last.current = tab }, [tab])
  if (tab !== 'games') later.current = undefined

  if (front) return <Provider value={social}><div inert={!!launching}><Landing session={session} enter={go} play={social.play}/></div>{layers}</Provider>
  return <Provider value={social}>
    <main className="bt app" inert={!!launching}>
      <nav aria-label="Main" className="dock" style={{ '--tab': tabs.findIndex(([id]) => id === tab) } as React.CSSProperties}>
        <button className="home" aria-label="BlockTok home" onClick={() => go('games')}><span className="bt-logo"><img alt="" src="/blocktok.svg"/><span>Block<b>Tok</b></span></span></button>
        {tabs.map(([id, label, Icon]) => <button key={id} className={`tab ${id}`} aria-pressed={tab === id} onClick={() => go(id)}><i><Icon/></i><span>{label}</span></button>)}
        {guest ? <button className="who enter" onClick={session.login}><LogIn/><span>Log in or sign up</span></button>
          : <div className="who"><img src="/pilot.svg" alt=""/><span>{session.email || 'Signing in…'}</span><button aria-label="Sign out" title="Sign out" onClick={() => void session.logout()}><LogOut/></button></div>}
      </nav>
      <div className="view">
        <Reels visible={tab === 'games'} playing={launching?.entry.target} start={page === 'game' ? detail : ''} go={go} refresh={refresh + changed} following={next => { if (tab === 'games') later.current = next }}/>
        {tab !== 'games' && <div className={`page-scroll ${tab}`} key={tab === 'create' ? 'create' : route}>
          {tab === 'explore' && (page === 'token' && detail ? <CoinPage id={detail} go={go}/> : <Explore go={go} tokens={detail === 'tokens'}/>)}
          {tab === 'create' && <Suspense fallback={<div className="page"><div className="game-grid" role="status" aria-label="Loading the maker">{[1, 2, 3, 4, 5, 6].map(i => <i className="ghost-card" key={i}/>)}</div></div>}><Maker token={token} route={page === 'create' ? detail : ''} go={go}/></Suspense>}
          {tab === 'posts' && <div className="page narrow">{guest ? <section className="notice"><MessageSquareText/><p>Log in to read what players are saying and to share your own games.</p><button className="sun" onClick={session.login}>Log in or sign up</button></section>
            : <Posts token={token} address={me} post={/^\d+$/.test(detail) ? detail : undefined}/>}</div>}
          {tab === 'profile' && <Profile go={go}/>}
        </div>}
      </div>
    </main>
    {layers}
    {meeting && tab === 'games' && page !== 'game' && !launching && <Intro close={() => meet(false)}/>}
  </Provider>
}
