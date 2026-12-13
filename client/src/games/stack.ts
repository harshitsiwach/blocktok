import type { Floor, SkyStack } from '../../../shared/games/stack.ts'

const palettes = [
  ['#ceb7ff','#9453ff','#5e25df','#2a1879'],
  ['#a4fbff','#32d1ff','#117bf2','#153f9b'],
  ['#afffed','#55f9b6','#03c8a1','#01637b'],
  ['#fff9b5','#ffdb33','#fc9015','#bd4f0c'],
  ['#ffc694','#ff6640','#e32a38','#981741'],
  ['#ffd6f8','#ff77ca','#ee45a4','#841766'],
]
const pitch = 194
const sx = .65, sy = .269

function slab(c: CanvasRenderingContext2D, floor: Floor, y: number, level: number, hot = false) {
  const colors = palettes[(level+60)%palettes.length]
  const { x, z, width, depth } = floor
  c.save()
  c.translate((x-z)*sx,y+(x+z)*sy)
  const frontX = (width-depth)*sx/2, frontY = (width+depth)*sy/2
  const top = new Path2D()
  top.moveTo(frontX,frontY)
  top.lineTo(-(width+depth)*sx/2,(depth-width)*sy/2)
  top.lineTo(-frontX,-frontY)
  top.lineTo((width+depth)*sx/2,(width-depth)*sy/2)
  top.closePath()
  const roof = c.createLinearGradient(0,-frontY,0,frontY)
  roof.addColorStop(0,hot ? '#fffc98' : colors[0])
  roof.addColorStop(1,hot ? '#ffbb1e' : colors[1])
  c.fillStyle = roof
  c.fill(top)
  c.strokeStyle = colors[1]
  c.lineWidth = 10
  c.stroke(top)
  for (const side of [-1,1]) {
    const length = side < 0 ? width : depth
    c.save()
    c.transform(side*sx,-sy,0,1,frontX,frontY)
    const face = c.createLinearGradient(0,0,0,pitch)
    const i = side < 0 ? 1 : 2
    face.addColorStop(0, colors[i])
    face.addColorStop(1, colors[i+1])
    c.fillStyle = face
    c.fillRect(0,0,length,pitch)
    c.fillStyle = colors[3]
    c.fillRect(0,pitch-12,length,13)
    if (level < 0) c.fillRect(0,0,length,pitch)
    const count = Math.floor(length/133)
    const step = length/count
    for (let j=0; j<count; j++) {
      const wx = (j+.18)*step
      c.fillStyle = '#ffffff66'
      c.fillRect(wx,43,step*.65,111)
      c.fillStyle = '#102959'
      c.fillRect(wx,37,step*.65,111)
      c.fillStyle = (level+side+j*2)%5 === 0 ? '#fff09e' : '#436dae'
      c.fillRect(wx+6,45,step*.65-12,95)
      c.fillStyle = '#ffffff55'
      c.fillRect(wx+11,45,7,84)
    }
    c.fillStyle = '#ffffff99'
    c.fillRect(0,0,length,8)
    c.fillRect(0,0,3,pitch-12)
    c.restore()
  }
  c.scale(.885,.885)
  c.lineWidth = 6
  c.strokeStyle = '#ffffff69'
  c.stroke(top)
  c.restore()
}

export function drawStack(c: CanvasRenderingContext2D, game: SkyStack, w: number, h: number) {
  const k = Math.min(w/2820,h/2370)
  const age = game.tick-game.lastDrop
  const settle = Math.max(0,1-age/12)**2
  const {x,z} = game.top
  const dx = (x-z)*sx, dy = (x+z)*sy
  c.translate(w*.5,h*.52)
  c.scale(k,k)
  c.translate(-dx,-dy-pitch*settle)
  // Anchor the camera on the last landing. Floors below the visible part of
  // the tower stay in the simulation but need no paint.
  const count = Math.ceil(h/(pitch*k)) + 1
  for (let i=game.height-count; i<=game.height; i++) {
    slab(c,game.floors[Math.max(i,0)],(game.height-i)*pitch,i)
  }
  if (game.perfect && age < 28) {
    c.save()
    c.translate(dx,dy)
    c.scale(1+age*.024,1+age*.024)
    c.globalAlpha = (1-age/28)**2
    c.lineWidth = 25
    c.strokeStyle = '#fffca1'
    c.beginPath()
    c.moveTo(0,-game.top.depth*sy)
    c.lineTo(game.top.width*sx,0)
    c.lineTo(0,game.top.depth*sy)
    c.lineTo(-game.top.width*sx,0)
    c.closePath()
    c.stroke()
    c.restore()
  }
  if (!game.over) {
    const block = game.moving
    const aligned = Math.abs(block[game.axis]-game.top[game.axis]) <= 58
    c.globalAlpha = 1-settle
    slab(c,block,-pitch-46*settle,game.height+1,aligned)
    c.globalAlpha = 1
  }
  if (game.cut && game.tick-game.cut.tick < 45) {
    const {part, tick, spin, axis} = game.cut
    const t = (game.tick-tick)/45
    c.save()
    c.translate((part.x-part.z)*sx,(part.x+part.z)*sy + t*t*3290)
    c.rotate(t*spin*(axis === 'x' ? 2.4 : -2.4))
    c.globalAlpha = 1-t*t
    slab(c,{...part,x:0,z:0},0,game.height)
    c.restore()
  }
}
