import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Comments } from './Comments.tsx'
import { ItemMaker, Shop } from './coins/Items.tsx'
import { LaunchCoin } from './coins/LaunchCoin.tsx'
import { Launch, type Launching } from './Launch.tsx'
import { SocialContext, tallyOf, type Entry, type Social } from './library.tsx'
import { ask, problemText, type Tally } from './maker/api.ts'
import { newDraft, saveDraft } from './maker/drafts.ts'
import type { Session } from './session.tsx'
import { ShareDialog } from './Share.tsx'
import { WalletDialog } from './Wallets.tsx'

// Likes, comments, launching games and the windows that belong to them. The app and the single-game pages both stand on this.
export function useStage(session: Session, { open, plain = false, leave = 'Back to games' }: { open: (hash: string) => void; plain?: boolean; leave?: string }) {
  const [tallies, count] = useState<Record<string, Tally>>({}), [launching, launch] = useState<Launching | null>(null), [talking, discuss] = useState<Entry | null>(null), [minting, mint] = useState<Entry | null>(null), [stocking, stock] = useState<Entry | null>(null), [visiting, shop] = useState<Entry | null>(null)
  const [sharing, share] = useState<Entry | null>(null), [picking, pick] = useState(false), [toast, say] = useState<{ id: number; text: string } | null>(null), [changed, touch] = useState(0)
  const latest = useRef(tallies), later = useRef<Entry | undefined>(undefined), { token } = session
  latest.current = tallies
  useEffect(() => { if (!toast) return; const id = setTimeout(() => say(null), 2800); return () => clearTimeout(id) }, [toast])
  const tell = useCallback((text: string) => say({ id: Date.now(), text }), [])
  useEffect(() => { if (session.trouble) tell(session.trouble) }, [session.trouble])
  const note = useCallback<Social['note']>(items => count(all => ({ ...all, ...Object.fromEntries(items.map(tallyOf).map(t => [t.target, t])) })), [])
  const attempt = useCallback<Social['attempt']>(async run => { try { await run(); return true } catch (e) { tell(problemText(e)); return false } }, [tell])
  const signed = <T,>(run: (value: T) => void) => (value: T) => session.state === 'in' ? run(value) : session.login()

  const social = useMemo<Social>(() => ({
    session, token, wallet: session.wallet, plain, tallies, note, attempt, say: tell, discuss, mint: signed(mint), stock: signed(stock), shop, share, changed, touch: () => touch(n => n + 1), launching: !!launching, open, wallets: () => pick(true),
    like(target, on) {
      if (session.state !== 'in') return session.login()
      const old = latest.current[target] ?? { target, likes: 0, liked: false, players: 0, comments: 0 }, liked = on ?? !old.liked
      if (liked === old.liked) return
      note([{ ...old, liked, likes: Math.max(0, old.likes + (liked ? 1 : -1)) }])
      void attempt(async () => note((await ask<Tally>(token, `/${target}/like`, liked ? 'PUT' : 'DELETE')).items)).then(ok => { if (!ok) note([old]) })
    },
    play(entry, at) { launch({ entry, x: at?.clientX || innerWidth / 2, y: at?.clientY || innerHeight / 2, id: Date.now() }) },
    remix({ doc, title, made }) {
      if (!doc) return
      const draft = newDraft({ ...doc, title: `${title.slice(0, 26)} remix` }, '', made && String(made.id))
      if (!saveDraft(draft)) return tell('This browser is out of space for drafts.')
      open(`create/${draft.id}`)
    },
  }), [session, tallies, note, attempt, tell, changed, !!launching, plain])

  const layers = <>
    {launching && <Launch key={launching.id} launching={launching} close={() => launch(null)} leave={leave} next={later.current}/>}
    {minting && <LaunchCoin entry={minting} close={() => mint(null)} done={() => touch(n => n + 1)}/>}
    {visiting && <Shop entry={visiting} close={() => shop(null)}/>}
    {stocking && <ItemMaker entry={stocking} close={() => stock(null)} done={() => touch(n => n + 1)}/>}
    {talking && <Comments entry={talking} close={() => discuss(null)}/>}
    {sharing && <ShareDialog entry={sharing} close={() => share(null)}/>}
    {picking && <WalletDialog session={session} close={() => pick(false)}/>}
    {toast && <p className="toast" role="status" key={toast.id}>{toast.text}</p>}
  </>
  const clear = useCallback(() => { launch(null); discuss(null); mint(null); stock(null); shop(null); share(null) }, [])
  return { social, layers, launching, changed, later, clear, Provider: SocialContext.Provider }
}
