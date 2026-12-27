import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AppWindow, ArrowUpRight, LogIn, Play, Share2, ShoppingBag, WandSparkles } from 'lucide-react'
import { originals } from '../../shared/official.ts'
import { CoinArt } from './coins/Coin.tsx'
import { GameCard } from './Explore.tsx'
import { bests, entryOf, meta, originalOf, playLink, type Entry } from './library.tsx'
import { ask, problemText, type Game } from './maker/api.ts'
import { LiveCover } from './maker/Cover.tsx'
import { SessionHost, type Session } from './session.tsx'
import { useInstall } from './Share.tsx'
import { useStage } from './stage.tsx'
import './style.css'
import './shell.css'
import './single.css'

// One game with a page of its own: opened from a link, framed on another site, inside Telegram, or installed as an app.
const mode = meta('mode') as 'play' | 'embed' | 'telegram', plain = mode !== 'play', launch = new URLSearchParams(location.search)
const wanted = mode === 'telegram' ? (launch.get('tgWebAppStartParam') ?? '').match(/^[\w-]{1,32}$/)?.[0] ?? '' : location.pathname.split('/')[2] ?? ''
const installed = launch.has('app') || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches

// Telegram listens for these from the page it shows. Without them a swipe inside a game would close it.
function telegram(eventType: string, eventData: object = {}) {
  const host = (window as { TelegramWebviewProxy?: { postEvent: (type: string, data: string) => void } }).TelegramWebviewProxy
  if (host) host.postEvent(eventType, JSON.stringify(eventData))
  else if (parent !== window) parent.postMessage(JSON.stringify({ eventType, eventData }), 'https://web.telegram.org')
}
if (mode === 'telegram') { telegram('web_app_ready'); telegram('web_app_expand'); telegram('web_app_setup_swipe_behavior', { allow_vertical_swipe: false }) }
if (mode === 'play' && import.meta.env.PROD) void navigator.serviceWorker?.register('/play-sw.js', { scope: '/play/' }).catch(() => { /* Still works with a connection. */ })

const packed = (): Entry | undefined => {
  const known = originalOf(wanted)
  if (known) return known
  try { return entryOf(JSON.parse(document.getElementById('game')!.textContent!) as Game) } catch { return }
}

function Shelf() {
  const [games, set] = useState<Entry[]>([])
  useEffect(() => { void ask<Game>(guest, '?feed=top').then(r => set(r.items.map(entryOf))).catch(() => { /* The built-in games are always here. */ }) }, [])
  return <main className="bt one-shelf"><h1>Pick a game</h1><div className="game-grid">{[...games, ...originals.map(id => originalOf(id)!)].map(e => <GameCard key={e.target} entry={e}/>)}</div></main>
}
const guest = Object.assign(async () => ({}), { read: async () => ({}), forget: () => {} })

function Page({ session }: { session: Session }) {
  const { social, layers, launching, changed, Provider } = useStage(session, { open: hash => { location.href = `/#${hash}` }, plain, leave: 'Close game' })
  const [entry, set] = useState(packed), [error, warn] = useState(''), install = useInstall(), { token } = session
  // The page may come from a saved copy, so ask what is new: likes, tokens, items and whether this game is yours.
  useEffect(() => {
    if (!wanted || originalOf(wanted)) return
    ask<Game>(token, `/${wanted}`).then(({ items: [game] }) => { social.note([game]); set(entryOf(game)) }).catch(e => { if (!entry) warn(problemText(e)) })
  }, [token, changed])
  const coin = plain ? undefined : entry?.made?.coin, best = useMemo(() => entry && bests()[entry.target]?.score, [entry, launching]), wallet = session.wallets.find(w => w.address === session.wallet?.address)
  if (mode === 'telegram' && !wanted) return <Provider value={social}><div inert={!!launching}><Shelf/></div>{layers}</Provider>
  if (!entry) return <main className="bt one lost"><img src="/stickers/ghost.webp" alt=""/><h1>{error ? 'This game is not here' : 'Loading your game…'}</h1>{error && <><p>{error}</p><a className="sun" href="/">See other games</a></>}</main>
  return <Provider value={social}>
    <main className={`bt one ${mode}`} inert={!!launching}>
      <div className="one-art">{entry.doc ? <LiveCover doc={entry.doc} id={entry.made ? `game-${entry.target}` : entry.target} src={entry.cover} active={!launching}/> : <img src={entry.cover} alt=""/>}</div>
      {!plain && <header>
        <a className="bt-logo" href="/" aria-label="BlockTok"><img alt="" src="/blocktok.svg"/><span>Block<b>Tok</b></span></a>
        {session.state === 'guest' ? <button className="soft" onClick={session.login}><LogIn/>Log in</button>
          : <button className="soft one-wallet" onClick={social.wallets} disabled={!wallet}>{wallet ? <><img src={wallet.icon} alt=""/>{wallet.name}</> : 'Signing in…'}</button>}
      </header>}
      <section>
        <span className="genre">{entry.genre}</span>
        <h1>{entry.title}</h1>
        <p className="by">by {entry.made?.mine ? 'you' : entry.by}{!!best && <> / your best {best.toLocaleString('en-US')}</>}</p>
        {entry.about && <p>{entry.about}</p>}
        {coin && <button className="coin-chip" onClick={() => social.open(`token/${coin.id}`)}><CoinArt coin={coin}/>Score to earn {coin.symbol}</button>}
        <button className="sun one-play" aria-label={`Play ${entry.title}`} onClick={e => social.play(entry, e)}><Play fill="currentColor"/>Play</button>
        {!plain && <div className="one-more">
          {!!entry.made?.items && <button className="night" onClick={() => social.shop(entry)}><ShoppingBag/>Items</button>}
          <button className="night" onClick={() => social.share(entry)}><Share2/>Share</button>
          {install.ready && !installed && <button className="night" onClick={install.run}><AppWindow/>Install</button>}
          <button className="night" onClick={() => social.open('create')}><WandSparkles/>Make your own</button>
        </div>}
        {mode === 'embed' && <a className="one-link" href={playLink(entry.target)} target="_blank" rel="noopener">{entry.made?.coin ? `Win ${entry.made.coin.symbol} on BlockTok` : 'Open on BlockTok'}<ArrowUpRight/></a>}
        {session.trouble && <p role="alert">{session.trouble}</p>}
      </section>
    </main>
    {layers}
  </Provider>
}

createRoot(document.getElementById('root')!).render(<SessionHost off={plain}>{session => <Page session={session}/>}</SessionHost>)
