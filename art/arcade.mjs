import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

// Draw at print resolution once. Phones load the compressed layers, not this
// generator or a separate animation loop for every game in the feed.
function paint() {
  const images = {}
  const tau = Math.PI*2
  let c, seed = 103
  function r(a = 0, b = 1) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return a + (b-a) * seed/4294967296
  }
  function picture(name, draw, w = 1600, h = 1000, scale = 1.25) {
    const canvas = document.createElement('canvas')
    canvas.width = w*scale
    canvas.height = h*scale
    c = canvas.getContext('2d')
    c.scale(scale,scale)
    c.lineJoin = c.lineCap = 'round'
    draw()
    images[name] = canvas.toDataURL('image/webp', .92).split(',')[1]
  }
  function stops(g, colors) {
    colors.forEach((color, i) => g.addColorStop(i/(colors.length-1), color))
    return g
  }
  const line = (x,y,u,v,...colors) => stops(c.createLinearGradient(x,y,u,v),colors)
  const radial = (x,y,d,...colors) => stops(c.createRadialGradient(x,y,0,x,y,d),colors)
  function box(x,y,w,h,fill) {
    c.fillStyle = fill
    c.fillRect(x,y,w,h)
  }
  function path(d, fill, stroke, width = 1) {
    const p = typeof d === 'string' ? new Path2D(d) : d
    if (fill) { c.fillStyle = fill; c.fill(p) }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(p) }
    return p
  }
  function ellipse(x,y,rx,ry,fill,stroke,width) {
    const p = new Path2D()
    p.ellipse(x,y,rx,ry,0,0,tau)
    return path(p,fill,stroke,width)
  }
  const dot = (x,y,d,fill,stroke,width) => ellipse(x,y,d,d,fill,stroke,width)
  function glow(x,y,rx,ry,color) {
    c.save()
    c.translate(x,y)
    c.scale(rx,ry)
    box(-1,-1,2,2,radial(0,0,1,color, color.slice(0,7)+'00'))
    c.restore()
  }
  function place(x,y,s,angle,draw) {
    c.save()
    c.translate(x,y)
    c.rotate(angle)
    c.scale(s,s)
    draw()
    c.restore()
  }
  function sparkle(x,y,s,col = '#fff') {
    place(x,y,s/10,.15,() => {
      glow(0,0,21,21,'#fff7c377')
      path('M0-15 Q1-1 11 0 Q1 1 0 15 Q-1 1-11 0 Q-1-1 0-15',col)
    })
  }
  function sparks(count, color, max = 2) {
    for (let i = 0; i < count; i++) {
      const x = r(0,1600), y = r(0,1000), d = r(.2, max)
      if (i%32 === 0) glow(x,y,d*5,d*5,color)
      dot(x,y,d,color)
    }
  }
  function city(base, height, color, lights, width) {
    for (let x = -70; x < 1600;) {
      const w = r(.44,1.34)*width, h = r(.1,1)*height
      const y = base-h
      box(x,y,w,h+3,color)
      box(x+w*.7,y,w*.3,h,'#0605232b')
      if (r() < .6) {
        box(x+w*.19,y-14,w*.5,15,color)
        box(x+w*.33,y-43,2,39,color)
        dot(x+w*.33,y-43,1.7,lights)
      }
      const nx = Math.ceil(w/11)
      for (let row = 0; row < h-14; row += 13) {
        for (let col = 0; col < nx; col++) {
          if (r() < .26) box(x+(col+.24)*w/nx,y+row+7,w/nx*.48,4,lights)
        }
      }
      x += w-.6
    }
  }
  function cloud(x,y,s) {
    place(x,y,s,0,() => {
      glow(0,0,260,68,'#e3fcffb0')
      for (let i = 0; i < 42; i++) {
        const a = r(-185,180), h = (1-Math.abs(a)/188)*r(15,91)
        const b = r(-h*.6,13), w = r(12,42) + h*.43
        ellipse(a,b,w,w*.78,line(a,b-w*.67,a,b+w*.74,'#ffffff','#fffbff','#c2e9ff','#84b9fb'))
      }
      glow(3,23,214,52,'#caeafff0')
    })
  }
  function balloon(x,y,size,color) {
    place(x,y,size,.08,() => {
      path('M-18 49 L-10 76 H10 L18 49',null,'#763151',2)
      path('M-11 72 L-9 87 H9 L11 72Z','#c66933','#833038',2)
      const p = path('M0-63 C68-63 80 6 17 54 H-17 C-80 6-68-63 0-63Z',color)
      path('M0-63 C-36-63-53-10-11 54 L-4 54 Q-31-38 0-63 M0-63 C36-63 53-10 11 54 L4 54 Q31-38 0-63','#ffeda0')
      path(p,radial(-25,-34,103,'#fffbd992','#ffffff00','#6216509e'))
    })
  }
  picture('stack', () => {
    box(0,0,1600,1000,line(0,0,0,1000,'#1263ea','#19bbfa','#61d8fb','#ffe9cd','#64b6fa'))
    glow(1150,358,650,750,'#ebffffb3')
    for (let i = 0; i < 46; i++) {
      const x = r(60,2100), y = r(0,610)
      path(`M${x} ${y}l-860 94 140 1Z`,line(x,y,x-860,y+94,'#ffffff00','#e7fffc50','#ffffff00'))
    }
    for (let i = 0; i < 26; i++) cloud(r(-120,1700),r(418,710),r(.26,1.08))
    cloud(120,292,1.35)
    cloud(1530,265,1.3)
    for (let i = 0; i < 20; i++) {
      place(r(480,1050),r(132,382),r(.35,1.22),r(-.42,.29),() => {
        path('M-9-4 Q-2-4 0 1 Q2-3 11-2 Q2 0 0 4Z','#2664a8')
      })
    }
    city(905,282,'#7ebfef','#fff7d6a8',50)
    city(939,264,'#519bd9','#affaffb5',69)
    for (let i = 0; i < 12; i++) cloud(r(-200,1750),r(762,940),r(.45,1.3))
    city(1000,231,'#3269b8','#fffac9c7',105)
    balloon(680,358,.42,'#ff5468')
    balloon(1420,330,.63,'#ff4b24')
    balloon(882,564,.21,'#625aff')
    balloon(207,549,.27,'#ff6711')
    glow(1238,441,798,565,'#fff8c148')
  })
  function cube(x,y,s,colors) {
    const [top,bright,mid,dark] = colors
    place(x,y,s,0,() => {
      path('M-247 0 L0 95 247 0 V98 L0 194-247 98Z',line(0,25,0,194,mid,dark),dark,12)
      path('M-247 0 L0 95 V186 L-247 91Z',line(-212,9,-249,112,bright,mid),mid,8)
      path('M247 0 L0 95 V186 L247 91Z',line(238,-10,271,82,mid,dark),dark,7)
      path('M-247 0 L0-95 247 0 0 95Z',line(-72,-53,57,94,top,bright),bright,10)
      path('M-247 0 L0 95 247 0',null,'#ffffffc1',5)
      path('M0 95 V183 M-246 83 L0 179 246 83',null,'#ffffff66',3)
      for (const sign of [-1,1]) {
        c.save()
        c.transform(sign,-.384,0,1,0,90)
        for (let i = 0; i < 6; i++) {
          const x = 14+38*i
          box(x,24,26,51,'#ffffff68')
          box(x,22,26,50,dark)
          box(x+2,25,22,43, i%3 ? line(x,24,x+11,70,'#142e67','#4c79ab') : '#ffec8c')
          box(x+4,29,3,26,'#ffffff88')
        }
        c.restore()
      }
    })
  }
  picture('stack-hero',() => {
    const colors = [
      ['#c5b5ff','#9462ff','#6930e3','#302076'],
      ['#b1ffff','#58dfff','#1588ec','#144298'],
      ['#bdffef','#51fba4','#03c9a6','#026487'],
      ['#fff9b7','#ffdd42','#ff9c1d','#ca4414'],
      ['#ffbf86','#ff6543','#fc3438','#9d1740'],
    ]
    glow(515,538,478,444,'#ffffffdb')
    cloud(482,798,1.33)
    balloon(177,367,.94,'#fd5b22')
    balloon(795,184,.47,'#ec3739')
    for (let i = 0; i < 4; i++) cube([474,474,460,464][i],694-i*106,1,colors[i])
    for (const x of [260,507,754]) path(`M${x} 280v86`,null,'#fffcd9b5',5)
    cube(544,178,1,colors[4])
    for (const [x,y,s,k] of [[172,658,.25,2],[811,485,.22,3],[865,637,.12,4],[293,190,.13,1]]) {
      place(x,y,1,r(-.5,.45),() => cube(0,0,s,colors[k]))
    }
    cloud(315,844,.98)
    cloud(665,800,1.17)
    cloud(473,890,.69)
    for (let i=0; i<15; i++) sparkle(r(175,838),r(135,848),r(5,21))
  },1000,1000)

  function bubble(x,y,d) {
    dot(x,y,d,radial(x,y,d,'#bdffff00','#92faff0e','#ccffff38'),'#baffff9c',d*.023)
    place(x,y,d/100,0,() => {
      path('M-84-27 Q-72-67-32-79 M-19-84 L-12-86',null,'#ffffffd8',7)
      path('M86 14 Q79 66 34 82',null,'#b1fffce8',4)
    })
  }
  function coral(x,y,s,color) {
    function branch(len,depth) {
      const bend = r(-.5,.5)*len
      path(`M0 3 Q0 ${-len*.6} ${bend} ${-len}`,null,color,depth*3+.5)
      c.translate(bend,-len)
      if (depth <= 1) return
      for (const a of [-1,1]) place(0,0,1,a*r(.16,.82),() => branch(len*r(.46,.99),depth-1))
    }
    place(x,y,s,r(-.44,.44),() => branch(61,6))
  }
  picture('reef',() => {
    box(0,0,1600,1000,line(0,0,0,1000,'#51ffe5','#05c2de','#0266a6','#102f80','#11124b'))
    glow(969,0,886,785,'#cdfff994')
    for (let i=0; i<88; i++) {
      const x = r(100,1800), d = (x-1290)*.75
      path(`M${x} 0l${d} 962h${r(6,150)}L${x+11} 0Z`,line(0,0,0,904,'#eefff917','#08fff900'))
    }
    for (let i=0; i<570; i++) {
      const x = r(-100,1600), y = r()**3*124
      ellipse(x,y,r(8,106),r(1,5),'#d0ffff29')
    }
    for (let i=0; i<82; i++) {
      const x = r(0,1600)
      place(x,412+Math.sin(x*.01)*124+r(-33,69),r(.21,.78),-.21,() => {
        path('M-29-10 L-15-3 Q5-17 22 0 Q7 14-15 3 L-29 10Z','#024f8b6c')
      })
    }
    for (let layer=0; layer<3; layer++) {
      const tint = ['#07488c','#073173','#10194e'][layer]
      for (let x=-60; x<1700; x+= r(29,74)) {
        const y = 696 + layer*115 - Math.cos(x/1600*tau)*143 + r(-50,78)
        coral(x,y,r(.34,1.21),tint)
        ellipse(x,y+174,99,208,tint)
      }
    }
    for (let x=-10; x<1610; x+=r(30,69)) {
      const y = 910 - Math.cos(x/1600*tau)*114 + r(-34,61)
      const corals = ['#f04c78','#ef7056','#a03fb6','#4142bb']
      coral(x,y,r(.47,1.58),corals[Math.floor(r(0,4))])
      for (let i=0; i<12; i++) {
        place(x,y,r(.63,1.7),r(-1.13,1.13),() => {
          path('M0 0 Q-36-40 7-107 Q-2-64 13-39 Q14-6 0 0',line(0,0,2,-109,'#07205a',i%2 ? '#00969b' : '#16e1b8'))
        })
      }
      ellipse(x,y+108,r(68,121),153,line(0,y-52,0,y+62,'#364399','#140e59'))
    }
    for (let i=0; i<72; i++) bubble(r(0,1600),r(10,975),r(3,21))
    sparks(950,'#a5fffda6',2.2)
  })
  function star(x,y,outer,inner,color) {
    const p = new Path2D()
    for (let i=0; i<10; i++) {
      const angle = i*tau/10 - tau/4, d = i%2 ? inner : outer
      p.lineTo(x+Math.cos(angle)*d,y+Math.sin(angle)*d)
    }
    p.closePath()
    path(p,color,color,outer*.19)
  }
  function creature(k,x,y,d,angle = 0) {
    const [light,middle,dark,fin] = [
      ['#fff18d','#ff9532','#e5411d','#ff5a1a'],['#a5fffa','#12c7ff','#065ac9','#0095e8'],
      ['#fffa9c','#a0f84d','#009563','#41cc66'],['#ffbbf9','#ff69b1','#b31777','#fb3a87'],
      ['#fffca2','#ffdb0a','#f68a0a','#ff7c26'],
    ][k]
    place(x,y,d/100,angle,() => {
      dot(0,0,99,radial(0,-12,112,light,middle,dark),'#c5fff4',1.7)
      const body = radial(-20,-33,100,light,middle,dark)
      if (k === 0) {
        path('M54 1 Q93-49 83-5 Q95 42 54 23Z M-14-45 Q29-97 43-34Z',fin,dark,3)
        ellipse(-7,3,69,58,body,dark,3)
        path('M21-46 Q46 3 16 54 L28 48 Q56 4 36-40Z','#ffedbe')
        path('M28 8 Q78-3 51 27 Q35 33 28 8',fin,dark,2)
      } else if (k === 1) {
        path('M38 26 Q70 0 51-46 Q70-50 75-31 Q88-46 93-33 Q83-20 81 10 Q78 53 22 60Z',fin,dark,3)
        ellipse(-12,4,68,60,body,dark,3)
        path('M-74 23 Q-17 49 47 26 C24 76-48 74-74 23Z','#a6fcff')
        path('M-19-65 Q-32-93-36-77 M-10-65 Q-1-96 7-78',null,'#e2ffff',6)
      } else if (k === 2) {
        for (const sign of [-1,1]) {
          ellipse(sign*55,22,27,14,fin,dark,3)
          ellipse(sign*34,-41,16,14,fin,dark,3)
        }
        ellipse(0,6,62,65,body,dark,3)
        ellipse(-8,-6,53,49,body)
        for (const a of [-1,0,1]) dot(a*11,-33-Math.abs(a)*3,4,fin)
      } else if (k === 3) {
        for (let i = -2; i <= 2; i++) {
          path(`M${i*20} 12 q${i*18} 37 ${i*9} 44`,null,dark,25)
          path(`M${i*20} 12 q${i*18} 37 ${i*9} 42`,null,fin,21)
        }
        ellipse(0,-10,63,58,body,dark,3)
        dot(25,-46,6,'#ffe1fa')
        dot(35,-37,4,'#ffe1fa')
      } else {
        star(0,4,77,45,body)
        for (let i=0; i<5; i++) dot(Math.sin(i*tau/5)*59,5-Math.cos(i*tau/5)*59,4,fin)
      }
      const cx = [-22,-26,-6,0,0][k], cy = k===3 ? -5 : 5
      for (const sign of [-1,1]) {
        const ex = cx+sign*22
        ellipse(ex,cy-3,10,14,'white')
        ellipse(ex-1,cy-2,8.5,12,'#251235')
        dot(ex-4,cy-7,3.4,'white')
        ellipse(ex+sign*5,cy+13,9,4,'#f74f6ab8')
      }
      path(`M${cx-10} ${cy+12}q10 7 20 0q-10 24-20 0`,'#38143c','#38143c',2.3)
      ellipse(cx,cy+19,5,2.3,'#ff6394')
      bubble(0,0,98)
      dot(-55,-69,8,'#ffffffbe')
    })
  }
  picture('pearls',() => {
    for (let i=0; i<5; i++) creature(i,120+i*240,120,116)
  },1200,240,1)
  picture('reef-hero', () => {
    glow(508,479,475,470,'#6cffffe3')
    for (let i=0; i<42; i++) bubble(r(69,911),r(132,869),r(5,38))
    creature(2,651,250,167,.24)
    creature(4,277,306,148,-.23)
    creature(1,309,690,180,-.27)
    creature(3,684,655,191,.24)
    creature(0,470,465,219,-.09)
    for (let i=0; i<17; i++) sparkle(r(156,828),r(185,772),r(7,25))
  },1000,1000)

  picture('beat',() => {
    box(0,0,1600,1000,line(0,0,0,750,'#0b0832','#27106f','#bc28bd','#f849a5','#200556'))
    glow(972,511,711,364,'#ff38e1')
    sparks(1200,'#ffecffaf',1.42)
    c.save()
    c.clip(dot(1049,483,257,line(0,201,0,671,'#fff991','#f66083','#d10793')))
    for (let y=380; y<699; y+=26) box(700,y,700,3+(y-380)/19,'#820d86')
    c.restore()
    for (let x=-200; x<1710; x+=r(29,95)) {
      const y=r(115,491)
      box(x,y,4,600,line(0,y,0,600,'#ffffff00','#e323c3ad'))
    }
    city(719,284,'#4b1389','#f551e4',51)
    city(716,243,'#210759','#11cff8',93)
    city(720,118,'#090630','#9573ff',57)
    box(0,720,1600,280,line(0,720,0,1000,'#601c96','#1b125a','#090527'))
    for (let i=-17; i<=17; i++) {
      path(`M${872+i*30} 720L${872+i*212} 1000`,null,'#fc3ad3c2',2)
    }
    for (let i=0; i<17; i++) box(0,722+i**2*1.56,1600,1+i*.12,'#5ec0ffd4')
    box(0,717,1600,4,'#ff99ff')
    glow(873,719,957,44,'#ee34efcf')
    for (let i=0; i<35; i++) {
      const x = r(-190,1830)
      path(`M${x} 0L${872+(x-872)*.45} 715`,null,i%4===0?'#5bcaff40':'#c15cfd26',r(1,7))
    }
  })
  picture('beat-hero',() => {
    glow(492,527,475,470,'#ef37ffde')
    for (let i=0; i<100; i++) {
      place(500,525,1,i*tau/100,() => {
        for(let y=280; y<r(332,433); y+=16) box(0,y,12,11,i%3 ? '#4afdf8' : '#ff4aa5')
      })
    }
    place(484,557,1,-.24,() => {
      dot(0,0,307,'#0a082d','#230f50',23)
      dot(0,0,308,'#0a082d','#fff',3)
      c.save()
      c.clip(dot(0,0,291,'#0c1033'))
      for (const angle of [.8,3.94]) {
        place(0,0,1,angle,() => {
          path('M0 0L-190-326H174Z',line(-121,-298,138,-249,'#0f1341','#713ebd','#6085c0','#1b104b'))
        })
      }
      for (let i=148; i<301; i+=3) dot(0,0,i,null, i%6 ? '#03114378' : '#b392fe50',1.5)
      c.restore()
      dot(0,0,285,null,'#24ebff',7)
      dot(0,0,268,null,'#447bff',3)
      dot(0,0,137,line(-15,-136,126,92,'#fc30a0','#ba22fc','#114bcc'),'#f3cdff',4)
      dot(0,0,116,'#230b56','#ee5afe',4)
      path('M5-101 L-70 14 H-9 L-35 100 75-25 H13 L59-101Z',line(0,-101,0,100,'#ebff5e','#19ff9a'),'#50ffa1',5)
      const band = 'M-354 1 V-77 A354 354 0 0 1 354-77 V1'
      path(band,null,'#190a41',82)
      path(band,null,line(-375,0,365,-210,'#e244ff','#6246dd','#19183c','#694cef','#0a093a'),61)
      path(band,null,line(-322,10,379,0,'#ff6eba','#ffdbfc','#54ffff'),8)
      path('M-286-206 A327 327 0 0 1 286-206',null,'#0d0f31',55)
      for (let i=-8; i<=8; i++) place(0,-57,1,i*.112,() => box(-8,-351,18,10,'#634b9a'))
      for (const sign of [-1,1]) {
        place(sign*329,5,1,-sign*.15,() => {
          const pad = (x,y,w,h,rr,fill,edge = '#101031') => {
            const p = new Path2D()
            p.roundRect(x,y,w,h,rr)
            path(p,fill,edge,6)
          }
          pad(-62,-175,124,343,55,line(-72,-110,64,20,'#2c2074','#0b1137','#471379'))
          pad(sign*31-34,-121,68,232,30,line(0,-112,0,81,'#47e3ff','#4430c8','#ef0bdb'),'#231454')
          pad(-sign*48-51,-171,102,332,51,line(-63,-155,39,125,'#414292','#101132','#25205a','#070721'))
          const neon = sign===1?'#2bfbff':'#ff2fde'
          pad(sign*29-25,-99,50,196,25,'#14112d',neon)
          for(let i=0; i<5; i++) box(sign*29-11,-59+i*25,22,12,neon)
        })
      }
    })
    for (let i=0; i<18; i++) sparkle(r(114,910),r(154,890),r(4,23))
  },1000,1000)

  function palm(x,y,s,lean) {
    place(x,y,s,lean,() => {
      path('M-12 0 Q-14-123-4-251 L4-251 Q-3-120 12 0','#1b1837')
      for (const side of [1,-1]) {
        c.save()
        c.scale(side,1)
        for (let i=0; i<6; i++) place(0,-250,1,-1.31+i*.38+r(-.11,.11),() => {
          const length=r(72,119)
          const color = '#17132e'
          path(`M0 0 Q${length*.5} -24 ${length} ${length*.45}`,null,color,3)
          for (let b=1; b<length; b+=3) {
            const t=b/length, h=length*.45*t*t-48*t*(1-t)
            const reach=(.45+Math.sin(t*3))*r(12,18)
            path(`M${b-3} ${h-3}q8 1 ${reach} ${reach+7} Q${b+6} ${h+6} ${b} ${h+2}Z`,color)
            path(`M${b-2} ${h}l${reach} ${-reach*.35} -${reach-4} ${reach*.35+3}Z`,color)
          }
        })
        c.restore()
      }
    })
  }
  picture('hoops',() => {
    box(0,0,1600,1000,line(0,0,0,814,'#242352','#9d416b','#ff7345','#ffb556','#f64e26'))
    for (let i=0; i<165; i++) {
      const x=r(0,1700),y=r(0,445)
      path(`M${x} ${y}l-425 20 59 3 132 -1 -76 8 340 -29Z`,line(0,y,0,y+28,'#cd4f6600','#66214b54','#ff944780'))
    }
    glow(957,524,767,617,'#ff812b')
    glow(957,524,398,377,'#fff182')
    dot(957,524,126,'#fff6bc')
    city(732,244,'#b34452','#ffc399',63)
    city(760,182,'#702342','#ffae58',94)
    glow(957,579,412,294,'#ffab3a90')
    city(775,126,'#2a1939','#cb6548',116)
    for(let x=-390; x<2000; x+=47) {
      path(`M${x} 530l219 245 M${x} 530l-219 245`,null,'#27123094',2)
    }
    box(0,522,1600,9,'#251531')
    for(let x=21; x<1600; x+=295) box(x,497,9,283,'#1d1027')
    for (const [x,y,s] of [[45,749,2.02],[167,777,1.28],[1383,725,.99],[1578,774,1.84]]) palm(x,y,s,r(-.12,.12))
    for (const x of [252,1307]) {
      const y=x<500 ? 345 : 295
      box(x-5,y,10,754-y,'#292039')
      box(x-72,y-34,144,69,'#1a1432')
      for (let i=0; i<5; i++) for(let j=0; j<2; j++) {
        dot(x-51+i*25,y-14+j*26,9,'#fffcd4')
        glow(x-51+i*25,y-14+j*26,31,32,'#ffcc76bf')
      }
      glow(x,y,176,113,'#ffb973b0')
      box(x-187,y,370,2,line(x-188,y,x+183,y,'#ff9e5600','#ffefe6','#ff9e5600'))
    }
    box(0,774,1600,226,line(0,774,0,1000,'#893846','#571e35','#241427'))
    glow(919,802,720,142,'#ff7739bb')
    for(let i=0; i<3000; i++) box(r(0,1600),r(774,1000),r(2,53),r(.3,2),'#ffceab14')
    path('M610 775L212 1000 M990 775L1395 1000 M0 783H1600',null,'#ffc986c2',6)
    ellipse(800,855,367,55,null,'#ffc986c2',6)
    sparks(510,'#ffd675b3',1.81)
  })
  function ball(x,y,d,a) {
    place(x,y,d/240,a,() => {
      c.save()
      const surface=radial(-105,-143,423,'#ffca4e','#ff9423','#f7540a','#ac1d09','#431225')
      c.clip(dot(0,0,240,surface))
      for (let row=-43; row<=43; row++) {
        for(let i=-43;i<=43;i++) {
          const x=(i+(row%2)*.5)*6,y=row*5.4
          dot(x,y+1.1,2.35,'#66101455')
          dot(x,y,2.18,'#ffb56773')
        }
      }
      const seams='M-259 0H256 M-56-245 Q-174-11-58 249 M-241-193 C-163-101-171 115-233 182 M84-244 C-119-100-98-20 87 15 C161 29 184 133 107 231'
      c.translate(1.5,3)
      path(seams,null,'#ffc467',14)
      c.translate(-1.5,-3)
      path(seams,null,'#35111c',14)
      path(seams,null,'#150e1d',8)
      dot(0,0,240,radial(49,72,340,'#31002221','#23062a20','#ff991133','#fff373aa'))
      path('M-203-82Q-158-206-22-222',null,'#ffec8e9e',5)
      c.restore()
      dot(0,0,238,null,line(0,-240,0,240,'#ffe488','#ff9a1f','#872113'),4)
    })
  }
  picture('ball',()=>ball(250,250,248,0),500,500,1)
  picture('hoops-hero',() => {
    glow(482,554,445,424,'#fa4800')
    for (let i=0; i<104; i++) {
      const y=r(10,233),x=r(225,530)
      const col=i%3===0?'#ff4815':'#ffae03'
      path(`M${x} 492 Q${x+130} 256 ${r(582,966)} ${y} Q${x+142} 345 ${x+121} 595Z`,
        line(x,535,x+383,y,'#ffde57',col,'#f83a0700'))
    }
    path('M175 490 Q390 153 964 105 C630 189 804 225 635 279 Q727 276 842 168 Q842 380 536 487Z',
      line(285,553,688,136,'#ff5000','#ffe100','#ff4604','#ff610700'))
    for(let i=0; i<99; i++) {
      place(r(129,875),r(107,816),r(.3,1.55),-.73,() => ellipse(0,0,r(3,38),r(.58,2.9),'#ffdf63db'))
    }
    glow(444,549,366,361,'#fff889')
    ball(437,558,291,-.66)
    path('M53 769 Q97 931 528 674 Q169 950 53 831Z',line(53,790,504,682,'#ff4b0100','#ffb411','#fffad3','#fff17100'))
    path('M362 832 Q725 679 889 364 Q778 714 362 832',line(376,766,855,378,'#ffaf1300','#ffb318','#fff7ac','#ff570000'))
    sparkle(258,329,37)
    sparkle(664,672,19)
  },1000,1000)
  return images
}

const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
try {
  const page = await browser.newPage()
  const outputs = await page.evaluate(paint)
  await Promise.all(Object.entries(outputs).map(([name, data]) =>
    writeFile(new URL(`../client/public/arcade/${name}.webp`, import.meta.url),Buffer.from(data, 'base64'))))
} finally {
  await browser.close()
}
