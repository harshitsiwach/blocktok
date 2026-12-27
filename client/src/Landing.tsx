import { useEffect, useRef, useState, type RefObject } from 'react'
import { ArrowRight, Brush, ChevronDown, Coins, Gamepad2, Gift, Play, Rocket, Share2, Smartphone, Sparkles, Trophy, Wallet, WandSparkles } from 'lucide-react'
import { CoinArt } from './coins/Coin.tsx'
import { originalOf, type Entry } from './library.tsx'
import { LiveCover } from './maker/Cover.tsx'
import type { Session } from './session.tsx'
import './landing.css'

const demos = ['made-jump', 'made-kart', 'made-space', 'made-doom'].map(id => originalOf(id)!)
const shelf = ['strike', 'powder', 'slice', 'made-survivor', 'made-golf', 'made-hopper', 'made-skate', 'nova', 'made-sling', 'made-brick'].map(id => originalOf(id)!)
const questions: [string, string][] = [
  ['Do I need to know anything about crypto?', 'No. You can play and make games without it. Log in with an email and a wallet is made for you. You only meet it if you want to earn or sell something.'],
  ['Do I have to pay?', 'No. Playing, making and publishing are free. Tokens and items use test money for now, which is free too and is not worth anything.'],
  ['What is a game token?', 'Think of arcade tickets. A creator makes tickets for their game, and you win them by playing well. Unlike paper tickets, you can keep them in your own wallet or trade them.'],
  ['What is an item?', 'Something you own in a game, like a pair of boots that jump higher. It is yours: keep it, give it away or sell it to someone else. Other places call this an NFT.'],
  ['I already have a wallet. Can I use it?', 'Yes. Phantom, Solflare, Backpack, MetaMask and most other Solana wallets work. Connect yours after you log in.'],
  ['Can I put my game somewhere else?', 'Yes. Every game gets its own link that works in posts and chats, can be placed on your own site, and can be installed on a phone like an app.'],
]

// Twenty-one seconds that show the whole idea. Nothing is downloaded until someone wants to see it.
function Film({ video }: { video: RefObject<HTMLVideoElement | null> }) {
  const [on, start] = useState(false), shape = matchMedia('(max-width: 700px)').matches ? 'tall' : 'wide'
  const watch = () => { start(true); video.current!.play().catch(() => {}); video.current!.focus() }
  return <div className={`film rise ${shape}`}>
    <video ref={video} src={`/film/blocktok-${shape}.mp4`} poster={`/film/blocktok-${shape}.webp`} preload="none" playsInline controls={on} tabIndex={on ? 0 : -1} aria-label="A short film: swipe through games, make one by answering four questions, share it, and players win its token." onEnded={() => start(false)}/>
    {!on && <button onClick={watch}><i><Play fill="currentColor"/></i><span>Watch how it works<small>21 seconds, with music</small></span></button>}
  </div>
}

export function Landing({ session, enter, play }: { session: Session; enter: (hash: string) => void; play: (entry: Entry, at: { clientX: number; clientY: number }) => void }) {
  const [at, turn] = useState(0), page = useRef<HTMLElement>(null), film = useRef<HTMLVideoElement>(null), demo = demos[at]
  // A game brings its own sound.
  const begin = (e: { clientX: number; clientY: number }) => { film.current?.pause(); play(demo, e) }
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) turn(n => (n + 1) % demos.length) }, 7000); return () => clearInterval(timer) }, [])
  // Sections rise into place as they are reached.
  useEffect(() => {
    const seen = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('seen'); seen.unobserve(e.target) } }), { root: page.current, threshold: .18 })
    page.current!.querySelectorAll('.rise').forEach(el => seen.observe(el))
    return () => seen.disconnect()
  }, [])
  return <main className="bt landing" ref={page}>
    <nav aria-label="Main">
      <span className="bt-logo"><img alt="" src="/blocktok.svg"/><span>Block<b>Tok</b></span></span>
      <div><button className="quiet" onClick={() => enter('games')}>Look around</button><button className="soft" onClick={session.login}>Log in</button></div>
    </nav>

    <header className="lead">
      <div>
        <h1>Games made by people like you.</h1>
        <p>Every swipe is a new game that starts in a second. Then make your own without code, and let people win its tokens by playing well.</p>
        <div className="lead-go">
          <button className="sun" onClick={begin}><Play fill="currentColor"/>Play now</button>
          <button className="night" onClick={() => enter('create')}><WandSparkles/>Make a game</button>
        </div>
        <small>No download and no account needed to play.</small>
        {session.trouble && <p role="alert">{session.trouble}</p>}
      </div>
      <button className="phone" aria-label={`Play ${demo.title}`} onClick={begin}>
        <span key={demo.target}><LiveCover doc={demo.doc!} id={`land-${demo.target}`} src={demo.cover} active/></span>
        <em><b>{demo.title}</b>{demo.genre}, playing itself</em>
        <i><Play fill="currentColor"/></i>
      </button>
      <a className="more" href="#how" aria-label="See how it works" onClick={e => { e.preventDefault(); page.current!.querySelector('#how')!.scrollIntoView({ behavior: 'smooth' }) }}><ChevronDown/></a>
    </header>

    <section id="how" className="steps">
      <h2 className="rise">How it works</h2>
      <Film video={film}/>
      <article className="rise play">
        <div><i><Gamepad2/></i><h3>Play something</h3><p>A shooter, a snowboard run, a kart race, mini golf. Swipe up for the next one. Every game starts in a second and works with your thumbs or a keyboard.</p><button className="soft" onClick={() => enter('games')}>Open the feed<ArrowRight/></button></div>
        <div className="shelf" aria-hidden="true"><div>{[...shelf, ...shelf].map((e, i) => <img key={i} src={e.cover} alt="" loading="lazy"/>)}</div></div>
      </article>
      <article className="rise make">
        <div><i><Brush/></i><h3>Make your own</h3><p>Choose a kind of game, a hero and a place. It is playable straight away. Paint levels, add enemies and set your own rules when you feel like it.</p><button className="soft" onClick={() => enter('create')}>Try the maker<ArrowRight/></button></div>
        <div className="mixer" aria-hidden="true">{[['fox', 'dragon', 'robot', 'cat'], ['rocket', 'car', 'snowboarder', 'surfer'], ['ghost', 'invader', 'clown', 'bee']].map((row, i) => <span key={i} style={{ animationDelay: `${i * -.9}s` }}>{[...row, row[0]].map((art, n) => <img key={n} src={`/stickers/${art}.webp`} alt=""/>)}</span>)}</div>
      </article>
      <article className="rise earn">
        <div><i><Coins/></i><h3>Win its tokens</h3><p>Creators can give their game a token, a bit like arcade tickets. Score well and it is yours to keep, trade or show off. Scores are checked, so nobody can fake one.</p><button className="soft" onClick={() => enter('explore/tokens')}>See tokens<ArrowRight/></button></div>
        <div className="toss" aria-hidden="true">{[['fox', '#ffca29'], ['gem', '#51dffb'], ['dragon', '#ff5f8f']].map(([art, tint], i) => <span key={art} style={{ animationDelay: `${i * -.7}s` }}><CoinArt coin={{ art, tint }}/></span>)}</div>
      </article>
      <article className="rise share">
        <div><i><Share2/></i><h3>Send it anywhere</h3><p>Your game gets its own link and picture for X, Reddit, Telegram and everywhere else. People play it right there in the browser, or install it like an app.</p></div>
        <ul>{([[Smartphone, 'Installs like an app'], [Gift, 'Sell or give away items'], [Trophy, 'Reward your best players'], [Wallet, 'Bring your own wallet']] as const).map(([Icon, text]) => <li key={text}><Icon/>{text}</li>)}</ul>
      </article>
    </section>

    <section className="asked rise">
      <h2>Good questions</h2>
      {questions.map(([q, a]) => <details key={q}><summary>{q}<ChevronDown/></summary><p>{a}</p></details>)}
    </section>

    <footer className="rise">
      <h2>Your first game is four questions away.</h2>
      <div className="lead-go"><button className="sun" onClick={() => enter('create')}><Rocket/>Make a game</button><button className="night" onClick={session.login}><Sparkles/>Create an account</button></div>
      <small>BlockTok runs on Solana’s test network. Tokens and items here have no real value.</small>
    </footer>
  </main>
}
