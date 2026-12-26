export const stickerGroups = {
  Heroes: {
    fox: '1f98a', cat: '1f431', dog: '1f436', panda: '1f43c', frog: '1f438', bear: '1f43b', rabbit: '1f430', monkey: '1f435', lion: '1f981', tiger: '1f42f',
    unicorn: '1f984', penguin: '1f427', chick: '1f425', owl: '1f989', robot: '1f916', alien: '1f47d', ninja: '1f977', astronaut: '1f9d1-200d-1f680',
    superhero: '1f9b8', mage: '1f9d9', fairy: '1f9da', elf: '1f9dd', runner: '1f3c3', skater: '1f6f9', snowboarder: '1f3c2', surfer: '1f3c4', cowboy: '1f920', cool: '1f60e',
  },
  Baddies: {
    invader: '1f47e', ghost: '1f47b', skull: '1f480', pumpkin: '1f383', ogre: '1f479', goblin: '1f47a', zombie: '1f9df', vampire: '1f9db', clown: '1f921',
    dragon: '1f432', trex: '1f996', dino: '1f995', octopus: '1f419', crab: '1f980', spider: '1f577-fe0f', bat: '1f987', snake: '1f40d', scorpion: '1f982', croc: '1f40a',
    shark: '1f988', bee: '1f41d', snail: '1f40c', hedgehog: '1f994', eagle: '1f985', blowfish: '1f421', devil: '1f608', angry: '1f621', eye: '1f441-fe0f', brain: '1f9e0', poop: '1f4a9',
  },
  Animals: {
    turtle: '1f422', butterfly: '1f98b', whale: '1f433', dolphin: '1f42c', fish: '1f420', duck: '1f986', chicken: '1f414', pig: '1f437', cow: '1f42e', mouse: '1f42d', koala: '1f428', ladybug: '1f41e', snowman: '26c4',
  },
  Vehicles: {
    racer: '1f3ce-fe0f', car: '1f697', taxi: '1f695', police: '1f693', bus: '1f68c', fireengine: '1f692', truck: '1f69a', tractor: '1f69c', motorbike: '1f3cd-fe0f',
    rocket: '1f680', ufo: '1f6f8', helicopter: '1f681', plane: '2708-fe0f', sailboat: '26f5', speedboat: '1f6a4', train: '1f682', scooter: '1f6f4',
  },
  Treasure: {
    coin: '1fa99', gem: '1f48e', star: '2b50', glowstar: '1f31f', key: '1f511', heart: '2764-fe0f', trophy: '1f3c6', crown: '1f451', gift: '1f381', moneybag: '1f4b0',
    ring: '1f48d', potion: '1f9ea', crystalball: '1f52e', magnet: '1f9f2', shield: '1f6e1-fe0f', battery: '1f50b', bolt: '26a1', clover: '1f340', balloon: '1f388', music: '1f3b5', bulb: '1f4a1', bell: '1f514',
  },
  Food: {
    apple: '1f34e', banana: '1f34c', cherries: '1f352', strawberry: '1f353', watermelon: '1f349', grapes: '1f347', pineapple: '1f34d', carrot: '1f955', mushroom: '1f344', cheese: '1f9c0', egg: '1f95a',
    pizza: '1f355', burger: '1f354', fries: '1f35f', taco: '1f32e', sushi: '1f363', donut: '1f369', cookie: '1f36a', cake: '1f370', icecream: '1f366', candy: '1f36c', lollipop: '1f36d', drink: '1f964', broccoli: '1f966', chili: '1f336-fe0f',
  },
  Weapons: {
    bomb: '1f4a3', fire: '1f525', dagger: '1f5e1-fe0f', bow: '1f3f9', axe: '1fa93', boomerang: '1fa83', hammer: '1f528', bubble: '1fae7', snowflake: '2744-fe0f', droplet: '1f4a7', comet: '2604-fe0f', boom: '1f4a5', wrench: '1f527', gear: '2699-fe0f',
  },
  Sports: {
    soccer: '26bd', basketball: '1f3c0', football: '1f3c8', baseball: '26be', tennis: '1f3be', bowling: '1f3b3', eightball: '1f3b1', golf: '26f3', dice: '1f3b2', teddy: '1f9f8', joystick: '1f579-fe0f',
  },
  Places: {
    flag: '1f3c1', redflag: '1f6a9', door: '1f6aa', castle: '1f3f0', house: '1f3e0', portal: '1f300', hole: '1f573-fe0f', volcano: '1f30b', cactus: '1f335', palm: '1f334', pine: '1f332', tree: '1f333', flower: '1f33c',
    sunflower: '1f33b', rock: '1faa8', wood: '1fab5', bricks: '1f9f1', box: '1f4e6', barrel: '1f6e2-fe0f', cone: '1f6a7', moon: '1f319', sun: '2600-fe0f', planet: '1fa90', earth: '1f30d', sign: '1faa7', web: '1f578-fe0f', coffin: '26b0-fe0f', bin: '1f5d1-fe0f', tv: '1f4fa', candle: '1f56f-fe0f',
  },
} as const

export type StickerGroup = keyof typeof stickerGroups
type Ids<T> = T extends unknown ? keyof T : never
export type Sticker = Ids<(typeof stickerGroups)[StickerGroup]>
export const stickers = new Set<string>(Object.values(stickerGroups).flatMap(group => Object.keys(group)))
export const isSticker = (id: unknown): id is Sticker => typeof id === 'string' && stickers.has(id)
