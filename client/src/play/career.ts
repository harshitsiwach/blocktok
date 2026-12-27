// Three missions at a time. Finish them and the player levels up, for good, on this device.
export interface Mission { id: string; text: (n: number) => string; start: number; step: number; most?: number; keep?: boolean }
export class Career {
  level = 0
  goals: { id: string; text: string; have: number; need: number; keep: boolean }[] = []
  private readonly key: string
  private readonly missions: Mission[]
  constructor(name: string, missions: Mission[]) {
    this.key = `blocktok:${name}`
    this.missions = missions
    let have: unknown = []
    try { const saved = JSON.parse(localStorage.getItem(this.key) ?? '{}'); this.level = Math.max(0, Math.floor(Number(saved.level)) || 0); have = saved.have } catch { /* Framed games may have no storage. */ }
    this.deal(Array.isArray(have) ? have : [])
  }
  private deal(have: unknown[]) {
    this.goals = [0, 1, 2].map(i => { const n = this.level * 3 + i, { id, text, start, step, most = 1e9, keep = false } = this.missions[n % this.missions.length], need = Math.min(most, start + step * Math.floor(n / this.missions.length)); return { id, text: text(need), need, keep, have: keep ? Math.min(need, Number(have[i]) || 0) : 0 } })
  }
  get worth() { return 1 + this.level * .1 }
  get shown() { return this.goals.map(({ text, have, need }) => ({ text, have: Math.floor(have), need })) }
  start() { for (const g of this.goals) if (!g.keep && g.have < g.need) g.have = 0 }
  // Adds to a mission, or with `best` keeps the highest value reached. Returns what was finished by it.
  count(id: string, n: number, best = false) {
    const g = this.goals.find(g => g.id === id && g.have < g.need)
    if (!g) return null
    g.have = best ? Math.max(g.have, n) : g.have + n
    if (g.have < g.need) return null
    const up = this.goals.every(g => g.have >= g.need)
    if (up) { this.level++; this.deal([]) }
    this.save()
    return { text: g.text, up }
  }
  save() { try { localStorage.setItem(this.key, JSON.stringify({ level: this.level, have: this.goals.map(g => g.keep || g.have >= g.need ? g.have : 0) })) } catch { /* Kept for this visit only. */ } }
}
