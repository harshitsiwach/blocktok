import { useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { sols } from '../../../shared/coin.ts'
import { useSocial } from '../library.tsx'
import { problemText } from '../maker/api.ts'
import { FAUCET, welcome, type Stage } from './api.ts'

// One thing at a time, with its progress and what went wrong.
export function useAction(after: () => void = () => {}) {
  const [stage, at] = useState<Stage>(''), [error, warn] = useState(''), busy = useRef(false)
  const run = async (job: (at: (stage: Stage) => void) => Promise<void>) => {
    if (busy.current) return
    busy.current = true
    warn('')
    try { await job(at) } catch (e) { warn(problemText(e)) } finally { busy.current = false; at(''); after() }
  }
  return { stage, error, run, warn }
}

// The first one is on us. After that there is a public tap, which wants an address, so have it ready to paste.
export function FreeSol({ done }: { done?: () => void }) {
  const { token, wallet, say } = useSocial(), [state, set] = useState<'' | 'busy' | 'dry'>('')
  async function get() {
    set('busy')
    try { const { sent } = await welcome(token); say(`${sols(sent)} free test SOL is on its way`); set(''); setTimeout(() => done?.(), 2500) } catch (e) { say(problemText(e)); set('dry') }
  }
  return state === 'dry' ? <a href={FAUCET} target="_blank" rel="noreferrer" onClick={() => void navigator.clipboard.writeText(wallet?.address ?? '').then(() => say('Your address is copied. Paste it there.'), () => {})}>Open the free SOL tap<ExternalLink/></a>
    : <button type="button" disabled={state === 'busy'} onClick={() => void get()}>{state ? 'Sending…' : 'Get free test SOL'}</button>
}
export const Trouble = ({ text, done }: { text: string; done?: () => void }) => text ? <p className="coin-trouble" role="alert">{text}{/test SOL/.test(text) && <FreeSol done={done}/>}</p> : null
