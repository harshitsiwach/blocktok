import { COLS, ROWS, type ReefPop } from '../../../shared/games/reef.ts'

const unit = (w: number, h: number) => Math.min(w*.913/COLS,h*.645/ROWS,112)

export function reefCell(w: number, h: number, x: number, y: number) {
  const d = unit(w,h)
  const col = Math.floor((x-w/2)/d+COLS/2)
  const row = Math.floor((y-h*.522)/d+ROWS/2)
  return col >= 0 && col < COLS && row >= 0 && row < ROWS ? col+row*COLS : -1
}

export function drawReef(c: CanvasRenderingContext2D, game: ReefPop, w: number, h: number,
  sprite: HTMLImageElement, cursor: number) {
  const d = unit(w,h)
  for (let i=0; i<25; i++) {
    const x = (w/25)*(i+.5)+Math.sin(i*21+game.tick*.013)*9
    const y = h-((i*109+game.tick*(.5+i%4*.28))%h)
    c.beginPath()
    c.arc(x,y,(i%6+1)*1.72,0,2*Math.PI)
    c.lineWidth = 1.6
    c.strokeStyle = '#a7fffb93'
    c.stroke()
  }
  c.translate(w/2-d*COLS/2,h*.522-d*ROWS/2)
  const frame = new Path2D()
  frame.roundRect(-d*.135,-d*.135,(COLS+.27)*d,(ROWS+.27)*d,d*.43)
  const tint = c.createLinearGradient(0,0,0,d*ROWS)
  tint.addColorStop(0,'#0a4188e0')
  tint.addColorStop(1,'#10074de6')
  c.fillStyle = tint
  c.shadowColor = '#04104dba'
  c.shadowBlur = 22
  c.fill(frame)
  c.shadowBlur = 0
  c.strokeStyle = '#9cfff9c5'
  c.lineWidth = 2.5
  c.stroke(frame)
  const age = game.tick-game.lastPop
  const group = cursor >= 0 ? game.group(cursor) : []
  c.save()
  c.clip(frame)
  for (let i=0; i<game.board.length; i++) {
    const x = (i%COLS+.5)*d, y = (Math.floor(i/COLS)+.5)*d
    const selected = group.includes(i)
    const error = i === game.wrong && game.tick-game.lastMiss < 16
    const fall = game.drops[i]*d*Math.max(0,1-age/14)**2
    c.save()
    c.translate(x+(error ? Math.sin(game.tick*1.3)*4 : 0),y-fall)
    if (selected || error) {
      c.beginPath()
      c.arc(0,0,d*.485,0,Math.PI*2)
      c.strokeStyle = error ? '#ff3655' : group.length>1 ? '#fff87d' : '#a1ccff'
      c.lineWidth = d*.055
      c.stroke()
    }
    const side = d*(selected ? .965 : .921)
    const color = game.board[i]
    if (sprite.naturalWidth) {
      c.rotate(Math.sin(i*2.4+game.tick*.04)*.07)
      c.drawImage(sprite,color*240,0,240,240,-side/2,-side/2,side,side)
    }
    c.restore()
  }
  c.restore()
  if (age < 24) {
    const p = age/24
    c.globalAlpha = (1-p)**2
    for (const i of game.removed) {
      const x = (i%COLS+.5)*d, y = (Math.floor(i/COLS)+.5)*d
      c.strokeStyle = '#bfffff'
      c.lineWidth = 4*(1-p)
      c.beginPath()
      c.arc(x,y,d*(.26+p*.65),0,Math.PI*2)
      c.stroke()
      c.fillStyle = '#fff7af'
      for (let j=0; j<9; j++) {
        c.beginPath()
        c.arc(x+(p+.14)*d*Math.cos(j*11),y+(p+.14)*d*Math.sin(j*11),.07*d*(1-p),0,Math.PI*2)
        c.fill()
      }
    }
  }
}
