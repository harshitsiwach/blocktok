import { Activity, useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import { VALID_CODE, VALID_HANDLE, type PilotAccount, type RunResult, type RunSeed, type Save } from '../../shared/api.ts'
import { gameIds, games, isGame, type GameId } from '../../shared/catalog.ts'
import { changeProgress, finishRun, refreshDaily, type ProgressAction } from '../../shared/progress.ts'
import './style.css'
import { api } from './api.ts'
import { ForYou, ShareLink } from './Arcade.tsx'
import { Arena } from './Arena.tsx'
import { AudioEngine } from './audio.ts'
import { CupPanel } from './Cup.tsx'
import { Discover, PlayerPage } from './Discover.tsx'
import { Duels } from './Duels.tsx'
import { Feed, initialGame } from './Feed.tsx'
import { GameOptions, Hub, currentPage, type Page } from './Hub.tsx'
import { Brand, Chrome, Cover } from './Lobby.tsx'
import { Menus } from './Menus.tsx'
import { Login, ProfileEditor } from './Pilot.tsx'
import { load, picks, save, type Panel } from './profile.ts'
import { RewardsPanel, useRewards, WalletPicker } from './Rewards.tsx'
import { ships } from './scene/craft.ts'
import { createView, type View } from './scene/world.ts'
import { Session, type Mode } from './session.ts'
import { Repost, Comments, GameActions, RemixActions, useSocialFeed } from './Social.tsx'
import { Studio } from './Studio.tsx'
import { shorten } from './wallet.ts'

import { preference } from './options.ts'
import { Club } from './Club.tsx'
import { Inbox, useNetwork } from './Network.tsx'
import './upgrade.css'

function entry() {
  const query = new URLSearchParams(location.search)
  const code = (query.get('duel') || query.get('remix') || '').toUpperCase()
  const handle = query.get('pilot')?.toLowerCase() || ''
  if (VALID_HANDLE.test(handle)) return { panel: 'player', detail: handle } as const
  if (VALID_CODE.test(code)) return { panel: query.get('duel') ? 'duels' : 'studio', detail: code } as const
  return { panel: null, detail: '' }
}

function sessionKey(game: GameId, mode: Mode) {
  if (mode.type === 'remix') return `remix:${mode.remix.code}`
  if (mode.type === 'duel') return `duel:${mode.code}`
  if (mode.type === 'cup') return `cup:${mode.week}`
  return `${mode.type}:${game}`
}

interface AppProps {
  player: PilotAccount | null
  switchPlayer: (next: PilotAccount | null) => void
  homeView: RefObject<{ top: number; following: boolean }>
}

function App({ player, switchPlayer, homeView }: AppProps) {
  const [profile, setProfile] = useState(() => load(player))
  const revision = useRef(player?.revision ?? 0)
  const [ship, setShip] = useState(profile.ship)
  const [link] = useState(entry)
  const [detail, setDetail] = useState(link.detail)
  const [panel, setPanel] = useState<Panel | null>(link.panel)
  const [notice, warn] = useState(location.search.includes('signin=failed')?'Google sign-in failed. Please try again.':'')
  const [audio] = useState(() => new AudioEngine())
  const account = useRewards()
  const [page,setPage] = useState(currentPage)
  const inPlay = page === 'play'
  const social = useSocialFeed()
  const reload = social.reload
  const [order, setOrder] = useState(() => profile.smartFeed ? picks(profile).map(p => p.id) : gameIds)
  const [game, setGame] = useState(() => initialGame(order[0]))
  const [session, setSession] = useState<Session | null>(null)
  const network = useNetwork(player?.handle, inPlay && session ? game : null, panel==='inbox')
  const paused = useRef(new Map<string, Session>())
  const launchId = useRef(0)
  const [loading, setLoading] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const world = useRef<View | null>(null)

  useEffect(() => {
    return () => {
      world.current?.dispose()
      audio.dispose()
    }
  }, [audio])

  useEffect(() => {
    const title = inPlay ? games[game].name : page[0].toUpperCase()+page.slice(1)
    document.title = `${title} | BlockTok`
    if (inPlay && game === 'nova') world.current ??= createView(canvas.current!)
  }, [game, page, inPlay])

  useEffect(() => {
    if (!inPlay || (!session && game !== 'nova')) return
    let previous = performance.now()
    let id = requestAnimationFrame(frame)
    function frame(now: number) {
      const dt = Math.max(0, Math.min(.12, (now - previous) / 1000))
      previous = now
      if (session) session.frame(dt)
      else world.current!.menu(dt)
      id = requestAnimationFrame(frame)
    }
    return () => cancelAnimationFrame(id)
  }, [game, session, inPlay])

  useEffect(() => {
    save(profile,player?.handle)
    audio.settings(profile.sound, profile.music)
  }, [profile, audio, player?.handle])

  const sync = useCallback((next: Save) => {
    if (next.revision <= revision.current) return
    revision.current = next.revision
    setProfile(p => ({ ...p, ...next.progress }))
    setShip(next.progress.ship)
  }, [])

  useEffect(() => {
    if (session) return
    let active = true
    async function refresh() {
      reload()
      try {
        const current = await api<PilotAccount | null>('account')
        if (!active) return
        if (current?.handle !== player?.handle) switchPlayer(current)
        else if (current) {
          sync(current)
          setProfile(p => ({ ...p, name: current.name }))
          switchPlayer(current)
        }
      } catch { /* Offline practice remains available. */ }
    }
    window.addEventListener('focus',refresh)
    return () => { active = false; window.removeEventListener('focus',refresh) }
  }, [session, player?.handle, switchPlayer, sync, reload])

  useEffect(() => {
    if (inPlay && game === 'nova' && world.current) {
      world.current.motion = profile.motion
      world.current.changeShip(ship)
    }
  }, [inPlay, game, profile.motion, ship])

  function open(next: Panel | null, target = '') {
    audio.unlock()
    audio.click()
    if (location.search && link.detail) history.replaceState(null, '', location.pathname+location.hash)
    if (next === 'game' && isGame(target)) setGame(target)
    if (!inPlay && (panel === 'studio' || panel === 'player' || panel === 'profile' || panel === 'inbox')) reload()
    warn('')
    setDetail(target)
    setProfile(refreshDaily)
    setPanel(next)
    if (next === 'cup') void account.refresh()
  }

  function navigate(next: Page, id = game) {
    open(null)
    if (page !== next && (session || loading)) select(id)
    const hash = next === 'play' ? id : next
    const url = location.pathname + (hash === 'home' ? '' : `#${hash}`)
    if (next !== page) history.pushState(null,'',url)
    else history.replaceState(null,'',url)
    if (next === 'home') reload()
    setGame(id)
    setPage(next)
  }

  useEffect(() => {
    function followLink() {
      const next = currentPage()
      select(initialGame(game))
      setPage(next)
      if (next === 'home') reload()
    }
    window.addEventListener('hashchange',followLink)
    return () => window.removeEventListener('hashchange',followLink)
  })

  function change(action: ProgressAction) {
    if (player) {
      void api<Save>('account/progress',action).then(sync).catch(e => warn(e.message || 'Unable to sync progress.'))
    } else {
      setProfile(p => changeProgress(p, action) ?? p)
      if (action.type === 'equip') setShip(action.ship)
    }
  }

  function favorite(game: GameId) {
    change({ type: 'favorite', game, liked: !profile.favorites.includes(game) })
  }

  function queue(ids: GameId[], smartFeed: boolean) {
    navigate('play',ids[0])
    change({ type: 'order', smart: smartFeed })
    setOrder(ids)
  }

  function suspended(id: GameId) {
    return [...paused.current.values()].findLast(r => r.sim.kind === id)
  }

  const swipeTarget=useRef<GameId|null>(null)
  function swipe(next:GameId) {
    if (session?.mode.type==='solo' && session.sim.tick<120) {
      try { sessionStorage.setItem('skip:'+ (player?.handle??'guest')+':'+game,String(Date.now())) } catch { /* optional */ }
    }
    swipeTarget.current=preference('auto')?next:null
    select(next)
  }
  useEffect(()=>{
    if(!inPlay || panel || session || loading || swipeTarget.current!==game) return
    const timer=setTimeout(()=>{
      swipeTarget.current=null
      void launch(game)
    },180)
    return ()=>clearTimeout(timer)
  },[game,inPlay,panel,session,loading])
  function select(next: GameId) {
    launchId.current++
    setLoading(false)
    if (session) {
      session.pause()
      if (session.phase === 'paused') paused.current.set(sessionKey(game, session.mode), session)
      setSession(null)
    }
    setPanel(null)
    setGame(next)
  }

  async function finish(r: Session) {
    if (!player && r.mode.type !== 'remix' && r.mode.type !== 'preview') setProfile(p => finishRun(p, r.sim))
    if (!r.id) {
      r.result = 'practice'
      if (player) r.failure = 'Practice only. Connect to the server to sync runs.'
      return
    }
    try {
      const { score, save } = await api<RunResult>('finish', { id: r.id, name: profile.name, tape: r.tape })
      r.result = score === r.sim.score ? 'verified' : 'failed'
      if (save) sync(save)
      if (r.result === 'verified') void account.refresh()
    } catch (e) {
      r.result = 'failed'
      if (player) r.failure = 'Server verification unavailable. Check your account before retrying.'
      if (e instanceof Error && e.name === 'Error') r.failure = e.message
    }
    r.refresh()
  }

  function play() { void launch(game) }

  function board(mode: Mode) {
    if (mode.type === 'preview') open('studio', 'edit')
    if (mode.type === 'remix') open('studio', mode.remix.code)
    if (mode.type === 'duel') open('duels', mode.code)
    if (mode.type === 'cup') open('cup')
  }

  async function launch(id: GameId, requested?: Mode, restart = false) {
    if (loading) return
    swipeTarget.current=null
    const mode = requested ?? suspended(id)?.mode ?? { type: 'solo' }
    const key = sessionKey(id, mode)
    if (session?.phase === 'paused' && sessionKey(game,session.mode) !== key) {
      paused.current.set(sessionKey(game,session.mode),session)
    }
    const saved = paused.current.get(key)
    paused.current.delete(key)
    navigate('play',id)
    setShip(profile.ship)
    if (id === 'nova') world.current ??= createView(canvas.current!)
    if (saved && !restart && !(mode.type === 'preview' && requested)) {
      saved.resume()
      setSession(saved)
      return
    }
    const request = ++launchId.current
    setSession(null)
    setLoading(true)
    let run: RunSeed | null = null
    if (mode.type !== 'preview') {
      try {
        const options = mode.type === 'remix' ? { remix: mode.remix.code }
          : mode.type === 'duel' ? { duel: mode.code, name: profile.name }
            : mode.type === 'cup' ? { cup: mode.week } : {}
        run = await api<RunSeed>('start', { game: id, ...options }, mode.type === 'solo' ? 1800 : 8000)
      } catch (e) {
        if (request !== launchId.current) return
        if (mode.type !== 'solo') {
          setLoading(false)
          board(mode)
          warn((e as Error).message)
          return
        }
      }
    }
    if (request !== launchId.current) return
    const seed = run?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]
    const best = mode.type === 'remix' ? mode.remix.best : mode.type === 'preview' ? 0 : profile.bests[id]
    const next = new Session(id, seed, run?.id ?? null, best, audio, world.current, finish, mode)
    if (document.hidden) next.pause()
    setSession(next)
    setLoading(false)
  }

  function cycle(direction: number) {
    audio.unlock()
    audio.click()
    const next = (ship + direction + ships.length) % ships.length
    setShip(next)
    if (profile.owned.includes(next)) change({ type: 'equip', ship: next })
  }

  useEffect(() => {
    if (!inPlay || panel || session || loading) return
    function shortcuts(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      if (game === 'nova' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) cycle(e.code === 'ArrowLeft' ? -1 : 1)
      else if ((e.code === 'Space' || e.code === 'Enter') && !(e.target as Element).closest('button:focus-visible')) {
        e.preventDefault()
        if (game !== 'nova' || profile.owned.includes(ship) || suspended(game)) play()
        else open('hangar')
      }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  })

  const mode = session?.mode ?? suspended(game)?.mode
  const interactions = mode?.type === 'remix'
    ? mode.remix.listed && <RemixActions key={mode.remix.code} code={mode.remix.code}
      title={mode.remix.title} open={open} feed={social} rail={!session}/>
    : mode?.type !== 'preview' && <GameActions key={game} title={games[game].name} target={game}
      open={open} changed={social.update} stats={social.updates[game] ?? social.data?.originals.find(p => p.game === game)?.reactions}
      rail={!session}/>
  return <main className={profile.motion ? '' : 'no-motion'}>
    <Activity mode={inPlay ? 'hidden' : 'visible'}>
      <Hub network={network} page={page} navigate={navigate} open={open} profile={profile} player={player} game={game}
        launch={launch} toggle={favorite} account={account} feed={social} homeView={homeView}
        paused={order.filter(id => paused.current.has(`solo:${id}`))}/>
    </Activity>
    <Feed game={game} order={order} select={swipe} playing={!!session || loading} blocked={!!panel} motion={profile.motion}
      visible={inPlay} actions={inPlay && interactions}>
      {order.map((id, i) => {
        const active = id === game
        return <section key={id} inert={!active} aria-hidden={!active} aria-label={games[id].name}
          className={`slide ${id} ${active && session ? id === 'nova' ? 'racing' : 'in-game' : ''}`}>
          <img className="backdrop" src={id === 'nova' ? '/orbit.webp' : `/arcade/${id}.webp`} alt="" />
          <div className="shade" />
          {id === 'nova' && <canvas ref={canvas} className="stage" />}
          {active && loading ? <div className="curtain"><b className="flash">Launching...</b></div>
            : active && session ? <Arena session={session} next={order[(i+1)%order.length]}
              menu={() => setSession(null)} retry={() => launch(id, session.mode, true)}
              board={() => { setSession(null); board(session.mode) }}
              invite={code => open('duels',code)}
              home={() => navigate('home')} rewards={() => open('rewards')} actions={interactions} blocked={!!panel} />
              : <Cover game={id} position={i+1} toggle={favorite} profile={profile} best={profile.bests[id]} resume={!!suspended(id)}
                ship={ship} open={open} cycle={cycle} play={play} />}
        </section>
      })}
    </Feed>
    {inPlay && !session && !loading && <Chrome profile={profile} color={player?.color} wallet={account.wallet ? shorten(account.wallet.address) : ''}
      reward={!!account.status?.tickets && !account.status.claimedToday} open={open}
      home={() => navigate('home')} mute={() => setProfile({ ...profile, sound: !profile.sound })}/>}
    {notice && !panel && <button className="account-alert" onClick={() => warn('')}>{notice}</button>}
    {panel && <Menus key={panel} game={game} panel={panel} p={profile} ship={ship} update={setProfile} change={change}
      open={open} play={play}>
      {notice && <p className="board-error" role="alert">{notice}</p>}
      {panel === 'club' && player && <Club open={open}/>}
      {panel === 'inbox' && player && <Inbox state={network} open={open}/>}
      {panel === 'comments' && <Comments target={detail} name={profile.name} player={player} open={open} changed={social.update}/>}
      {panel === 'share' && player && <Repost target={detail}/>}
      {panel === 'share' && <ShareLink type={isGame(detail) ? 'game' : 'remix'} code={detail}
        game={isGame(detail) ? detail : undefined}/>}
      {panel === 'game' && <GameOptions game={game} open={open} navigate={navigate}/>}
      {panel === 'profile' && <ProfileEditor profile={profile} player={player} game={game} open={open}
        rename={name => setProfile(p => ({ ...p, name }))} switchPlayer={switchPlayer}/>}
      {panel === 'auth' && <Login profile={profile} register={detail === 'register'} signedIn={next => {
        if (detail.startsWith('@')) history.replaceState(null, '', `?pilot=${detail.slice(1)}${location.hash}`)
        switchPlayer(next)
      }}/>}
      {panel === 'discover' && <Discover launch={launch} signedIn={!!player} initial={detail} open={open}/>}
      {panel === 'player' && <PlayerPage launch={launch} signedIn={!!player} initial={detail} open={open}/>}
      {panel === 'picks' && <ForYou profile={profile} toggle={favorite} queue={queue} launch={launch}
        paused={order.filter(id => suspended(id))}/>}
      {panel === 'studio' && <Studio profile={profile} game={game} launch={launch} initial={detail} open={open}
        save={draft => setProfile(p => ({ ...p, draft }))}/>}
      {panel === 'duels' && <Duels game={game} initial={detail} name={profile.name} launch={launch}/>}
      {panel === 'cup' && <CupPanel launch={launch} status={account.status} open={open}/>}
      {panel === 'wallet' && <WalletPicker account={account} open={next => open(page === 'wallet' && next === 'rewards' ? null : next)}/>}
      {panel === 'rewards' && <RewardsPanel account={account} open={open}/>}
    </Menus>}
  </main>
}

function Arcade() {
  const [player, setPlayer] = useState<PilotAccount | null>()
  const homeView = useRef({ top: 0, following: false })
  useEffect(() => {
    void api<PilotAccount | null>('account', undefined, 2500).then(setPlayer).catch(() => setPlayer(null))
  }, [])
  if (player === undefined) return <div className="curtain" role="status"><Brand/></div>
  return <App key={player?.handle ?? ''} player={player} switchPlayer={setPlayer} homeView={homeView}/>
}

createRoot(document.getElementById('root')!).render(<Arcade/>)
