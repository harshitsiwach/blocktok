import type { Flight } from '../../../shared/flight.ts'

// Some embedded wallet browsers disable WebGL. Project the same course and
// use sprites baked from our Three.js models rather than changing the rules.
export class LiteView {
  motion = true
  private ctx: CanvasRenderingContext2D
  private atlas = new Image()
  private crystal = new Image()
  private time = 0
  private index = -1

  constructor(canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!
    this.crystal.src = '/crystal.svg'
    window.addEventListener('resize', this.resize)
    this.resize()
  }

  private resize = () => {
    const ratio = Math.min(devicePixelRatio, 2)
    this.ctx.canvas.width = innerWidth*ratio
    this.ctx.canvas.height = innerHeight*ratio
    this.ctx.scale(ratio, ratio)
  }

  changeShip(index: number) {
    if (this.index === index) return
    this.index = index
    this.atlas.src = `/ship-${index}.webp`
  }

  menu(dt: number) {
    const c = this.ctx, w = innerWidth, h = innerHeight
    this.time += dt
    const portrait = w/h < 1.02
    const width = portrait ? Math.min(w*.87, h*.575)/.476 : Math.min(w, h*.93/.476)
    const height = width * 9/16
    const x = w*(portrait ? .469 : .707)-width*.707
    const y = h*(portrait ? .463 : .49)-height*.49 + (this.motion ? 4*Math.sin(this.time*1.4) : 0)
    c.clearRect(0,0,w,h)
    if (!this.atlas.naturalWidth) return
    c.drawImage(this.atlas, 0,0,1600,900,x,y,width,height)
    const fade = c.createLinearGradient(0,y+height*.78,0,y+height)
    fade.addColorStop(0,'black')
    fade.addColorStop(1,'transparent')
    c.globalCompositeOperation = 'destination-in'
    c.fillStyle = fade
    c.fillRect(0,0,w,h)
    c.globalCompositeOperation = 'source-over'
  }

  race(f: Flight) {
    const c = this.ctx, w = innerWidth, h = innerHeight, horizon = h*.375
    const span = Math.min(h*.275, w*.286)
    const follow = f.x / 100 * (w > h ? .54 : .94)
    const point = (lane: number, d: number) => {
      const perspective = 1/(1+d/16)
      const x = w*.5 + (lane-follow)*span*perspective
      const y = horizon + h*.48*perspective
      return { x, y, size: span*perspective }
    }
    c.clearRect(0,0,w,h)
    const water = c.createLinearGradient(0,horizon,0,h)
    water.addColorStop(0,'#ec96bc00')
    water.addColorStop(.17,'#422f69')
    water.addColorStop(1,'#0a1333')
    c.fillStyle = water
    c.fillRect(0,horizon,w,h-horizon)
    c.beginPath()
    for (const [lane, d] of [[-2.5,-6],[2.5,-6],[2.5,190],[-2.5,190]]) {
      const { x, y } = point(lane,d)
      c.lineTo(x,y)
    }
    c.fillStyle = f.boost ? '#113869' : '#0c1938'
    c.fill()
    for (let i = -2.5; i <= 2.5; i++) {
      const outer = Math.abs(i) === 2.5
      const a = point(i,-6), b = point(i,190)
      c.beginPath()
      c.moveTo(a.x, a.y)
      c.lineTo(b.x, b.y)
      c.lineWidth = outer ? 5 : 2
      c.shadowBlur = outer ? 14 : 4
      c.strokeStyle = c.shadowColor = outer ? (i < 0 ? '#51faff' : '#ff75df') : '#559ae6'
      c.stroke()
    }
    c.shadowBlur = 0
    for (let d = 74 - f.distance/100 % 10; d > -7; d -= 10) {
      const {x, y, size} = point(-2.5,d)
      c.fillStyle = '#618cfa38'
      c.fillRect(x, y, size*5, 1)
    }
    for (let i = Math.min(f.cursor+24,f.items.length-1); i >= f.cursor; i--) {
      const { at, kind, lane } = f.items[i]
      const d = (at-f.distance)/100
      if (d > 164) continue
      const { x, y, size } = point(lane, d)
      c.save()
      c.translate(x,y-size*.34)
      c.scale(size,size)
      c.shadowBlur = Math.min(20, size*.25)
      if (kind === 'shard') {
        c.shadowColor = '#ffb200'
        c.drawImage(this.crystal,-.24,-.24,.48,.48)
      } else if (kind === 'repair') {
        c.fillStyle = c.shadowColor = '#24ffdb'
        c.fillRect(-.25,-.066,.5,.132)
        c.fillRect(-.066,-.25,.132,.5)
      } else {
        c.rotate(i + f.tick*.008)
        c.fillStyle = '#591534'
        c.strokeStyle = c.shadowColor = '#ff552f'
        c.lineWidth = .029
        c.beginPath()
        for (let j = 0; j < 10; j++) {
          const a = j*Math.PI/5, r = .42 + Math.cos(j*3.7)*.045
          c.lineTo(Math.cos(a)*r, Math.sin(a)*r)
        }
        c.closePath()
        c.fill()
        c.moveTo(.1,-.4); c.lineTo(-.14,-.09); c.lineTo(.17,.15); c.lineTo(-.03,.41)
        c.stroke()
      }
      c.restore()
    }
    const {x,y} = point(f.x/100,0)
    if (this.atlas.naturalWidth && f.hull && f.shield%10 < 7) {
      c.drawImage(this.atlas,0,900,400,400,x-span*.44,y-span*.66,span*.88,span*.88)
    }
  }

  dispose() { window.removeEventListener('resize', this.resize) }
}
