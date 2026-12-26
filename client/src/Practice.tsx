import { useLayoutEffect, useRef, useState } from 'react'
import { games, type GameId } from '../../shared/catalog.ts'
import { Arena } from './Arena.tsx'
import { AudioEngine } from './audio.ts'
import { createView } from './scene/world.ts'
import { Session } from './session.ts'
import './menus.css'
import './feed.css'

export default function Practice({id,exit,retry}:{id:GameId;exit:()=>void;retry:()=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const [session,set]=useState<Session>()
  useLayoutEffect(()=>{
    const audio=new AudioEngine()
    audio.settings(true,false)
    const enable=()=>audio.unlock()
    window.addEventListener('pointerdown',enable,{once:true})
    window.addEventListener('keydown',enable,{once:true})
    const world=canvas.current?createView(canvas.current):null
    world?.changeShip(0)
    const run=new Session(id,crypto.getRandomValues(new Uint32Array(1))[0],null,0,audio,world,
      r=>{r.result='practice'},{type:'solo'})
    set(run)
    let last=performance.now()
    let frame=requestAnimationFrame(draw)
    function draw(time:number){
      run.frame(Math.max(0,Math.min(.12,(time-last)/1000)))
      last=time
      frame=requestAnimationFrame(draw)
    }
    return ()=>{
      window.removeEventListener('pointerdown',enable)
      window.removeEventListener('keydown',enable)
      cancelAnimationFrame(frame)
      world?.dispose()
      audio.dispose()
    }
  },[id])
  return <main className={'slide '+id+(id==='nova'?' racing':' in-game')} aria-label={games[id].name}>
    <img className="backdrop" alt="" src={id==='nova'?'/orbit.webp':'/arcade/'+id+'.webp'}/>
    <div className="shade"/>
    {id==='nova'&&<canvas ref={canvas} className="stage"/>}
    {session&&<Arena simple session={session} menu={exit} home={exit} retry={retry} board={exit} invite={exit}
      next={id} actions={null} blocked={false} rewards={exit}/>}
  </main>
}
