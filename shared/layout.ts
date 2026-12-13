import type { GameId } from './catalog.ts'

export interface Layout {
  pattern: number[]
  setting: number
}

// Pattern entries are lane, speed, color, pad (4 = rest), or rim position.
export const layouts = {
  nova:  { steps: 12, choices: 5, settings: [1, 2, 4] },
  stack: { steps: 8,  choices: 4, settings: [12, 20, 30] },
  reef:  { steps: 42, choices: 5, settings: [8, 16, 24] },
  beat:  { steps: 16, choices: 5, settings: [60, 30, 15] },
  hoops: { steps: 9,  choices: 5, settings: [0, 2, 4] },
}

export function validLayout(game: GameId, value: unknown): value is Layout {
  if (!value || typeof value !== 'object') return false
  const { pattern, setting } = value as Layout
  const { steps, choices, settings } = layouts[game]
  return settings.includes(setting) && Array.isArray(pattern) && pattern.length === steps &&
    pattern.every(i => Number.isInteger(i) && i >= 0 && i < choices) &&
    (game !== 'beat' || pattern.some(i => i < 4))
}
