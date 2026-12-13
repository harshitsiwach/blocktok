import { FLIGHT_TIME, RIM_HEIGHT, shotAt, type HoopHeat } from '../../../shared/games/hoops.ts'

export const courtScale = (w: number, h: number) => Math.min(w/1120,h/1250)

function board(c: CanvasRenderingContext2D, pole: number) {
  c.fillStyle = '#281832'
  c.fillRect(-18,0,36,pole)
  c.fillStyle = '#613341'
  c.fillRect(6,0,8,pole)
  c.fillStyle = '#130e25af'
  c.fillRect(-72,pole-12,144,12)
  c.beginPath()
  c.roundRect(-240,-231,480,284,22)
  const glass = c.createLinearGradient(-184,-226,174,60)
  glass.addColorStop(0,'#faab7fdf')
  glass.addColorStop(.3,'#fff7d7c7')
  glass.addColorStop(.32,'#feb983bd')
  glass.addColorStop(1,'#e4684ad9')
  c.fillStyle = glass
  c.fill()
  c.lineWidth = 21
  c.strokeStyle = '#1b132b'
  c.stroke()
  c.strokeStyle = '#ffcf9b'
  c.lineWidth = 5
  c.stroke()
  c.lineWidth = 10
  c.strokeStyle = '#a93422'
  c.strokeRect(-91,-145,182,132)
  c.fillStyle = '#42172b'
  c.fillRect(-38,-28,76,50)
  c.beginPath()
  c.ellipse(0,0,134,19,0,0,Math.PI*2)
  c.fillStyle = '#211d326b'
  c.fill()
  c.strokeStyle = '#822109'
  c.lineWidth = 14
  c.stroke()
}

function net(c: CanvasRenderingContext2D, tug: number) {
  c.lineWidth = 3.5
  c.strokeStyle = '#fffde6e6'
  for (let i=0; i<13; i++) {
    const t = i/12
    const x = (t-.5)*239
    c.beginPath()
    c.moveTo(x,13 + Math.sin(t*Math.PI)*6)
    for (let j=1; j<=6; j++) {
      const dx = j%2 ? (i%2 ? 12 : -12) : 0
      c.lineTo(x*(1-.047*j)+dx,j*(22+tug*4)+18+Math.sin(t*Math.PI)*7)
    }
    c.stroke()
  }
  c.beginPath()
  c.ellipse(0,0,134,19,0,0,Math.PI)
  c.strokeStyle = '#721920'
  c.lineWidth = 18
  c.stroke()
  c.lineWidth = 12
  c.strokeStyle = '#ff5221'
  c.stroke()
  c.lineWidth = 3
  c.strokeStyle = '#ffec79'
  c.stroke()
}

export function drawHoops(c: CanvasRenderingContext2D, game: HoopHeat, w: number, h: number,
  sprite: HTMLImageElement, aim: number, aiming: boolean) {
  const u = courtScale(w,h)
  const rise = h*.45/RIM_HEIGHT
  const rimX = w*.5 + game.rim*u, rimY = h*.35
  const made = game.made && game.age < FLIGHT_TIME+19
  c.save()
  c.translate(rimX,rimY)
  c.scale(u,u)
  board(c,h*.45/u)
  if (!made) net(c,0)
  c.restore()
  c.beginPath()
  c.ellipse(w*.5,h*.8+u*122,u*136,u*23,0,0,Math.PI*2)
  c.fillStyle = '#17091bad'
  c.fill()
  if (game.ready) {
    for (let age=4; age<=FLIGHT_TIME; age+=2) {
      const pos = shotAt(aim,age)
      c.beginPath()
      c.arc(w*.5+pos.x*u,h*.8-pos.y*rise,Math.max(2.5,u*(aiming ? 9 : 6)),0,Math.PI*2)
      c.fillStyle = aiming ? '#fff694' : '#ffffffe6'
      c.fill()
    }
    c.strokeStyle = '#fffbac'
    c.lineWidth = Math.max(2,u*6)
    c.beginPath()
    c.ellipse(w*.5+aim*u,rimY,u*24,u*18,0,0,Math.PI*2)
    c.stroke()
  }
  const age = game.ready ? 0 : game.age
  const shot = shotAt(game.aim,age)
  const size = shot.radius*u
  let x = w*.5 + shot.x*u
  if (made) x = rimX+(x-rimX)*Math.max(0,1-(age-FLIGHT_TIME)/7)
  const y = h*.8 - shot.y*rise
  c.save()
  c.translate(x,y)
  c.rotate(age*.144-.32)
  if (game.streak >= 3 || aiming) {
    c.shadowBlur = 24
    c.shadowColor = '#ffef72'
  }
  if (sprite.naturalWidth) c.drawImage(sprite,-size,-size,size*2,size*2)
  c.restore()
  if (made) {
    const t = (age-FLIGHT_TIME)/19
    c.translate(rimX,rimY)
    c.scale(u,u)
    net(c,Math.sin(t*Math.PI))
    c.fillStyle = '#ffed7a'
    c.globalAlpha = 1-t
    for (let i=0; i<22; i++) {
      c.fillRect(Math.cos(i*2.6)*(174+t*152),Math.sin(i*2.6)*t*173,12,12)
    }
  }
}
