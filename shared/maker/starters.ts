import { randomSource } from '../flight.ts'
import { CHUNK, colours, newHero, newThing, readCreation, type Creation, type Hero, type Scene, type Style, type Thing } from './doc.ts'

type Look = Creation['look']
type Level = Pick<Creation, 'w' | 'h' | 'map' | 'start' | 'places'>
type Rand = () => number

const look = (style: Style, scene: Scene, ground: string, block: string, more: Partial<Look> = {}): Look => ({ style, scene, ground, block, dark: false, weather: 'none', ...more })
const hero = (art: Hero['art'], values: Partial<Hero> = {}) => newHero({ art, ...values })
const thing = (name: string, art: string, values: Partial<Thing> = {}) => newThing({ name, art, ...values })
const act = (values: Partial<Creation['rules'][number]['then'][number]> & Pick<Creation['rules'][number]['then'][number], 'do'>) => ({ thing: 0, n: 3, text: '', ...values })

// In level sketches, @ is the hero and A, B, C... are the characters in list order.
export function sketch(rows: string[]): Level {
  const w = rows[0].length, places: Level['places'] = []
  let start: Level['start'] = [1, 1]
  const map = rows.map((row, y) => [...row.padEnd(w, '.')].map((c, x) => {
    if (c === '@') start = [x, y]
    else if (c >= 'A' && c <= 'P') places.push([c.charCodeAt(0) - 65, x, y])
    else return c
    return '.'
  }).join('')).join('')
  return { w, h: rows.length, map, start, places }
}
const beside = (...chunks: string[][]) => chunks[0].map((_, y) => chunks.map(chunk => chunk[y].padEnd(CHUNK, '.')).join(''))
const sky = (n: number) => Array<string>(n).fill('.'.repeat(CHUNK))
const shuffled = <T>(list: T[], rand: Rand) => {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]] }
  return copy
}

function maze(w: number, h: number, rand: Rand, loops: number) {
  const grid = Array.from({ length: h }, () => Array<string>(w).fill('#'))
  const stack: [number, number][] = [[1, 1]]
  grid[1][1] = '.'
  while (stack.length) {
    const [x, y] = stack[stack.length - 1]
    const ways = shuffled([[2, 0], [-2, 0], [0, 2], [0, -2]], rand).find(([dx, dy]) => grid[y + dy]?.[x + dx] === '#' && x + dx > 0 && x + dx < w - 1 && y + dy > 0 && y + dy < h - 1)
    if (!ways) { stack.pop(); continue }
    grid[y + ways[1] / 2][x + ways[0] / 2] = grid[y + ways[1]][x + ways[0]] = '.'
    stack.push([x + ways[0], y + ways[1]])
  }
  for (let i = 0; i < loops * 9 && loops > 0; i++) {
    const x = 1 + Math.floor(rand() * (w - 2)), y = 1 + Math.floor(rand() * (h - 2))
    if (grid[y][x] === '#' && ((grid[y][x - 1] === '.' && grid[y][x + 1] === '.' && x > 1 && x < w - 2) || (grid[y - 1]?.[x] === '.' && grid[y + 1]?.[x] === '.' && y > 1 && y < h - 2))) { grid[y][x] = '.'; loops-- }
  }
  return grid
}
function rooms(w: number, h: number, rand: Rand, count: number) {
  const grid = Array.from({ length: h }, () => Array<string>(w).fill('#')), centres: [number, number][] = []
  const dig = (x: number, y: number) => { if (x > 0 && y > 0 && x < w - 1 && y < h - 1) grid[y][x] = '.' }
  for (let i = 0; i < count; i++) {
    const rw = 4 + Math.floor(rand() * 4), rh = 4 + Math.floor(rand() * 3), x = 1 + Math.floor(rand() * (w - rw - 1)), y = 1 + Math.floor(rand() * (h - rh - 1))
    for (let cy = y; cy < y + rh; cy++) for (let cx = x; cx < x + rw; cx++) dig(cx, cy)
    const at: [number, number] = [x + (rw >> 1), y + (rh >> 1)]
    const last = centres.at(-1)
    if (last) {
      for (let cx = Math.min(last[0], at[0]); cx <= Math.max(last[0], at[0]) + 1; cx++) { dig(cx, last[1]); dig(cx, last[1] + 1) }
      for (let cy = Math.min(last[1], at[1]); cy <= Math.max(last[1], at[1]) + 1; cy++) { dig(at[0], cy); dig(at[0] + 1, cy) }
    }
    centres.push(at)
  }
  return { grid, centres }
}
function scatter(grid: string[][], rand: Rand, from: [number, number], wants: [thing: number, count: number, distance: number][]): Level {
  const h = grid.length, w = grid[0].length, places: Level['places'] = []
  const open = shuffled(grid.flatMap((row, y) => row.flatMap((c, x): [number, number][] => c === '.' ? [[x, y]] : [])), rand)
  for (const [kind, count, distance] of wants) for (let i = 0; i < count; i++) {
    const at = open.findIndex(([x, y]) => Math.hypot(x - from[0], y - from[1]) >= distance)
    if (at < 0) break
    const [[x, y]] = open.splice(at, 1)
    places.push([kind, x, y])
  }
  return { w, h, map: grid.map(row => row.join('')).join(''), start: from, places }
}
const farthest = (grid: string[][], [sx, sy]: [number, number]) => grid.flatMap((row, y) => row.flatMap((c, x): [number, number][] => c === '.' ? [[x, y]] : [])).sort((a, b) => Math.hypot(b[0] - sx, b[1] - sy) - Math.hypot(a[0] - sx, a[1] - sy))[0]

function track(w: number, h: number, rand: Rand): Level {
  const turns = Array.from({ length: 5 }, () => [.06 + rand() * .11, rand() * 6.28])
  const at = (a: number): [number, number] => {
    const r = 1 + turns[0][0] * Math.sin(2 * a + turns[0][1]) + turns[1][0] * Math.sin(3 * a + turns[1][1]) + turns[2][0] * .7 * Math.sin(5 * a + turns[2][1])
    return [w / 2 + Math.cos(a) * r * (w * .335), h / 2 + Math.sin(a) * r * (h * .325)]
  }
  const line = Array.from({ length: 260 }, (_, i) => at(i / 260 * Math.PI * 2))
  const grid: string[][] = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => {
    if (!x || !y || x === w - 1 || y === h - 1) return '#'
    const d = Math.min(...line.map(([lx, ly]) => Math.hypot(lx - x - .5, ly - y - .5)))
    return d < 2 ? '-' : d > 3.4 && rand() < .055 ? '*' : '.'
  }))
  const places: Level['places'] = [], cell = (i: number): [number, number] => line[((i % 260) + 260) % 260].map(Math.floor) as [number, number]
  for (let i = 0; i < 8; i++) places.push([0, ...cell(i * 32 + 6)])
  for (const [i, n] of [[1, 252], [2, 256], [3, 248]]) places.push([i, ...cell(n)])
  for (let i = 0; i < 18; i++) places.push([4, ...cell(20 + i * 13)])
  for (const n of [70, 150, 215]) { const [x, y] = cell(n); grid[y][x] = 'o' }
  const start = cell(0)
  return { w, h, map: grid.map(row => row.join('')).join(''), start, places: places.filter(([, x, y], i) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && !places.slice(0, i).some(p => p[1] === x && p[2] === y)) }
}

const jumpy: Record<string, string[]> = {
  start: [...sky(6), '............', '.......AAA..', '............', '......===...', '.@.*......*.', '############', '############'],
  gap: [...sky(6), '............', '...AA.......', '............', '..----......', '...........B', '###....#####', '###....#####'],
  crates: [...sky(6), '............', '............', '.....A......', '.....b......', '.*...b..^^..', '############', '############'],
  steps: [...sky(4), '........AA..', '............', '.........E..', '.......===..', '............', '...===......', '............', '##........##', '##........##'],
  lava: [...sky(6), '....A..A....', '............', '............', '............', '............', '##~~~D~~~~##', '##~~~~~~~~##'],
  spring: [...sky(2), '......AAA...', '............', '.....=====..', '............', '............', '............', '............', '............', '..o.....B...', '############', '############'],
  climb: [...sky(3), '........F...', '............', '.....h===...', '.....h......', '.....h......', '..AA.h......', '.....h......', '.....h..B...', '############', '############'],
  bridge: [...sky(6), '............', '..A.A.A.A...', '............', '............', '..........*.', '#iiiiiiii###', '############'],
  end: [...sky(6), '............', '............', '............', '............', '...*...C..*.', '############', '############'],
}
const street: string[][] = [
  [...sky(8), '..@.........', '############', '############'],
  [...sky(4), '............', '....AAAA....', '............', '...------...', '.......^^...', '############', '############'],
  [...sky(6), '.....AA.....', '............', '............', '#####...####', '#####...####'],
  [...sky(5), '......A.....', '............', '............', '...B.....B..', '############', '############'],
  [...sky(5), '........A...', '............', '.......===..', '....======..', '############', '############'],
  [...sky(4), '............', '.....AA.....', '............', '...-----....', '............', '##.......###', '##.......###'],
  [...sky(4), '......A.....', '............', '......C.....', '............', '............', '############', '############'],
  [...sky(5), '.....AAA....', '............', '............', '.....^^^....', '############', '############'],
]
const temple: string[][] = [
  [...sky(8), '..@.........', '############', '############'],
  [...sky(5), '............', '...AAAAAA...', '............', '............', '############', '############'],
  [...sky(5), '.....AAA....', '............', '............', '......B.....', '############', '############'],
  [...sky(4), '.....GG.....', '...------...', '............', '..AAAA......', '........C...', '############', '############'],
  [...sky(5), '.....D......', '............', '............', '...A.A.A.A..', '############', '############'],
  [...sky(5), '....AAAA....', '............', '............', '............', '####....####', '####....####'],
  [...sky(5), '......E.....', '............', '............', '..B......B..', '############', '############'],
  [...sky(3), '.......AAA..', '............', '......====..', '..AA........', '..===.......', '.........B..', '############', '############'],
  [...sky(5), '......F.....', '............', '............', '..AAA...AAA.', '############', '############'],
  [...sky(5), '...A....A...', '............', '............', '...B....C...', '############', '############'],
]
const greens: string[][] = [
  [
        '######################', '#.........#..........#', '#.@.......#....B.....#', '#.........#..........#', '#......B..#....###...#', '######....#....#-#...#', '#----#.........#-#.A.#',
        '#----#....C....#-#...#', '#----#.........###...#', '#..............B.....#', '#....................#', '######################',
  ],
  [
        '################', '#..............#', '#.A......B.....#', '#..............#', '#######....#####', '#.....#....#---#', '#..B..#.C..#---#', '#..........#---#', '#.....#....#####', '#######........#', '#..........B...#', '#.....i........#', '#.@...i........#', '#..............#', '################',
  ],
  [
    '####################', '#..................#', '#.@....#....#....A.#', '#......#.B..#......#', '#......#....#......#', '#..B...#....#...B..#', '#......#....#......#', '#...........#......#', '#......#...........#', '#......#..C.#......#', '####################',
  ],
  [
    '##############', '#............#', '#.A........B.#', '#............#', '######..######', '~~~~~#..#~~~~~', '~~~~~#..#~~~~~', '~~~~~#..#~~~~~', '######..######', '#............#', '#..B..C......#', '#............#', '#......@.....#', '##############',
  ],
  [
    '################', '#..............#', '#.@..B.........#', '#..............#', '###########....#', '#..............#', '#..B....C......#', '#..............#', '#....###########', '#..............#', '#.......---..A.#', '#.......---....#', '################',
  ],
]
const pillar = (from: number, to: number, at = 6) => Array.from({ length: 14 }, (_, y) => y === 13 ? '#'.repeat(12) : [...'............'].map((c, x) => (x === at || x === at + 1) && (y < from || y > to) ? '=' : x === at + 3 && y === (from + to) >> 1 ? 'A' : c).join(''))
const tunnel = (floor: string, roof: string, middle: Record<number, string> = {}) => Array.from({ length: 10 }, (_, y) => y === 0 || y === 9 ? '############' : y === 1 ? roof : y === 8 ? floor : middle[y] ?? '............')

export interface Starter {
  id: string
  name: string
  pitch: string
  type: string
  make: (seed: number) => Creation
}
type Draft = Partial<Creation> & Pick<Creation, 'title' | 'about' | 'control' | 'look' | 'hero'>
const build = (draft: Draft, level: Level): Creation => readCreation({
  v: 1, view: 'flat', side: false, music: 'happy', goal: { win: 'endless', n: 0, time: 0 }, loop: 0, things: [], waves: [], rules: [], pixels: [], combo: false, more: [], ...draft, ...level,
})

export const starters: Starter[] = [
  {
    id: 'jump', name: 'Jump & run', type: 'Platformer', pitch: 'Run, jump and stomp your way to the flag.',
    make: seed => build({
      title: 'Forest Dash', about: 'Reach the flag. Stomp the hedgehogs.', control: 'run', music: 'happy', look: look('toy', 'meadow', '#5cc154', '#d98a4e', { weather: 'leaves' }), hero: hero('fox', { jumps: 2 }),
      goal: { win: 'reach', n: 0, time: 0 },
      things: [thing('Coin', 'coin', { size: .8 }), thing('Hedgehog', 'hedgehog', { move: 'patrol', speed: 3, touch: 'hurt', hp: 1, stomp: true, points: 50 }), thing('Flag', 'redflag', { size: 1.7, touch: 'win', points: 100 }),
        thing('Raft', 'wood', { size: 1.4, move: 'patrol', speed: 3, touch: 'carry', float: true }), thing('Bee', 'bee', { move: 'hover', speed: 5, touch: 'hurt', hp: 1, stomp: true, points: 80, float: true }), thing('Heart', 'heart', { touch: 'heal', size: .9 })],
    }, sketch(beside(jumpy.start, ...shuffled([jumpy.gap, jumpy.crates, jumpy.steps, jumpy.lava, jumpy.spring, jumpy.climb, jumpy.bridge], randomSource(seed)), jumpy.end))),
  },
  {
    id: 'skate', name: 'Skate run', type: 'Endless runner', pitch: 'A never-ending street that mixes itself up every lap.',
    make: () => build({
      title: 'Midnight Skate', about: 'Tap to jump, tap again to double jump. Boost smashes cones.', control: 'dash', loop: 2, music: 'funky', look: look('neon', 'city', '#4a5bff', '#ff4fd8'),
      hero: hero('p0', { speed: 6, jump: 4, gravity: 6, jumps: 2, power: 'dash', rate: 3, size: 1.25 }),
      things: [thing('Disc', 'music', { size: .8, points: 10 }), thing('Cone', 'cone', { size: .9, touch: 'hurt', hp: 1, points: 25 }), thing('Drone', 'ufo', { move: 'hover', speed: 5, touch: 'hurt', hp: 1, points: 40, float: true })],
      pixels: [skaterPixels],
    }, sketch(beside(...street))),
  },
  {
    id: 'space', name: 'Space blaster', type: 'Shooter', pitch: 'Hold the line against marching invaders.',
    make: seed => {
      const rand = randomSource(seed), rows = Array.from({ length: 17 }, (_, y) => y === 15 ? '......@......' : y > 0 && y < 6 ? `..${Array.from({ length: 9 }, (_, x) => (x + y) % 2 === 0 ? '.' : y === 1 ? 'B' : 'A').join('')}..` : '.............')
      if (rand() < .5) rows.splice(1, 5, '...B.B.B.B...', '..A.A.A.A.A..', '...A.A.A.A...', '..A.A.A.A.A..', '...A.A.A.A...')
      return build({
        title: 'Orbit Guard', about: 'Drag to fly. Your blaster fires by itself.', control: 'slide', music: 'retro', look: look('neon', 'space', '#1c2466', '#36e4ff', { weather: 'stars' }),
        hero: hero('rocket', { size: 1.2, speed: 7, power: 'shoot', shot: 'bolt', rate: 4, auto: true }), goal: { win: 'defeat', n: 0, time: 0 },
        things: [thing('Invader', 'invader', { move: 'march', speed: 3, touch: 'hurt', hp: 1, shoots: 2, points: 20 }), thing('Captain', 'octopus', { move: 'march', speed: 3, touch: 'hurt', hp: 3, shoots: 3, points: 60 }),
          thing('Saucer', 'ufo', { move: 'right', speed: 6, touch: 'none', hp: 2, points: 150, size: 1.3 }), thing('Shield', 'shield', { move: 'fall', speed: 3, touch: 'shield', size: .9 })],
        waves: [{ thing: 3, from: 'top', every: 14, after: 9, ramp: false }],
      }, sketch(rows))
    },
  },
  {
    id: 'doom', name: '3D shooter', type: 'First person', pitch: 'See through your hero’s eyes and clear every room.',
    make: seed => {
      const rand = randomSource(seed), { grid, centres } = rooms(26, 22, rand, 7), level = scatter(grid, rand, centres[0], [[0, 10, 6], [1, 5, 8], [2, 1, 12], [3, 3, 4], [4, 6, 5]])
      return build({
        title: 'Crypt Breakout', about: 'Clear the crypt, then find the portal.', control: 'walk', view: 'eyes', music: 'spooky', look: look('toy', 'spooky', '#5d4a86', '#7a3f5e', { dark: true }),
        hero: hero('ninja', { speed: 4, lives: 5, power: 'shoot', shot: 'fire', rate: 5 }), goal: { win: 'defeat', n: 0, time: 0 },
        things: [thing('Zombie', 'zombie', { move: 'chase', speed: 2, touch: 'hurt', hp: 2, points: 50, size: 1.2 }), thing('Pumpkin', 'pumpkin', { move: 'wander', speed: 3, touch: 'hurt', hp: 1, shoots: 2, points: 80, size: 1.1 }),
          thing('Portal', 'portal', { touch: 'win', size: 1.5, points: 200 }), thing('Heart', 'heart', { touch: 'heal', size: .7 }), thing('Skull coin', 'coin', { size: .6, points: 25 })],
      }, level)
    },
  },
  {
    id: 'hopper', name: 'Road hopper', type: 'Dodge', pitch: 'Hop across traffic and rivers, one square at a time.',
    make: seed => {
      const rand = randomSource(seed), lanes: string[] = []
      const line = (fill: string, every: number, group: string) => { const shift = Math.floor(rand() * every); return Array.from({ length: 13 }, (_, x) => { const at = (x + shift) % every; return at < group.length && x + group.length <= 13 + at ? group[at] : fill }).join('') }
      const grass = () => Array.from({ length: 13 }, (_, x) => x > 2 && x < 10 ? rand() < .1 ? 'G' : '.' : rand() < .32 ? '*' : '.').join('')
      const paths: [number, number][] = []
      lanes.push('*..*..F..*..*')
      for (const part of shuffled(['road', 'river', 'road', 'road', 'river'], rand)) {
        for (let i = 0; i < (part === 'road' ? 3 : 2); i++) {
          if (part === 'river') lanes.push(line('~', i ? 6 : 5, i ? 'EEE' : 'DDD'))
          else { lanes.push(line('-', 5 + i, 'ABC'[(i + lanes.length) % 3])); paths.push([lanes.length - 1, 0]) }
        }
        lanes.push(grass())
      }
      lanes.push('*.....@.....*', '**.*.....*.**')
      const level = sketch(lanes), cells = [...level.map]
      for (const [y] of paths) for (let x = 0; x < 13; x++) if (cells[y * 13 + x] === '.') cells[y * 13 + x] = '-'
      for (let i = 0; i < cells.length; i++) if (level.places.some(([k, x, y]) => (k === 3 || k === 4) && y * 13 + x === i)) cells[i] = '~'
      return build({
        title: 'Cluck Crossing', about: 'Swipe or use the arrow keys to hop. Ride the logs.', control: 'step', view: '3d', music: 'funky', look: look('toy', 'meadow', '#86d15f', '#8d6b4f'), hero: hero('chicken', { speed: 6 }),
        goal: { win: 'reach', n: 0, time: 0 },
        things: [thing('Car', 'car', { move: 'left', speed: 4, touch: 'hurt', size: 1.15 }), thing('Truck', 'truck', { move: 'right', speed: 2, touch: 'hurt', size: 1.3 }), thing('Taxi', 'taxi', { move: 'left', speed: 6, touch: 'hurt', size: 1.15 }),
          thing('Log', 'wood', { move: 'right', speed: 2, touch: 'carry' }), thing('Raft', 'wood', { move: 'left', speed: 3, touch: 'carry' }), thing('House', 'house', { touch: 'win', size: 1.6, points: 200 }), thing('Coin', 'coin', { size: .7, points: 20 })],
      }, { ...level, map: cells.join('') })
    },
  },
  {
    id: 'kart', name: 'Kart race', type: 'Racing', pitch: 'A brand new race track every time, with rivals to beat.',
    make: seed => build({
      title: 'Dune Derby', about: 'Three laps. Stay on the road and hit the boost pads.', control: 'drive', view: '3d', music: 'hype', look: look('toy', 'desert', '#e8b96a', '#b5673c'), hero: hero('cool', { speed: 6, jump: 6, gravity: 4, lives: 5 }),
      goal: { win: 'laps', n: 3, time: 0 },
      things: [thing('Gate', 'redflag', { touch: 'gate', size: 1.2 }), thing('Rival', 'cowboy', { move: 'race', speed: 5, touch: 'solid', size: .9 }), thing('Clown', 'clown', { move: 'race', speed: 4, touch: 'solid', size: .9 }),
        thing('Robot', 'robot', { move: 'race', speed: 3, touch: 'solid', size: .9 }), thing('Coin', 'coin', { size: .8, points: 25 })],
    }, track(60, 44, randomSource(seed))),
  },
  {
    id: 'maze', name: 'Dungeon maze', type: 'Adventure', pitch: 'Find the key and the treasure while ghosts hunt you.',
    make: seed => {
      const rand = randomSource(seed), grid = maze(23, 17, rand, 9), [ex, ey] = farthest(grid, [1, 1])
      const level = scatter(grid, rand, [1, 1], [[0, 9, 3], [1, 2, 10], [3, 1, 9], [4, 1, 5]])
      return build({
        title: 'Ghost Vault', about: 'Grab every gem, then escape through the door.', control: 'walk', music: 'spooky', look: look('pixel', 'cave', '#4b5573', '#7a5a45', { dark: true }), hero: hero('mage', { speed: 5, size: .8 }),
        goal: { win: 'collect', n: 0, time: 0 },
        things: [thing('Gem', 'gem', { size: .7, points: 50 }), thing('Ghost', 'ghost', { move: 'chase', speed: 2, touch: 'hurt', size: .9 }), thing('Exit', 'door', { touch: 'win', size: 1, points: 100 }), thing('Shield', 'shield', { touch: 'shield', size: .8 }), thing('Boots', 'bolt', { touch: 'fast', size: .8 })],
      }, { ...level, places: [...level.places.filter(([, x, y]) => x !== ex || y !== ey), [2, ex, ey]] })
    },
  },
  {
    id: 'survivor', name: 'Swarm survivor', type: 'Action', pitch: 'You move, your hero shoots. Outlast the swarm.',
    make: seed => {
      const rand = randomSource(seed), grid = Array.from({ length: 26 }, (_, y) => Array.from({ length: 30 }, (_, x) => !x || !y || x === 29 || y === 25 ? '#' : rand() < .035 && Math.hypot(x - 15, y - 13) > 4 ? '#' : rand() < .05 ? '*' : '.'))
      return build({
        title: 'Frostbite Swarm', about: 'Survive 60 seconds. Keep moving!', control: 'walk', music: 'epic', look: look('ink', 'snow', '#cfe3f2', '#53627c', { weather: 'snow' }), hero: hero('superhero', { speed: 5, lives: 4, power: 'spread', shot: 'snowflake', rate: 3, auto: true }),
        goal: { win: 'survive', n: 60, time: 0 },
        things: [thing('Bat', 'bat', { move: 'chase', speed: 4, touch: 'hurt', hp: 1, points: 10, size: .9 }), thing('Zombie', 'zombie', { move: 'chase', speed: 2, touch: 'hurt', hp: 3, points: 30, size: 1.2 }),
          thing('Ogre', 'ogre', { move: 'chase', speed: 2, touch: 'hurt', hp: 14, points: 200, size: 2.2 }), thing('Heart', 'heart', { touch: 'heal', size: .8 })],
        waves: [{ thing: 0, from: 'edges', every: 1.1, after: 1, ramp: true }, { thing: 1, from: 'edges', every: 1.8, after: 9, ramp: true }, { thing: 2, from: 'edges', every: 14, after: 24, ramp: false }, { thing: 3, from: 'anywhere', every: 18, after: 14, ramp: false }],
      }, { w: 30, h: 26, map: grid.map(row => row.join('')).join(''), start: [15, 13], places: [] })
    },
  },
  {
    id: 'flap', name: 'Flappy flight', type: 'One tap', pitch: 'One button. Impossible to put down.',
    make: () => build({
      title: 'Chick Flick', about: 'Tap to flap through the gaps.', control: 'fly', loop: 2, music: 'happy', look: look('paper', 'sky', '#7cc46a', '#f08a5d'), hero: hero('chick', { speed: 3, jump: 3, gravity: 3, lives: 1 }),
      things: [thing('Star', 'star', { size: .9, points: 10 }), thing('Eagle', 'eagle', { move: 'left', speed: 2, touch: 'hurt', size: 1.1 })],
      waves: [{ thing: 1, from: 'right', every: 7, after: 14, ramp: true }],
    }, sketch(beside([...sky(6), '..@.........', ...sky(6), '############'], pillar(3, 7), pillar(6, 10), pillar(5, 9, 5), pillar(2, 6, 7), pillar(7, 11), pillar(4, 8, 4)))),
  },
  {
    id: 'brick', name: 'Brick breaker', type: 'Arcade', pitch: 'Bounce the ball and smash the wall.',
    make: seed => {
      const rand = randomSource(seed), shapes = ['#...#', '.###.', '#.#.#', '##.##', '.#.#.', '#####'], picks = shuffled(shapes, rand)
      const rows = Array.from({ length: 17 }, (_, y) => y >= 2 && y <= 7 ? (() => { const half = picks[y - 2].replaceAll('#', 'b'); return `.${half}${y % 2 ? 'b' : '.'}${[...half].reverse().join('')}.` })() : y === 14 ? '......@......' : y === 13 ? '......A......' : '.............')
      return build({
        title: 'Pocket Bricks', about: 'Slide the bat. Break every brick.', control: 'slide', music: 'retro', look: look('lcd', 'sky', '#8bac0f', '#306230'), hero: hero('dice', { size: 2.6, speed: 7, lives: 3 }), goal: { win: 'defeat', n: 0, time: 0 },
        things: [thing('Ball', 'soccer', { move: 'ball', speed: 5, touch: 'none', size: .6 })],
      }, sketch(rows))
    },
  },
  {
    id: 'golf', name: 'Mini golf', type: 'Sports', pitch: 'Pull back, let go, sink the ball.',
    make: seed => {
      const green = greens[Math.floor(randomSource(seed)() * greens.length)]
      return build({
        title: 'Putt Paradise', about: 'Drag back from the ball and release. Eight shots a hole.', control: 'aim', view: '3d', music: 'chill', look: look('toy', 'court', '#5fbf6a', '#c98a5a'), hero: hero('baseball', { size: .7, jump: 6, gravity: 4, lives: 8 }),
        goal: { win: 'reach', n: 0, time: 0 },
        things: [thing('Hole', 'hole', { touch: 'win', size: 1.1, points: 100 }), thing('Star', 'star', { size: .8, points: 50 }), thing('Bumper', 'eightball', { touch: 'solid', move: 'circle', speed: 4, size: 1 })],
      }, sketch(green))
    },
  },
  {
    id: 'sling', name: 'Slingshot', type: 'Physics', pitch: 'Launch yourself at wobbly forts.',
    make: seed => {
      const rand = randomSource(seed), rows = Array.from({ length: 15 }, (_, y) => Array<string>(34).fill(y > 12 ? '#' : '.'))
      for (const x of [15, 21, 27]) {
        const tall = 2 + Math.floor(rand() * 3)
        for (let i = 0; i < tall; i++) { rows[12 - i][x] = 'b'; rows[12 - i][x + 3] = 'b' }
        for (let i = 0; i < 4; i++) rows[12 - tall][x + i] = 'b'
        rows[12][x + 1] = 'A'
        rows[11 - tall][x + 1 + Math.floor(rand() * 2)] = rand() < .5 ? 'B' : 'A'
      }
      rows[12][3] = '@'
      return build({
        title: 'Goblin Toss', about: 'Pull back and release to launch. Eight shots.', control: 'aim', side: true, music: 'epic', look: look('paper', 'desert', '#d99b52', '#a86b3c'), hero: hero('bowling', { size: .9, jump: 9, gravity: 3, lives: 8 }),
        goal: { win: 'defeat', n: 0, time: 0 }, things: [thing('Goblin', 'goblin', { touch: 'hurt', hp: 1, points: 100 }), thing('Ogre', 'ogre', { touch: 'hurt', hp: 2, points: 200, size: 1.2 })],
      }, sketch(rows.map(row => row.join(''))))
    },
  },
  {
    id: 'whack', name: 'Tap frenzy', type: 'Reflex', pitch: 'Pop-up critters. Fast fingers. No mercy.',
    make: () => build({
      title: 'Whack Attack', about: '30 seconds. Tap the critters, never the bombs.', control: 'tap', music: 'hype', look: look('ink', 'candy', '#ffd3e2', '#ff7aa8'), hero: hero('hammer'), goal: { win: 'endless', n: 0, time: 30 },
      things: [thing('Mouse', 'mouse', { move: 'pop', speed: 5, touch: 'collect', hp: 1, points: 10, size: 1.3 }), thing('Panda', 'panda', { move: 'pop', speed: 8, touch: 'collect', hp: 1, points: 30, size: 1.3 }), thing('Bomb', 'bomb', { move: 'pop', speed: 4, touch: 'hurt', size: 1.3 })],
    }, sketch(['.........', '.........', '.A..B..A.', '.........', '.C..A..A.', '.........', '.A..C..A.', '.........', '.A..A..B.', '.........', '.........'])),
  },
  {
    id: 'catch', name: 'Catch & dodge', type: 'Arcade', pitch: 'It is raining snacks. Mostly.',
    make: () => build({
      title: 'Snack Attack', about: 'Catch the snacks, dodge the bombs. 45 seconds.', control: 'slide', side: true, music: 'funky', look: look('toy', 'candy', '#ff9ccb', '#b46bff'), hero: hero('monkey', { size: 1.5, speed: 8, lives: 3 }), goal: { win: 'endless', n: 0, time: 45 },
      things: [thing('Donut', 'donut', { move: 'fall', speed: 6, points: 10 }), thing('Pizza', 'pizza', { move: 'fall', speed: 8, points: 25 }), thing('Bomb', 'bomb', { move: 'fall', speed: 6, touch: 'hurt', size: 1.1 }), thing('Heart', 'heart', { move: 'fall', speed: 6, touch: 'heal' })],
      waves: [{ thing: 0, from: 'top', every: .8, after: .5, ramp: true }, { thing: 1, from: 'top', every: 2.2, after: 5, ramp: true }, { thing: 2, from: 'top', every: 1.7, after: 4, ramp: true }, { thing: 3, from: 'top', every: 16, after: 12, ramp: false }],
    }, sketch([...Array<string>(14).fill('...........'), '.....@.....', '###########'])),
  },
  {
    id: 'bomber', name: 'Bomb maze', type: 'Strategy', pitch: 'Blast crates, trap baddies, mind the timer.',
    make: seed => {
      const rand = randomSource(seed), grid = Array.from({ length: 13 }, (_, y) => Array.from({ length: 15 }, (_, x) => !x || !y || x === 14 || y === 12 || (x % 2 === 0 && y % 2 === 0) ? '#' : x + y > 4 && rand() < .5 ? 'b' : '.'))
      return build({
        title: 'Blast Bakery', about: 'Drop bombs with the action button. Clear every baddie.', control: 'walk', music: 'retro', look: look('pixel', 'candy', '#f2a7c3', '#c86b4a'), hero: hero('cat', { speed: 4, size: .8, lives: 3, power: 'bomb', shot: 'bomb', rate: 6 }), goal: { win: 'defeat', n: 0, time: 150 },
        things: [thing('Devil', 'devil', { move: 'wander', speed: 3, touch: 'hurt', hp: 1, points: 100, size: .85 }), thing('Cake', 'cake', { size: .8, points: 30 })],
      }, scatter(grid, rand, [1, 1], [[0, 5, 5], [1, 5, 3]]))
    },
  },
  {
    id: 'flip', name: 'Gravity flip', type: 'One tap', pitch: 'Tap to swap the floor and the ceiling.',
    make: () => build({
      title: 'Upside Clown', about: 'Tap to flip gravity. Avoid the spikes.', control: 'dash', loop: 2, music: 'hype', look: look('ink', 'lava', '#3a2238', '#ff6b3d', { weather: 'embers' }), hero: hero('clown', { speed: 5, gravity: 9, jumps: 0, lives: 3 }),
      things: [thing('Ticket', 'star', { size: .8, points: 15 }), thing('Fireball', 'fire', { move: 'hover', speed: 6, touch: 'hurt', float: true, size: .9 })],
      rules: [{ when: 'press', thing: 0, n: 0, then: [act({ do: 'flip' })] }],
    }, sketch(beside(
      tunnel('.@..........', '............'), tunnel('.....^^.....', '............', { 2: '.....AA.....' }), tunnel('............', '.....^^^....', { 7: '.....AAA....' }), tunnel('..^^......^^', '.....^^.....', { 5: '....A..A....' }),
      tunnel('............', '............', { 5: '......B.....' }), tunnel('.....=......', '.....=......', { 6: '.......A....' }), tunnel('....==......', '..........^.', { 7: '....==..A...' }), tunnel('^^......^^..', '....^^......', { 3: '......A.....' }),
    ))),
  },
  {
    id: 'boss', name: 'Boss battle', type: 'Boss fight', pitch: 'One arena, one huge enemy, and a boomerang.',
    make: seed => {
      const rand = randomSource(seed), high = 6 + Math.floor(rand() * 2), wide = 4 + Math.floor(rand() * 2), rows = Array.from({ length: 14 }, (_, y) => [...(y > 11 ? '#'.repeat(26) : '.'.repeat(26))])
      for (const [from, y, n] of [[2, high + 2, wide], [24 - wide, high + 2, wide], [11, high - 1, 4]]) for (let i = 0; i < n; i++) rows[y][from + i] = '-'
      rows[11][3] = '@'; rows[8][20] = 'A'; rows[high + 1][3] = 'C'; rows[high + 1][22] = 'C'; rows[high - 2][12] = 'D'
      return build({
        title: 'Dragon Drop', about: 'Throw your boomerang. Watch for the second half.', control: 'run', music: 'epic', look: look('toy', 'lava', '#5b3346', '#ff8a4c', { weather: 'embers' }), hero: hero('ninja', { jumps: 2, speed: 6, lives: 5, power: 'boomerang', shot: 'boomerang', rate: 7 }), goal: { win: 'defeat', n: 0, time: 0 }, combo: true,
        things: [thing('Dragon', 'dragon', { move: 'bounce', speed: 3, touch: 'hurt', hp: 24, shoots: 3, size: 2.8, points: 1000, float: true }), thing('Bat', 'bat', { move: 'chase', speed: 3, touch: 'hurt', hp: 1, stomp: true, points: 40, float: true, size: .9 }),
          thing('Heart', 'heart', { touch: 'heal', size: .8, float: true }), thing('Mushroom', 'mushroom', { touch: 'big', size: .9 })],
        rules: [{ when: 'start', thing: 0, n: 0, then: [act({ do: 'say', text: 'It is awake!' }), act({ do: 'shake' })] }, { when: 'every', thing: 0, n: 7, then: [act({ do: 'spawn', thing: 1, n: 1 })] }, { when: 'half', thing: 0, n: 0, then: [act({ do: 'say', text: 'Now it is angry' }), act({ do: 'spawn', thing: 1, n: 3 }), act({ do: 'spawn', thing: 2, n: 1 })] }],
      }, sketch(rows.map(row => row.join(''))))
    },
  },
  {
    id: 'rush', name: 'Treasure run', type: 'Endless runner', pitch: 'A 3D dash with magnets, giants and golden streaks.',
    make: () => build({
      title: 'Temple Dash', about: 'Tap to jump. Chain the coins to multiply your score.', control: 'dash', view: '3d', loop: 2, music: 'epic', look: look('toy', 'desert', '#e2b063', '#c2703f'), hero: hero('cowboy', { speed: 6, jump: 5, gravity: 6, jumps: 2, lives: 3 }), combo: true,
      things: [thing('Coin', 'coin', { size: .8, points: 10 }), thing('Cactus', 'cactus', { size: 1.1, touch: 'hurt', points: 20 }), thing('Scorpion', 'scorpion', { move: 'left', speed: 2, touch: 'hurt', hp: 1, points: 40, size: .9, stomp: true }), thing('Magnet', 'magnet', { touch: 'magnet', size: .9, points: 20 }),
        thing('Double', 'bolt', { touch: 'double', size: .9, points: 20 }), thing('Mushroom', 'mushroom', { touch: 'big', size: .9, points: 20 }), thing('Ruby', 'gem', { size: .9, points: 50 })],
    }, sketch(beside(...temple))),
  },
  {
    id: 'blank-side', name: 'Blank side view', type: 'Empty', pitch: 'A flat floor and your imagination.',
    make: () => build({ title: 'My game', about: '', control: 'run', look: look('toy', 'sky', '#67c26a', '#c98a5a'), hero: hero('robot'), things: [thing('Coin', 'coin', { size: .8 }), thing('Flag', 'redflag', { touch: 'win', size: 1.6, points: 100 })], goal: { win: 'reach', n: 0, time: 0 } },
      sketch([...Array<string>(11).fill('.'.repeat(36)), `..@${'.'.repeat(29)}B...`, '#'.repeat(36), '#'.repeat(36)])),
  },
  {
    id: 'blank-top', name: 'Blank top view', type: 'Empty', pitch: 'An open field seen from above.',
    make: () => build({ title: 'My game', about: '', control: 'walk', look: look('toy', 'meadow', '#7ccf6a', '#8b6a55'), hero: hero('robot'), things: [thing('Coin', 'coin', { size: .8 }), thing('Flag', 'redflag', { touch: 'win', size: 1.4, points: 100 })], goal: { win: 'reach', n: 0, time: 0 } },
      sketch(['#'.repeat(20), ...Array.from({ length: 12 }, (_, y) => `#${y === 5 ? '.@' : '..'}${'.'.repeat(14)}${y === 5 ? 'B' : '.'}.#`), '#'.repeat(20)])),
  },
]
export const starterOf = (id: string) => starters.find(s => s.id === id)

export const skaterPixels = [
  '................', '......nnnnn.....', '.....nnnnnnnn...', '.....iiiiaai....', '....iiiiiiii....', '.....iiiimm.....', '....vvvvvv......', '...ivvvvvvvi....',
  '..ii.vvvvv.ii...', '.....vvvvv......', '.....ttttt......', '....ttt.ttt.....', '....tt...tt.....', '...ee.....ee....', '.oooooooooooooo.', '...cc......cc...',
].join('')

const heroes = ['fox', 'cat', 'dog', 'panda', 'frog', 'bear', 'rabbit', 'monkey', 'lion', 'unicorn', 'penguin', 'chick', 'owl', 'robot', 'alien', 'ninja', 'astronaut', 'superhero', 'mage', 'cowboy', 'cool', 'ghost', 'trex', 'turtle', 'snail', 'burger', 'pumpkin']
export { colours }

export function remix(base: Creation, seed: number): Creation {
  const rand = randomSource(seed), pick = <T>(list: readonly T[]) => list[Math.floor(rand() * list.length)]
  const scene = pick(Object.keys(colours) as Scene[]), [ground, block] = colours[scene], style = pick(['toy', 'pixel', 'neon', 'paper', 'ink', 'lcd'] as const)
  const music = pick(['happy', 'hype', 'chill', 'spooky', 'retro', 'epic', 'funky'] as const)
  return { ...base, music, hero: { ...base.hero, art: base.control === 'slide' && base.things.some(t => t.move === 'ball') ? base.hero.art : pick(heroes) }, look: { ...base.look, scene, ground, block, style, dark: rand() < .12 && !base.side, weather: pick(['none', 'none', 'rain', 'snow', 'leaves', 'stars', 'petals'] as const) } }
}
