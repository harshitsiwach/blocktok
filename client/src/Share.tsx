import { useEffect, useRef, useState } from 'react'
import { AppWindow, Check, CodeXml, Copy, Link2, Send, X } from 'lucide-react'
import { meta, playLink, useSocial, type Entry } from './library.tsx'

export interface Installer { ready: boolean; run: () => void }
interface Prompt extends Event { prompt: () => Promise<void> }
let waiting: Prompt | null = null
const heard = new Set<() => void>()
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); waiting = e as Prompt; heard.forEach(run => run()) })
export function useInstall(): Installer {
  const [, tell] = useState(0)
  useEffect(() => { const run = () => tell(n => n + 1); heard.add(run); return () => { heard.delete(run) } }, [])
  return { ready: !!waiting, run: () => { void waiting?.prompt().catch(() => {}); waiting = null; tell(n => n + 1) } }
}
const Logo = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={d}/></svg>
export const marks = {
  x: 'M17.7 3h3.3l-7.2 8.2L22.3 21h-6.6l-5.2-6.8L4.6 21H1.3l7.7-8.8L.9 3h6.8l4.7 6.2L17.7 3Zm-1.2 16h1.8L6.8 4.9H4.9L16.5 19Z',
  reddit: 'M22 12.1a2.2 2.2 0 0 0-3.7-1.6 10.7 10.7 0 0 0-5.6-1.8l1-4.5 3.1.7a1.6 1.6 0 1 0 .2-1l-3.6-.8a.5.5 0 0 0-.6.4l-1.1 5.2a10.8 10.8 0 0 0-5.9 1.8 2.2 2.2 0 1 0-2.4 3.6v.6c0 3.4 3.9 6.1 8.6 6.1s8.6-2.7 8.6-6.1v-.6a2.2 2.2 0 0 0 1.4-2ZM7 13.7a1.6 1.6 0 1 1 3.1 0 1.6 1.6 0 0 1-3.1 0Zm8.7 4.1a5.9 5.9 0 0 1-3.7 1.2 5.9 5.9 0 0 1-3.7-1.2.4.4 0 0 1 .6-.6 4.9 4.9 0 0 0 3.1 1 4.9 4.9 0 0 0 3.1-1 .4.4 0 0 1 .6.6Zm-.3-2.6a1.6 1.6 0 1 1 0-3.1 1.6 1.6 0 0 1 0 3.1Z',
  whatsapp: 'M12 2a10 10 0 0 0-8.6 15l-1.3 4.9 5-1.3A10 10 0 1 0 12 2Zm5.8 14.2c-.2.7-1.4 1.3-2 1.4-.5 0-1.1.1-3.5-.9-2.9-1.2-4.8-4.2-4.9-4.4-.2-.2-1.2-1.6-1.2-3s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.3 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6a8.700 8.700 0 0 0 4.300 3.700c.3.1.5.1.6-.1l.9-1.100c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.1.1.6-.4 1.200Z',
}

export function ShareDialog({ entry, close }: { entry: Entry; close: () => void }) {
  const { say } = useSocial(), box = useRef<HTMLDialogElement>(null), install = useInstall(), [copied, copy] = useState(''), url = playLink(entry.target), coin = entry.made?.coin
  const text = coin ? `Play ${entry.title} and win ${coin.symbol}` : `Play ${entry.title}, right in your browser`, bot = meta('telegram'), local = /\/\/(127\.|localhost|192\.168\.|10\.)/.test(url)
  const embed = `<iframe src="${url.replace('/play/', '/embed/')}" title="${entry.title.replace(/"/g, '')}" width="480" height="640" style="border:0;border-radius:16px;max-width:100%" allow="autoplay; fullscreen; gamepad" loading="lazy"></iframe>`
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  const put = (what: string, value: string) => void navigator.clipboard.writeText(value).then(() => { copy(what); setTimeout(() => copy(''), 1800) }, () => say(value))
  const at = (base: string, values: Record<string, string>) => `${base}?${new URLSearchParams(values)}`
  const places = [
    ['X', at('https://x.com/intent/post', { text, url }), marks.x], ['Reddit', at('https://www.reddit.com/submit', { url, title: text }), marks.reddit],
    ['Telegram', at('https://t.me/share/url', { url, text }), ''], ['WhatsApp', at('https://wa.me/', { text: `${text} ${url}` }), marks.whatsapp],
  ]
  return <dialog className="sheet-dialog small share-dialog" ref={box} aria-label={`Share ${entry.title}`} onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>
    <section>
      <header><h2>Share {entry.title}</h2><button aria-label="Close" onClick={close}><X/></button></header>
      <div className="share-places">{places.map(([name, href, d]) => <a key={name} href={href} target="_blank" rel="noreferrer"><i>{d ? <Logo d={d}/> : <Send/>}</i>{name}</a>)}</div>
      <button className="share-line" onClick={() => put('link', url)}><Link2/><span>{url.replace(/^https?:\/\//, '')}</span>{copied === 'link' ? <Check/> : <Copy/>}</button>
      <button className="share-line" onClick={() => put('embed', embed)}><CodeXml/><span>Code to put it on a website</span>{copied === 'embed' ? <Check/> : <Copy/>}</button>
      {bot && <button className="share-line" onClick={() => put('bot', `https://t.me/${bot}?startapp=${entry.target}`)}><Send/><span>Telegram mini app link</span>{copied === 'bot' ? <Check/> : <Copy/>}</button>}
      {install.ready ? <button className="share-line" onClick={install.run}><AppWindow/><span>Install on this device</span></button>
        : <p><AppWindow/><span>To install it like an app, open the link on a phone and choose <b>Add to Home Screen</b>.</span></p>}
      {local && <p className="share-local">This is an address on your own computer. Other people can open it once BlockTok is online.</p>}
    </section>
  </dialog>
}
