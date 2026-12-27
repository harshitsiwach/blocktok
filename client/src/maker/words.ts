import type { Act, Control, Creation, Mood, Move, Origin, Power, Scene, Style, Tile, Touch, View, Weather, When, Win } from '../../../shared/maker/doc.ts'

type Words<K extends string> = Record<K, string>
type Notes<K extends string> = Record<K, [name: string, note: string]>

export const controlWords: Notes<Control> = {
  run: ['Run & jump', 'Side view'], dash: ['Auto-run', 'Tap to jump'], fly: ['Fly', 'Tap or hold to rise'], walk: ['Walk around', 'Any direction'], step: ['Hop', 'One square at a time'],
  drive: ['Drive', 'Steer and drift'], slide: ['Slide', 'Left and right'], aim: ['Pull & launch', 'Golf or slingshot'], tap: ['Tap targets', 'No hero, just taps'],
}
export const viewWords: Notes<View> = { flat: ['2D', 'Classic'], '3d': ['3D', 'Blocks and depth'], eyes: ['First person', 'Through their eyes'] }
export const styleWords: Notes<Style> = {
  toy: ['Toy box', 'Soft and glossy'], pixel: ['Pixel', '16-bit chunky'], neon: ['Neon', 'Glowing outlines'], paper: ['Paper', 'Cut-out stickers'], ink: ['Comic', 'Inked and bold'], lcd: ['Pocket', 'Four-tone handheld'],
}
export const sceneWords: Words<Scene> = { meadow: 'Meadow', desert: 'Desert', snow: 'Snow', city: 'City', space: 'Space', sea: 'Ocean', candy: 'Candy', cave: 'Cave', lava: 'Volcano', spooky: 'Haunted', sky: 'Sky', court: 'Stadium' }
export const weatherWords: Words<Weather> = { none: 'Clear', rain: 'Rain', snow: 'Snow', leaves: 'Leaves', embers: 'Embers', stars: 'Twinkle', bubbles: 'Bubbles', petals: 'Petals' }
export const moodWords: Words<Mood> = { none: 'No music', happy: 'Happy', hype: 'Hype', chill: 'Chill', spooky: 'Spooky', retro: 'Retro', epic: 'Epic', funky: 'Funky' }
export const moveWords: Words<Move> = {
  still: 'Stays put', patrol: 'Back and forth', lift: 'Up and down', chase: 'Chases you', flee: 'Runs away', wander: 'Wanders', hover: 'Hovers', hop: 'Hops', bounce: 'Bounces around', circle: 'Circles', fall: 'Falls',
  left: 'Moves left', right: 'Moves right', up: 'Moves up', down: 'Moves down', march: 'Marches in rows', pop: 'Pops in and out', ball: 'Bouncing ball', race: 'Races you',
}
export const touchWords: Words<Touch> = {
  none: 'Nothing', collect: 'Collected', hurt: 'Hurts you', win: 'You win', bounce: 'Bounces you', key: 'Key for locks', heal: 'Extra life', shield: 'Shield', fast: 'Speed boost', gate: 'Checkpoint', talk: 'Talks', portal: 'Teleports', push: 'Push it', solid: 'Blocks you', carry: 'Ride on it', magnet: 'Coin magnet', double: 'Double points', big: 'Turns you giant',
}
export const powerWords: Notes<Power> = { none: ['None', 'Just moving'], shoot: ['Shoot', 'One shot'], spread: ['Triple shot', 'Fan of three'], slash: ['Slash', 'Up close'], dash: ['Dash', 'Burst through'], bomb: ['Bomb', 'Drop and run'], blink: ['Blink', 'Teleport ahead'], boomerang: ['Boomerang', 'Comes back to you'] }
export const winWords: Notes<Win> = {
  reach: ['Reach the finish', 'Touch the goal'], collect: ['Collect', 'Gather things'], defeat: ['Defeat', 'Clear enemies'], score: ['Score', 'Hit a target'], survive: ['Survive', 'Beat the clock'], laps: ['Race', 'Finish your laps'], endless: ['Endless', 'Chase a high score'],
}
export const originWords: Words<Origin> = { top: 'the top', right: 'the right', left: 'the left', bottom: 'the bottom', edges: 'all sides', anywhere: 'anywhere' }
export const whenWords: Words<When> = { start: 'the game starts', every: 'every few seconds', time: 'time passes', score: 'the score reaches', touch: 'the hero touches', zap: 'someone defeats', gone: 'there are no more', hurt: 'the hero gets hurt', press: 'the player taps', combo: 'a combo reaches', half: 'this one is half beaten:' }
export const actWords: Words<Act> = {
  score: 'change the score', life: 'change lives', say: 'show a message', spawn: 'add', clear: 'remove every', turn: 'turn every', open: 'open all locks', flip: 'flip gravity', fast: 'speed up the hero', freeze: 'freeze everyone else', shield: 'give a shield',
  grow: 'grow the hero', shrink: 'shrink the hero', dark: 'switch the lights', shake: 'shake the screen', home: 'send the hero home', win: 'win the game', lose: 'end the game', gift: 'give tokens', double: 'give double points', magnet: 'switch on a coin magnet',
}
export const tileWords = ({ side, control }: Creation): [Tile, string][] => side
  ? [['#', 'Ground'], ['=', 'Bricks'], ['b', 'Crate'], ['-', 'Ledge'], ['^', 'Spikes'], ['~', 'Liquid'], ['o', 'Spring'], ['i', 'Ice'], ...(control === 'run' ? [['h', 'Ladder'] as [Tile, string]] : []), ['l', 'Lock'], ['*', 'Plants']]
  : [['#', 'Wall'], ['=', 'Bricks'], ['b', 'Crate'], ['-', control === 'aim' ? 'Sand' : 'Road'], ['^', 'Spikes'], ['~', 'Water'], ['o', 'Boost'], ['i', 'Ice'], ['l', 'Lock'], ['*', 'Plants']]
