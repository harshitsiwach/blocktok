import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Brush, Check, Gift, ImagePlus, Play, Plus, ShoppingBag, Store, X } from 'lucide-react'
import { inkable, SOL, sols } from '../../../shared/coin.ts'
import { isDrawing, perks, type Item, type Perk } from '../../../shared/items.ts'
import { PIX, type Creation } from '../../../shared/maker/doc.ts'
import { isSticker } from '../../../shared/maker/stickers.ts'
import { entryOf, useSocial, type Entry } from '../library.tsx'
import { pixelCanvas } from '../maker/art.ts'
import { ask, call, problemText, type Game } from '../maker/api.ts'
import { drawingFrom } from '../maker/picture.ts'
import { PixelEditor } from '../maker/panels.tsx'
import { parseSOL } from '../sol.ts'
import { PayWith } from '../Wallets.tsx'
import { Trouble, useAction } from './act.tsx'
import { bagOf, itemsOf, setSelling, stageText, transact, type NewItem, type Owned } from './api.ts'
import '../maker/maker.css'
import './coins.css'

export function ItemArt({ item: { art, tint } }: { item: { art: string; tint: string } }) {
  const canvas = useRef<HTMLCanvasElement>(null), drawn = isDrawing(art)
  useEffect(() => { if (!drawn) return; const c = canvas.current!.getContext('2d')!; c.clearRect(0, 0, PIX, PIX); c.drawImage(pixelCanvas(art), 0, 0) }, [art])
  return <i className="item-art" style={{ '--tint': tint } as CSSProperties} aria-hidden="true">{drawn ? <canvas ref={canvas} width={PIX} height={PIX}/> : <img src={`/stickers/${art}.webp`} alt="" draggable={false}/>}</i>
}

// Only effects that do something in this particular game.
const useful = ({ control, hero }: Creation, token: boolean) => (Object.keys(perks) as Perk[]).filter(p =>
  p === 'jump' ? hero.jumps > 0 && (control === 'run' || control === 'dash') : p === 'blaster' ? hero.power === 'none' && control !== 'aim' && control !== 'tap' : p === 'boost' ? token : p === 'look' || p === 'shield' ? control !== 'tap' : p === 'swift' ? control !== 'tap' && control !== 'aim' : true)
const drawings = (doc: Creation) => [...new Set([doc.hero.art, ...doc.things.map(t => t.art)].map(art => /^p\d$/.test(art) ? doc.pixels[Number(art[1])] : art))]

function Dialog({ label, close, busy, children }: { label: string; close: () => void; busy?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null), leave = () => { if (!busy) close() }
  useEffect(() => { const el = box.current!; el.showModal(); return () => el.close() }, [])
  return <dialog className="sheet-dialog coin-launch" ref={box} aria-label={label} onCancel={e => { e.preventDefault(); leave() }} onClick={e => { if (e.target === e.currentTarget) leave() }}>
    <section><header><h2>{label}</h2><button aria-label="Close" disabled={busy} onClick={leave}><X/></button></header>{children}</section>
  </dialog>
}

const ways = { sell: ['Sell it', 'You set the price'], free: ['Give it away', 'One per player'], score: ['Reward a score', 'Good players unlock it'] } as const
export function ItemMaker({ entry, close, done }: { entry: Entry; close: () => void; done: () => void }) {
  const { token, wallet, say, shop } = useSocial(), doc = entry.doc!, game = entry.made!.id, scored = !!entry.made!.coin
  const faces = useMemo(() => [...drawings(doc), 'crown', 'gem', 'star', 'rocket', 'heart', 'coin'].filter((a, i, all) => all.indexOf(a) === i && (isSticker(a) || isDrawing(a))).slice(0, 11), [doc]), effects = useMemo(() => useful(doc, scored), [doc])
  const [form, set] = useState({ name: '', about: '', art: faces[0], tint: inkable[(game + 1) % inkable.length] as string, price: '0.05', supply: 100, perk: effects.includes('look') ? 'look' as Perk : 'none' as Perk, need: 1000, how: 'sell' as keyof typeof ways })
  const [own, keep] = useState<string[]>([]), [drawing, draw] = useState(false), file = useRef<HTMLInputElement>(null), { stage, error, run, warn } = useAction(), put = (next: Partial<typeof form>) => { set(f => ({ ...f, ...next })); warn('') }
  const use = (art: string) => { keep(list => [art, ...list.filter(a => a !== art)].slice(0, 4)); put({ art }) }
  const lamports = (() => { try { return Number(parseSOL(form.price)) } catch { return 0 } })(), trouble = !form.name.trim() ? 'Give your item a name' : form.how === 'sell' && lamports < SOL / 1000 ? 'Set a price of 0.001 SOL or more' : !form.supply ? 'How many should exist?' : ''
  const save = () => run(async at => {
    await transact(token, wallet, '/items/shop', { game }, `Open the item shop for ${entry.title}.`, at)
    const item: NewItem = { game, name: form.name.trim(), about: form.about.trim(), art: form.art, tint: form.tint, price: form.how === 'sell' ? lamports : 0, supply: form.supply, perk: form.perk, need: form.how === 'score' ? form.need : 0 }
    await call(token, '/api/items', 'POST', item)
    say(`${item.name} is in your shop`)
    done()
    close()
    shop(entry)
  })
  if (drawing) return <Dialog label="Draw it" close={() => draw(false)}><PixelEditor data={isDrawing(form.art) ? form.art : '.'.repeat(PIX * PIX)} done={data => { if (data && /[^.]/.test(data)) use(data); draw(false) }}/></Dialog>
  return <Dialog label="New item" close={close} busy={!!stage}>
    <div className="coin-preview"><ItemArt item={form}/><div><b>{form.name || 'Your item'}</b><span>{perks[form.perk][0]}</span></div></div>
    <fieldset disabled={!!stage}>
      <label>Name<input maxLength={24} value={form.name} placeholder="Sky Boots" onChange={e => put({ name: e.target.value })}/></label>
      <div className="coin-faces" role="group" aria-label="Picture">
        {[...own, ...faces.filter(a => !own.includes(a))].map((art, i) => <button type="button" key={art} aria-label={isDrawing(art) ? `Drawing ${i + 1}` : art} aria-pressed={form.art === art} onClick={() => put({ art })}><ItemArt item={{ art, tint: 'transparent' }}/></button>)}
        <button type="button" aria-label="Draw your own" title="Draw your own" onClick={() => draw(true)}><Brush/></button>
        <button type="button" aria-label="Use a picture" title="Use a picture" onClick={() => file.current!.click()}><ImagePlus/></button>
        <input ref={file} type="file" accept="image/*" hidden onChange={e => { const picked = e.target.files?.[0]; e.target.value = ''; if (picked) void drawingFrom(picked).then(use, e => warn(problemText(e))) }}/>
      </div>
      <div className="coin-tints" role="group" aria-label="Colour">{inkable.map((tint, i) => <button type="button" key={tint} aria-label={`Colour ${i + 1}`} aria-pressed={form.tint === tint} style={{ background: tint }} onClick={() => put({ tint })}/>)}</div>
      <h3>What does it do?</h3>
      <div className="item-perks" role="group" aria-label="Effect">{effects.map(p => <button type="button" key={p} aria-pressed={form.perk === p} onClick={() => put({ perk: p })}><b>{perks[p][0]}</b><small>{perks[p][1]}</small></button>)}</div>
      <h3>How do players get it?</h3>
      <div className="coin-options" role="group" aria-label="How players get it">{(Object.keys(ways) as (keyof typeof ways)[]).map(k => <button type="button" key={k} disabled={k === 'score' && !scored} aria-pressed={form.how === k} onClick={() => put({ how: k })}><b>{ways[k][0]}</b><small>{k === 'score' && !scored ? 'Needs a token first' : ways[k][1]}</small></button>)}</div>
      <div className="coin-pair even">
        {form.how === 'sell' && <label>Price in SOL<input inputMode="decimal" value={form.price} onChange={e => put({ price: e.target.value.replace(/[^\d.]/g, '').slice(0, 10) })}/></label>}
        {form.how === 'score' && <label>Score to unlock<input inputMode="numeric" value={form.need || ''} onChange={e => put({ need: Math.min(1e9, Number(e.target.value.replace(/\D/g, '')) || 0) })}/></label>}
        <label>How many exist<input inputMode="numeric" value={form.supply || ''} onChange={e => put({ supply: Math.min(10_000, Number(e.target.value.replace(/\D/g, '')) || 0) })}/></label>
      </div>
      <label>A few words about it<input maxLength={100} value={form.about} placeholder="Optional" onChange={e => put({ about: e.target.value })}/></label>
    </fieldset>
    <p>Buyers really own it. They can keep it in their own wallet or give it to a friend, and you get 5% whenever it is resold on a marketplace that pays royalties. People call these NFTs.</p>
    <Trouble text={error}/>
    <PayWith label="Money goes to"/>
    <button className="sun" disabled={!!stage || !!trouble} onClick={() => void save()}><Store/>{stage ? stageText[stage] : trouble || 'Put it in my shop'}</button>
    <small className="coin-cost">Your first item opens the shop for about 0.003 test SOL. After that, adding items is free.</small>
  </Dialog>
}

// What is for sale in one game.
export function Shop({ entry, close }: { entry: Entry; close: () => void }) {
  const { token, wallet, session, say, stock, touch, changed, attempt } = useSocial(), game = entry.made!.id, mine = entry.made!.mine
  const [items, set] = useState<Item[] | null>(null), [failed, fail] = useState(''), [busy, on] = useState(''), { stage, error, run } = useAction()
  const load = () => itemsOf(token, game, wallet?.address, session.me).then(r => { set(r.items); fail('') }, e => fail(problemText(e)))
  useEffect(() => { void load() }, [token, wallet?.address, changed])
  const get = (item: Item) => { if (session.state !== 'in') return session.login(); on(item.id); void run(async at => {
    const got = await transact(token, wallet, `/items/${item.id}/get`, {}, item.price ? `Buy ${item.name} for ${sols(item.price)} SOL.` : `Get ${item.name} for free.`, at)
    say(`${item.name} #${got.serial} is yours`)
    touch()
  }).then(load) }
  const left = (i: Item) => Math.max(0, i.supply - i.sold)
  return <Dialog label={mine ? 'Your shop' : `Items in ${entry.title}`} close={close} busy={!!stage}>
    {!items && !failed && <div className="shop-list" role="status" aria-label="Loading items">{[1, 2].map(i => <i className="coin-ghost" key={i}/>)}</div>}
    {failed && <p className="coin-trouble" role="alert">{failed}<button onClick={() => void load()}>Try again</button></p>}
    {items && !items.length && <div className="shop-empty"><ShoppingBag/><p>{mine ? 'Sell a new look, an extra life or a collectible. You choose what it does, the price and how many exist.' : 'Nothing for sale right now.'}</p></div>}
    {!!items?.length && <ul className="shop-list">{items.map(item => <li key={item.id} className={item.selling ? '' : 'off'}>
      <ItemArt item={item}/>
      <div><b>{item.name}{!!item.owned && <em><Check/>Yours{item.owned > 1 && ` ×${item.owned}`}</em>}</b><span>{item.about || perks[item.perk][1]}</span><small>{perks[item.perk][0]} / {!item.selling ? 'Not for sale' : left(item) ? `${left(item).toLocaleString('en-US')} of ${item.supply.toLocaleString('en-US')} left` : 'Sold out'}{!!item.need && ` / score ${item.need.toLocaleString('en-US')} to unlock`}</small></div>
      {mine ? <button className="soft" onClick={() => void attempt(async () => { await setSelling(token, item.id, !item.selling); await load(); touch() })}>{item.selling ? 'Stop selling' : 'Sell again'}</button>
        : <button className="sun" disabled={!!stage || !left(item)} onClick={() => get(item)}>{stage && busy === item.id ? stageText[stage] : item.price ? `${sols(item.price)} SOL` : item.need ? 'Unlock' : 'Free'}</button>}
    </li>)}</ul>}
    <Trouble text={error}/>
    {mine ? <button className="sun" onClick={() => { close(); stock(entry) }}><Plus/>Add an item</button> : !!items?.length && <PayWith/>}
    {!mine && !!items?.length && <small className="coin-cost">Each new item also costs about 0.003 test SOL to store on Solana. Items work in the game as soon as you own them.</small>}
  </Dialog>
}

// Everything the chosen wallet owns, wherever it came from.
export function MyItems() {
  const { token, wallet, say, play, changed, touch } = useSocial(), [items, set] = useState<Owned[]>([]), [giving, give] = useState(''), [to, type] = useState(''), { stage, error, run, warn } = useAction(), address = wallet?.address
  useEffect(() => { let live = true; if (address) bagOf(token, address).then(r => { if (live) set(r.items) }).catch(() => { /* Shown again on the next visit. */ }); return () => { live = false } }, [address, changed])
  if (!items.length) return null
  const start = (item: Owned, at: { clientX: number; clientY: number }) => void (async () => { const { items: [game] } = await ask<Game>(token, `/${item.game}`); play(entryOf(game), at) })().catch(e => say(problemText(e)))
  const send = (item: Owned) => run(async at => {
    await transact(token, wallet, '/items/give', { address: item.address, to: to.trim() }, `Give ${item.name} #${item.serial} to ${to.trim().slice(0, 4)}…${to.trim().slice(-4)}.`, at)
    say(`${item.name} is on its way`)
    set(list => list.filter(i => i.address !== item.address))
    give('')
    touch()
  })
  return <section className="my-items"><h2>Your items</h2>
    <ul className="shop-list">{items.map(item => <li key={item.address}>
      <ItemArt item={item}/><div><b>{item.name} <span>#{item.serial}</span></b><small>{perks[item.perk][0]} / {item.title}</small></div>
      <button className="soft" aria-label={`Play ${item.title} with ${item.name}`} onClick={e => start(item, e)}><Play fill="currentColor"/></button>
      <button className="soft" aria-label={`Give ${item.name} away`} aria-pressed={giving === item.address} onClick={() => { give(giving === item.address ? '' : item.address); type(''); warn('') }}><Gift/></button>
      {giving === item.address && <form onSubmit={e => { e.preventDefault(); void send(item) }}><input aria-label="Their wallet address" placeholder="Their wallet address" autoCapitalize="none" autoComplete="off" spellCheck={false} maxLength={50} value={to} onChange={e => type(e.target.value)}/><button className="sun" disabled={!!stage || !to.trim()}>{stage ? stageText[stage] : 'Give'}</button><Trouble text={error}/></form>}
    </li>)}</ul>
  </section>
}
