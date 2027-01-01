import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Heart, Layers3, MoveHorizontal, Pointer, Target } from 'lucide-react'
import type { Simulation } from '../../../shared/arcade.ts'
import { beatKeys } from '../../../shared/games/beat.ts'
import { SHOT_RANGE } from '../../../shared/games/hoops.ts'
import { COLS, ROWS } from '../../../shared/games/reef.ts'
import type { Session } from '../session.ts'
import { drawBeat, padColors } from './beat.ts'
import { canBuild, giveUp } from '../storm/able.ts'
import { openField, type Field } from './field.ts'
import { courtScale, drawHoops } from './hoops.ts'
import { drawReef, reefCell } from './reef.ts'
import { drawStack } from './stack.ts'
import './playfield.css'

type Game = Exclude<Simulation, { kind: 'nova' }>
type Props = { game: Game; session: Session }

function steer(session: Session, aim: number) {
  session.aim = Math.round(Math.max(-SHOT_RANGE, Math.min(SHOT_RANGE, aim)))
}

export function gameKey(session: Session, key: string) {
  if (session.phase !== 'playing') return
  const game = session.sim
  const confirm = key === 'Space' || key === 'Enter'
  switch (game.kind) {
    case 'stack':
      if (confirm) session.action(1)
      break
    case 'reef': {
      const cells = COLS * ROWS
      const step: Record<string, number> = { ArrowUp: -COLS, ArrowDown: COLS, ArrowLeft: -1, ArrowRight: 1 }
      const index = Math.max(0, session.cursor)
      if (step[key]) session.cursor = (index + step[key] + cells) % cells
      if (confirm) session.action(index + 1)
      break
    }
    case 'beat': {
      const pad = beatKeys.indexOf(key.slice(3))
      if (pad >= 0) session.action(pad+1)
      break
    }
    case 'hoops':
      if (key === 'ArrowLeft' || key === 'KeyA') steer(session,session.aim-32)
      if (key === 'ArrowRight' || key === 'KeyD') steer(session,session.aim+32)
      if (confirm) session.action(session.aim + SHOT_RANGE + 1)
  }
}

export function Status({ game }: { game: Game }) {
  return <div className="game-status">
    {game.kind === 'stack' && <><small>Floor</small><strong>{game.height} / {game.target}</strong></>}
    {game.kind === 'reef' && <><small>Moves</small><strong>{game.moves}</strong></>}
    {game.kind === 'beat' && <>
      <span className="life" aria-label={`${game.lives} lives`}>{[1,2,3,4,5,6].map(n =>
        <Heart key={n} fill={n <= game.lives ? 'currentColor' : 'transparent'}/>)}</span>
      <small>{game.hits} hits</small>
    </>}
    {game.kind === 'hoops' && <><small>{18-game.shots} shots left</small><strong>{game.baskets} / 10</strong></>}
  </div>
}

function Shoot({ session }: { session: Session }) {
  const origin = useRef(0)
  function aim(e: PointerEvent<HTMLButtonElement>) {
    const field = e.currentTarget.parentElement!
    steer(session,(e.clientX-origin.current)/courtScale(field.clientWidth,field.clientHeight))
  }
  return <button className="shoot" aria-label="Shoot basketball"
    onPointerDown={e => {
      if (!e.isPrimary) return
      e.currentTarget.setPointerCapture(e.pointerId)
      session.aiming = true
      session.aim = 0
      origin.current = e.clientX
    }}
    onPointerMove={e => { if (e.isPrimary && session.aiming) aim(e) }}
    onPointerUp={e => {
      if (!e.isPrimary || !session.aiming) return
      aim(e)
      session.action(session.aim + SHOT_RANGE + 1)
      session.aiming = false
    }}
    onLostPointerCapture={() => { session.aiming = false }}
    onClick={e => { if (!e.detail) session.action(session.aim + SHOT_RANGE + 1) }}/>
}

export function Playfield({ session, game }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null), [painted, paint] = useState(() => !canBuild())
  useLayoutEffect(() => {
    const el = canvas.current!
    // The full scene needs a graphics card. Everywhere else the game is painted flat, with the same rules in the same places.
    if (!painted) {
      let field: Field | null = null, gone = false
      session.waiting = true
      const observer = new ResizeObserver(() => field?.resize(Math.max(1, el.clientWidth), Math.max(1, el.clientHeight)))
      openField(el, game, session).then(made => {
        if (gone) return made.dispose()
        field = made
        observer.observe(el)
        session.draw = made.draw
        session.waiting = false
        el.classList.add('ready')
      }).catch(() => { giveUp(); if (!gone) { session.waiting = false; paint(true) } })
      return () => { gone = true; observer.disconnect(); session.draw = undefined; field?.dispose() }
    }
    el.classList.add('ready')
    const c = el.getContext('2d')!
    const sprite = new Image()
    let width: number, height: number
    function render() {
      c.clearRect(0,0,width,height)
      c.save()
      switch (game.kind) {
        case 'stack': drawStack(c,game,width,height); break
        case 'reef': drawReef(c,game,width,height,sprite,session.cursor); break
        case 'beat': drawBeat(c,game,width,height); break
        case 'hoops': drawHoops(c,game,width,height,sprite,session.aim,session.aiming); break
      }
      c.restore()
    }
    function resize() {
      width = el.clientWidth
      height = el.clientHeight
      const scale = Math.min(devicePixelRatio, 2, Math.sqrt(3200000/(width*height)))
      el.width = width*scale
      el.height = height*scale
      c.setTransform(scale,0,0,scale,0,0)
      c.lineCap = c.lineJoin = 'round'
      render()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    if (game.kind === 'hoops') sprite.src = '/arcade/ball.webp'
    if (game.kind === 'reef') sprite.src = '/arcade/pearls.webp'
    session.draw = render
    return () => {
      observer.disconnect()
      session.draw = undefined
    }
  },[game,session,painted])

  function cell(e: PointerEvent<HTMLCanvasElement>) {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect()
    return reefCell(width,height,e.clientX-left,e.clientY-top)
  }
  return <>
    <canvas key={painted ? 'painted' : 'built'} ref={canvas} className="field" aria-label={`${game.kind} play area`}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId)
        if (game.kind === 'reef') session.cursor = cell(e)
      }}
      onPointerMove={e => {
        if (game.kind === 'reef' && e.pointerType === 'mouse') session.cursor = cell(e)
      }}
      onPointerUp={e => {
        if (game.kind === 'stack') session.action(1)
        if (game.kind === 'reef') {
          const i = cell(e)
          if (i >= 0) session.action(i+1)
          session.cursor = -1
        }
      }}
      onPointerLeave={() => { session.cursor = -1 }} />
    {game.kind === 'stack' && <button className="drop-floor" onClick={() => session.action(1)}>
      <Layers3/>Drop block <kbd>Space</kbd>
    </button>}
    {game.kind === 'reef' && <div className="instruction"><Pointer/>Tap groups of 2 or more</div>}
    {game.kind === 'beat' && <>
      <div className="pads">
        {beatKeys.map((letter,i) => <button key={letter} aria-label={`Beat ${letter}`}
          style={{ '--pad-color': padColors[i] } as CSSProperties}
          className={game.tick-game.pressed[i] < 6 ? 'lit' : ''}
          onPointerDown={() => session.action(i+1)}
          onClick={e => { if (!e.detail) session.action(i+1) }}>{letter}</button>)}
      </div>
      <div className="instruction"><Target/>Hit the pads on the beat</div>
    </>}
    {game.kind === 'hoops' && <>
      {game.ready && <Shoot session={session}/>}
      <div className="instruction"><MoveHorizontal/>
        <span className="wide">Drag the ball or aim with arrows &middot; Space to shoot</span>
        <span className="narrow">Drag the ball sideways &amp; release</span>
      </div>
    </>}
  </>
}
