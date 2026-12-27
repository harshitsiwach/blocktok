import { useRef, useState } from 'react'
import { coins, worth, type Played } from '../../../shared/coin.ts'
import type { Gear } from '../../../shared/items.ts'
import type { Recorder } from '../../../shared/maker/replay.ts'
import { useSocial, type Entry } from '../library.tsx'
import { problemText } from '../maker/api.ts'
import type { Rounds } from '../maker/Player.tsx'
import { finishRound, gearFor, startRound, type Award, type Round } from './api.ts'
import { CoinArt, CountUp } from './Coin.tsx'

const possible = (r: Round, played: Played) => r.run ? Math.max(0, Math.min(worth(r.plan, r.goal, r.round, played, r.bonus), r.player - (r.today ?? 0), r.left)) : 0
const everything: Played = { score: 1e12, won: true, gifts: 100 }

// Turns a game with a token into rounds that pay, and brings along whatever the player owns. Without either, it is simply a game.
export function useEarning(entry: Entry, open: (id: string) => void): Rounds | undefined {
  const { token, session, wallet, plain } = useSocial(), [round, set] = useState<Round | null>(null), [award, give] = useState<Award | 'checking' | null>(null), [problem, warn] = useState(''), run = useRef<string | null>(null)
  const made = plain ? undefined : entry.made, coin = made?.coin, signed = session.state === 'in'
  if (!made || !(coin || (made.items && signed))) return

  const worn = async (): Promise<Gear[]> => made.items && wallet ? (await gearFor(token, made.id, wallet.address).catch(() => ({ gear: [] }))).gear : []
  async function begin() {
    give(null)
    warn('')
    set(null)
    run.current = null
    if (!coin || !signed) return { seed: null, gear: signed ? await worn() : [] }
    try {
      const next = await startRound(token, made!.id)
      set(next)
      run.current = next.run
      return { seed: next.seed ?? null, gear: next.gear }
    } catch (e) { warn(problemText(e)); return { seed: null, gear: await worn() } }
  }
  async function finish(tape: Recorder, flat: boolean) {
    const id = run.current, moves = tape.finish()
    if (!id) return
    give('checking')
    for (let tries = 1; ; tries++) try { return give(await finishRound(token, id, moves, flat)) } catch (e) {
      // Losing signal at the finish line should not lose the round.
      if (e instanceof Error && (e instanceof TypeError || e.name === 'TimeoutError') && tries < 4) { await new Promise(done => setTimeout(done, tries * 1500)); continue }
      warn(problemText(e))
      return give(null)
    }
  }
  const why = problem || round?.why || (award && award !== 'checking' ? award.why : '')
  function hud(now: Played) {
    if (!coin) return null
    if (!round?.run) return why ? <div className="earn-chip off"><CoinArt coin={coin}/><small>Not earning this round</small></div> : null
    const value = possible(round, now), most = possible(round, everything), step = round.plan.by === 'steps' ? round.plan.steps.find(([need]) => now.score < need) : undefined
    if (round.plan.by === 'win') return <div className="earn-chip"><CoinArt coin={coin}/><b>{coins(most)}</b><small>{coin.symbol} if you win</small></div>
    return <div className={`earn-chip ${value > 0 && value >= most ? 'full' : ''}`} aria-label={`${coins(value)} ${coin.symbol} so far`}><CoinArt coin={coin}/><b key={Math.floor(value / Math.max(1, round.round / 12))}>{coins(value)}</b><small>{coin.symbol}{step && ` / next at ${step[0].toLocaleString('en-US')}`}</small></div>
  }
  return {
    paid: !!coin, begin, finish: (tape, flat) => void finish(tape, flat), hud,
    result: !coin ? null : <div className="earn-result" role="status">
      {award === 'checking' ? <><CoinArt coin={coin} spin/><p>Checking your score…</p></> : !signed ? <><CoinArt coin={coin}/><p>Log in and good scores win you {coin.symbol}. It is free.</p><button type="button" onClick={session.login}>Log in or sign up</button></> : <>
        {award && award.earned > 0 && <><CoinArt coin={coin}/><strong>+<CountUp to={award.earned}/> {coin.symbol}</strong></>}
        {why && <p>{why}</p>}
        <button type="button" onClick={() => open(coin.id)}>{award && award.earned > 0 ? `Claim your ${coin.symbol}` : `About ${coin.symbol}`}</button>
      </>}
    </div>,
  }
}
