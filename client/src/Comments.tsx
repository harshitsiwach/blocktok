import { useEffect, useRef, useState } from 'react'
import { SendHorizontal, Trash2, X } from 'lucide-react'
import { useSocial, type Entry } from './library.tsx'
import { ask, needsProof, problemText, Verify, type Remark, type Tally } from './maker/api.tsx'

const since = (iso: string) => {
  const m = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000))
  return m < 1 ? 'now' : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`
}

export function Comments({ entry, close }: { entry: Entry; close: () => void }) {
  const { token, note, tallies } = useSocial(), box = useRef<HTMLDialogElement>(null)
  const [items, set] = useState<Remark[]>([]), [more, setMore] = useState(false), [page, turn] = useState(0), [state, settle] = useState<'loading' | 'ready'>('loading')
  const [draft, edit] = useState(''), [busy, lock] = useState(false), [error, warn] = useState(''), [proof, need] = useState(false)
  const path = `/${entry.target}/comments`
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  async function load(n: number) {
    settle('loading')
    try {
      const got = await ask<Remark>(token, `${path}?page=${n}`)
      set(list => n ? [...list, ...got.items.filter(r => !list.some(x => x.id === r.id))] : got.items)
      setMore(got.more)
      turn(n)
    } catch (e) { warn(problemText(e)) } finally { settle('ready') }
  }
  useEffect(() => { void load(0) }, [entry.target])
  async function run(act: () => Promise<{ items: Tally[] }>) {
    lock(true)
    warn('')
    try {
      note((await act()).items)
      await load(0)
      return true
    } catch (e) { if (needsProof(e)) need(true); else warn(problemText(e)) } finally { lock(false) }
  }
  async function send() {
    const text = draft.trim()
    if (text && !busy && await run(() => ask<Tally>(token, path, 'POST', { text }))) edit('')
  }
  const count = tallies[entry.target]?.comments ?? 0
  return <dialog className="sheet-dialog" ref={box} aria-label={`Comments on ${entry.title}`} onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <section className="comments">
      <header><h2>{count ? `${count} ${count === 1 ? 'comment' : 'comments'}` : 'Comments'}</h2><small>{entry.title}</small><button aria-label="Close comments" onClick={close}><X/></button></header>
      <div className="comment-list">
        {items.map(c => <article key={c.id}>
          <i aria-hidden="true" style={{ '--hue': [...c.author].reduce((n, x) => n + x.charCodeAt(0) * 7, 0) % 360 } as React.CSSProperties}>{c.author.slice(0, 2)}</i>
          <div><small><b>{c.mine ? 'You' : c.author}</b> {since(c.created)}</small><p>{c.body}</p></div>
          {c.mine && <button aria-label="Delete comment" disabled={busy} onClick={() => void run(() => ask<Tally>(token, `${path}/${c.id}`, 'DELETE'))}><Trash2/></button>}
        </article>)}
        {state === 'loading' && !items.length && <p role="status">Loading comments…</p>}
        {state === 'ready' && !items.length && !error && <p className="empty">No comments yet. Say something nice.</p>}
        {more && <button className="soft" disabled={state === 'loading'} onClick={() => void load(page + 1)}>Older comments</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {proof && <Verify token={token} why="to comment" done={() => { need(false); void send() }}/>}
      <form onSubmit={e => { e.preventDefault(); void send() }}>
        <input aria-label="Add a comment" placeholder="Add a comment" maxLength={280} value={draft} onChange={e => edit(e.target.value)}/>
        <button aria-label="Send comment" disabled={busy || !draft.trim()}><SendHorizontal/></button>
      </form>
    </section>
  </dialog>
}
