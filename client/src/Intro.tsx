import { useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { CoinArt } from './coins/Coin.tsx'

const KEY = 'blocktok:met', met = () => { try { return localStorage.getItem(KEY) === '1' } catch { return true } }
export const isNew = () => !met()

const pages = [
  { title: 'Swipe, tap, play', text: 'Every screen in Games is a different game. Swipe up for the next one. Double tap to like it.', art: <div className="intro-swipe"><img src="/arcade/strike.webp" alt=""/><img src="/arcade/made-kart.webp" alt=""/><img src="/arcade/powder.webp" alt=""/></div> },
  { title: 'Make your own', text: 'Press Create, pick a kind of game and a hero, and it is ready to play. Change whatever you like, then publish it for everyone.', art: <div className="intro-make">{['fox', 'robot', 'dragon'].map((id, i) => <img key={id} src={`/stickers/${id}.webp`} alt="" style={{ animationDelay: `${i * -.5}s` }}/>)}</div> },
  { title: 'Win game tokens', text: 'Some games have their own token. Score well and you win some, like tickets at an arcade. Creators can also sell items you can use in their game.', art: <div className="intro-coins">{([['gem', '#51dffb'], ['fox', '#ffca29'], ['crown', '#a58bff']] as const).map(([art, tint], i) => <span key={art} style={{ animationDelay: `${i * -.6}s` }}><CoinArt coin={{ art, tint }}/></span>)}</div> },
  { title: 'It is only test money', text: 'You have a wallet in Profile. It holds test SOL, which is free and worth nothing, so there is nothing to lose while you try things. Already have a wallet? Connect it there.', art: <div className="intro-wallet"><img src="/stickers/coin.webp" alt=""/><b>Test SOL</b></div> },
] as const

// Four short cards the first time someone comes in. Never shown again unless they ask.
export function Intro({ close }: { close: () => void }) {
  const box = useRef<HTMLDialogElement>(null), [at, turn] = useState(0), last = at === pages.length - 1, page = pages[at]
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  const done = () => { try { localStorage.setItem(KEY, '1') } catch { /* Shown again next time. */ } close() }
  return <dialog className="sheet-dialog small intro" ref={box} aria-label="How BlockTok works" onCancel={e => { e.preventDefault(); done() }}>
    <section key={at}>
      {page.art}
      <h2>{page.title}</h2>
      <p>{page.text}</p>
      <div className="intro-dots" aria-hidden="true">{pages.map((_, i) => <i key={i} className={i === at ? 'on' : ''}/>)}</div>
      <button className="sun" onClick={() => last ? done() : turn(at + 1)}>{last ? 'Start playing' : <>Next<ArrowRight/></>}</button>
      {!last && <button className="quiet" onClick={done}>Skip</button>}
    </section>
  </dialog>
}
