import { lazy, Suspense, useState, useEffect, useRef, useLayoutEffect } from 'react'
import { ChevronDown, ChevronUp, MessageSquareText, SquarePlus, ArrowRight, Gamepad2, LogOut, Play, UserRound } from 'lucide-react'
import { games, gameIds, type GameId } from '../../shared/catalog.ts'
import { ProfileWallet, type QR } from './ProfileWallet.tsx'
import type { WalletPort } from './sol.ts'
import './style.css'
import './shell.css'
import { Posts, type Token } from './Posts.tsx'

const Game=lazy(()=>import('./Practice.tsx'))

function Logo(){
  return <span className="bt-logo"><img alt="" src="/blocktok.svg"/>Block<b>Tok</b></span>
}

export function Gate({login,status}:{login?:()=>void;status?:string}){
  return <main className="bt gate">
    <div className="entry">
      <div className="entry-art" aria-hidden="true"><img src="/ship-0.webp" alt=""/></div>
      <section><Logo/>
        <h1>Ready to play?</h1>
        <p>Sign in with your email. If you’re new, we’ll create your account and wallet.</p>
        {login?<button className="sun" onClick={login}>Log in or sign up <ArrowRight/></button>
          :<p role="status">{status}</p>}
        <small>Secured by Privy</small>
      </section>
    </div>
  </main>
}

interface Props {
  token:Token
  email:string
  logout:()=>void
  wallet?:WalletPort
  qr:QR
}

const tabs=[
  ['posts','Posts',MessageSquareText],['games','Games',Gamepad2],
  ['publish','Publish',SquarePlus],['profile','Profile',UserRound],
] as const

function Reels({start,play}:{start:GameId,play:(id:GameId)=>void}){
  const feed=useRef<HTMLDivElement>(null)
  const [index,select]=useState(gameIds.indexOf(start))
  function move(i:number,behavior:ScrollBehavior='smooth'){
    const el=feed.current!
    el.scrollTo({top:el.clientHeight*i,behavior})
  }
  useLayoutEffect(()=>{move(gameIds.indexOf(start),'instant')},[start])
  return <section className="reel-page">
    <div className="reels" aria-label="Games" ref={feed} tabIndex={0}
      onScroll={e=>select(Math.round(e.currentTarget.scrollTop/e.currentTarget.clientHeight))}
      onKeyDown={e=>{
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault()
          move(index+(e.key==='ArrowDown'?1:-1))
        }
      }}>
      {gameIds.map((id,i)=><article key={id} className={'reel reel-'+id}>
        <img className="sky" alt="" src={id==='nova'?'/orbit.webp':'/arcade/'+id+'.webp'}/>
        <img className="hero" alt="" src={id==='nova'?'/ship-0.webp':'/arcade/'+id+'-hero.webp'}/>
        <div className="reel-copy">
          <span>{games[id].genre} · {games[id].seconds}s</span>
          <h1>{games[id].name}</h1>
          <button className="sun" aria-label={'Play '+games[id].name} onClick={()=>play(id)}><Play fill="currentColor"/> Play now</button>
        </div>
        <small className="position">{i+1} / {gameIds.length}</small>
      </article>)}
    </div>
    <div className="reel-buttons">
      <button aria-label="Previous game" disabled={index<=0} onClick={()=>move(index-1)}><ChevronUp/></button>
      <button aria-label="Next game" disabled={index>=gameIds.length-1} onClick={()=>move(index+1)}><ChevronDown/></button>
    </div>
  </section>
}

export function Shell({email,logout,wallet,qr,token}:Props){
  const [route,change]=useState(location.hash)
  const [game,play]=useState<GameId>()
  const last=useRef<GameId>(gameIds[0])
  const [round,restart]=useState(0)
  useEffect(()=>{
    function update(){change(location.hash);play(undefined)}
    window.addEventListener('hashchange',update)
    return ()=>window.removeEventListener('hashchange',update)
  },[])
  const post=route.match(/^#posts\/(\d+)$/)?.[1]
  const tab=post?'posts':tabs.find(([key])=>route==='#'+key)?.[0]??'games'
  if(game)return <Suspense fallback={<main className="bt gate">Loading {games[game].name}…</main>}>
    <Game key={round} id={game} exit={()=>play(undefined)} retry={()=>restart(v=>v+1)}/>
  </Suspense>
  return <main className="bt social-shell">
    <header className="brand-bar"><button aria-label="BlockTok home" onClick={()=>location.hash='games'}><Logo/></button></header>
    <nav aria-label="Main" className="dock">
      {tabs.map(([id,label,Icon])=><button key={id} aria-pressed={tab===id} onClick={()=>location.hash=id}>
        <Icon/>{label}</button>)}
    </nav>
    {tab==='games'?<Reels start={last.current} play={id=>{last.current=id;play(id)}}/>:
    <div className="page-scroll" key={route}>
      {tab==='profile'?<section className="bt-profile">
        <h1>Profile</h1>
        <div className="identity-line"><img src="/pilot.svg" alt=""/><span>{email}</span>
          <button onClick={logout} aria-label="Log out" title="Log out"><LogOut/></button>
        </div>
        {wallet?<ProfileWallet key={wallet.address} wallet={wallet} qr={qr}/>:
          <section className="bt-wallet"><h2>Solana wallet</h2><p role="status">Waiting for your Privy wallet.</p>
            <button className="night" onClick={()=>location.reload()}>Reload</button></section>}
        <Posts token={token} address={wallet?.address} mine/>
      </section>:tab==='publish'?<section className="publish">
        <SquarePlus size={48}/><h1>Publish a game</h1><p>Game publishing and token creation are coming soon.</p>
      </section>:<Posts token={token} address={wallet?.address} post={post}/>}
    </div>}
  </main>
}
