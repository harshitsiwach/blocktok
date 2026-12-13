export const games = {
  nova:  { name: 'Nova Rush', genre: 'Racing', seconds: 90 },
  stack: { name: 'Sky Stack', genre: 'Precision', seconds: 60 },
  reef:  { name: 'Reef Pop', genre: 'Puzzle', seconds: 45 },
  beat:  { name: 'Beat Flux', genre: 'Rhythm', seconds: 50 },
  hoops: { name: 'Hoop Heat', genre: 'Basketball', seconds: 45 },
} as const
export type GameId = keyof typeof games
export const gameIds = Object.keys(games) as GameId[]
export const isGame = (id: unknown): id is GameId => typeof id === 'string' && Object.hasOwn(games, id)
