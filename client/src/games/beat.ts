import { BEAT, LEAD, type BeatFlux } from '../../../shared/games/beat.ts'

export const padColors = ['#0bfaff','#ff4fa7','#caff31','#ff9445']

export function drawBeat(c: CanvasRenderingContext2D, game: BeatFlux, w: number, h: number) {
  const span = Math.min(w*.91,h*.95,790)
  const hit = h*.79, start = h*.192
  const pulse = (1-game.tick%BEAT/BEAT)**3
  const position = (lane: number, t: number) => {
    const fraction = t*(.52+.48*t)
    const width = span*(.39+.61*fraction)
    return { x: w/2 + (lane-2)*width/4, y: start + fraction*(hit-start), unit: width/4 }
  }
  const strip = (n: number, until: number) => {
    const p = new Path2D()
    const a = position(n,0), b = position(n+1,0), u = position(n,until), v = position(n+1,until)
    p.moveTo(a.x,a.y)
    p.lineTo(b.x,b.y)
    p.lineTo(v.x,v.y)
    p.lineTo(u.x,u.y)
    p.closePath()
    return p
  }
  for (let lane=0; lane<4; lane++) {
    const color = padColors[lane]
    const pad = c.createLinearGradient(0,start,0,hit)
    pad.addColorStop(0,'#090328a8')
    pad.addColorStop(.88,'#100734ea')
    pad.addColorStop(1,game.tick-game.pressed[lane] < 8 ? color : '#1b123f')
    c.fillStyle = pad
    c.fill(strip(lane,1))
    c.lineWidth = 1.8
    c.strokeStyle = color+'97'
    c.stroke(strip(lane,1))
  }
  for (let i=0; i<3; i++) {
    const t = (game.tick%BEAT + i*BEAT)/LEAD
    const a = position(0,t)
    c.fillStyle = '#c2ccff5e'
    c.fillRect(a.x,a.y,a.unit*4,1.8)
  }
  c.shadowColor = '#f7aeff'
  c.shadowBlur = 9+pulse*21
  c.fillStyle = '#fff'
  c.fillRect(w/2-span*.514,hit-4,span*1.028,4+pulse*3)
  for (let i=game.cursor; i<game.notes.length; i++) {
    const { at, lane } = game.notes[i]
    if (at-game.tick > LEAD) break
    const t = Math.min(1.037,1-(at-game.tick)/LEAD)
    const {x,y,unit} = position(lane+.5,t)
    const color = padColors[lane]
    const length = Math.min(unit*.28,h*.05)
    const trail = c.createLinearGradient(0,y-h*.09,0,y)
    trail.addColorStop(0,color+'00')
    trail.addColorStop(1,color+'90')
    c.shadowBlur = 0
    c.fillStyle = trail
    c.fillRect(x-unit*.39,y-h*.09,unit*.78,h*.09)
    c.fillStyle = c.shadowColor = color
    c.shadowBlur = 18
    c.beginPath()
    c.roundRect(x-unit*.45,y-length*.5,unit*.9,length,length*.34)
    c.fill()
    c.shadowBlur = 0
    c.strokeStyle = '#ffffffc3'
    c.lineWidth = 2
    c.stroke()
    c.fillStyle = '#fff'
    c.fillRect(x-unit*.31,y-1.8,unit*.62,3.6)
  }
  const p = (game.tick-game.lastHit)/24
  if (p < 1) {
    const {x,unit} = position(game.lastLane+.5,1)
    c.fillStyle = padColors[game.lastLane]
    c.globalAlpha = 1-p
    for (let i=0; i<22; i++) {
      c.fillRect(x+Math.cos(i*4)*p*unit*1.4,hit-(.2+.8*Math.abs(Math.sin(i*55)))*p*h*.21,5,9)
    }
  }
}
