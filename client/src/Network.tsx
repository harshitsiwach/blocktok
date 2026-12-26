import { useEffect, useRef, useState } from 'react'
import { Bell, MessageCircle, ShieldCheck, Users, ChartColumn } from 'lucide-react'
import { games, type GameId } from '../../shared/catalog.ts'
import { MIN_PASSWORD } from '../../shared/api.ts'
import { usePreference } from './options.ts'
import { api } from './api.ts'
import type { OpenPanel } from './profile.ts'

interface Network {
  friends: { handle:string; name:string; online:number; game:GameId|null; unread:number }[]
  events: { id:number; handle:string|null; event:string; target:string; seen:number }[]
  reports?: { id:number; body:string; target:string; total:number }[]
  stats: { code:string; title:string; plays:number; players:number }[]
}

export function useNetwork(handle:string|undefined,game:GameId|null,active:boolean) {
  const [data,set] = useState<Network>()
  const [error,warn] = useState('')
  const [hidden,toggle] = usePreference('invisible:'+handle)
  const request = useRef(0)
  async function refresh(read?:number) {
    if (!handle) return
    const n=++request.current
    try {
      const data=await api<Network>('network',{game,hidden,read})
      if (request.current===n) {set(data); warn('')}
    } catch(e) {if (request.current===n) warn((e as Error).message)}
  }
  useEffect(()=>{
    if (!handle) return
    const poll=()=>{if (!document.hidden) void refresh()}
    poll()
    const interval=setInterval(poll,active?12000:35000)
    document.addEventListener('visibilitychange',poll)
    return ()=>{clearInterval(interval); document.removeEventListener('visibilitychange',poll)}
  },[handle,game,hidden,active])
  return {data,error,refresh,hidden,toggle}
}
export type NetworkState = ReturnType<typeof useNetwork>
export function InboxButton({state,open}:{state:NetworkState;open:OpenPanel}) {
  const unread=state.data?.friends.some(f=>f.unread) || state.data?.events.some(e=>!e.seen)
  return <button className="inbox-button" aria-label={unread?'Inbox with new activity':'Inbox'} onClick={()=>open('inbox')}>
    <Bell/>{unread && <i/>}</button>
}

function Chat({handle,open}:{handle:string;open:OpenPanel}) {
  const [rows,set] = useState<{id:number;mine:number;body:string}[]>([])
  const [text,edit]=useState('')
  const [error,warn]=useState('')
  const [busy,wait]=useState(false)
  const log=useRef<HTMLDivElement>(null)
  const version=useRef(0)
  async function fetchMessages(body?:string) {
    const n=++version.current
    if (body) wait(true)
    try {
      const messages=await api<typeof rows>('network/chat',{handle,body})
      if (body) edit('')
      if (n===version.current) {set(messages);warn('')}
    } catch(e) {warn((e as Error).message)}
    finally {if(body) wait(false)}
  }
  useEffect(()=>{
    if (busy) return
    const poll=()=>{if(!document.hidden) void fetchMessages()}
    poll()
    const interval=setInterval(poll,5000)
    return ()=>clearInterval(interval)
  },[busy])
  useEffect(()=>{if(log.current) log.current.scrollTop=log.current.scrollHeight},[rows.at(-1)?.id])
  return <>
    <button className="text-action" onClick={()=>open('player',handle)}>@{handle}</button>
    <div role="log" ref={log} className="messages">{rows.map(m=><p key={m.id} data-mine={m.mine}>
      {/^duel [A-F0-9]{10}$/.test(m.body)?<button onClick={()=>open('duels',m.body.slice(5))}>Open duel ↗</button>:m.body}
    </p>)}</div>
    <form onSubmit={e=>{e.preventDefault();if(text.trim()&&!busy) void fetchMessages(text)}}>
      <input aria-label="Message" placeholder="Write a message" value={text} disabled={busy} maxLength={500} onChange={e=>edit(e.target.value)}/>
      <button className="primary" disabled={!text.trim()||busy}>Send</button>
    </form>
    <small>To share a challenge, send “duel” followed by a space and the invitation code.</small>
    {error && <p role="alert">{error}</p>}
  </>
}

export function Inbox({state,open}:{state:NetworkState;open:OpenPanel}) {
  const {data,refresh,error}=state
  const [tab,choose]=useState('Activity')
  const [peer,chat]=useState('')
  const [problem,warn]=useState('')
  async function moderate(comment:number,action:string) {
    try {await api('network/moderate',{comment,action}); await refresh()}
    catch(e){warn((e as Error).message)}
  }
  const tabs=[['Activity',Bell],['Friends',Users],['Studio',ChartColumn],['Reports',ShieldCheck]] as const
  return <div className="network">
    {(problem||error) && <p role="alert">{problem||error}</p>}
    {!data ? <p>Connecting…</p> : <>
      <nav>{tabs.map(([name,Icon])=>(name!=='Reports'||data.reports)&&<button key={name} aria-pressed={name===tab}
        onClick={()=>{choose(name);chat('');void refresh()}}><Icon/>{name}</button>)}</nav>
      {tab==='Activity' && <>
        {data.events.some(e=>!e.seen) && <button className="text-action" onClick={()=>refresh(data.events[0].id)}>Mark all read</button>}
        {!data.events.length && <p>New followers, game reactions and duel scores will appear here.</p>}
        {data.events.map(e=><button className="network-row" key={e.id} onClick={()=>e.target?
          open(e.event.includes('duel')?'duels':'comments',e.target):open('player',e.handle!)}>
          <span>{!e.seen && '● '}{e.handle?'@'+e.handle:'A guest'} {e.event}</span>↗</button>)}
      </>}
      {tab==='Friends' && (peer?<Chat key={peer} handle={peer} open={open}/>:<>
        <p>Follow each other to chat and see when you’re playing.</p>
        <button className="text-action" onClick={state.toggle}>{state.hidden?'Show my activity':'Hide my activity'}</button>
        {data.friends.map(f=><button className="network-row" key={f.handle} onClick={()=>chat(f.handle)}>
          <span>@{f.handle}<small>{f.game?games[f.game].name:f.online?'Online':'Offline'}</small></span>
          {f.unread || ''}<MessageCircle/></button>)}
        <button className="secondary" onClick={()=>open('discover','pilots')}>Find friends</button>
      </>)}
      {tab==='Studio' && <>
        <p>Your top 20 games by verified plays</p>
        {data.stats.map(s=><button className="network-row" key={s.code} onClick={()=>open('studio',s.code)}>
          <span>{s.title}<small>{s.players} players</small></span>{s.plays} plays</button>)}
        <button className="secondary" onClick={()=>open('studio','edit')}>Create a game</button>
      </>}
      {tab==='Reports' && <>
        {!data.reports?.length && <p>No open reports.</p>}
        {data.reports?.map(r=><section key={r.id}><small>{r.target} · {r.total} reports</small><p>{r.body}</p>
          <button className="secondary" onClick={()=>moderate(r.id,'dismiss')}>Dismiss</button>
          <button className="secondary" onClick={()=>{if(confirm('Delete this comment?')) void moderate(r.id,'remove')}}>Remove comment</button>
        </section>)}
      </>}
    </>}
  </div>
}

export function Recovery({signed=false}:{signed?:boolean}) {
  const [google,enable]=useState(false)
  const [message,show]=useState('')
  const [busy,wait]=useState(false)
  useEffect(()=>{if(!signed) void api<{google:boolean}>('account/providers').then(p=>enable(p.google)).catch(()=>{})},[signed])
  async function submit(form:HTMLFormElement) {
    wait(true)
    try {
      const result=await api<string|null>(signed?'account/recovery':'account/reset',Object.fromEntries(new FormData(form)))
      form.reset()
      show(result?'Save this private code now. It replaces the old code. '+result:'Password changed. Sign in with your new password.')
    } catch(e){show((e as Error).message)}
    finally {wait(false)}
  }
  return <div className="network">
    {google && <><button className="secondary" onClick={()=>api<string>('account/google',{}).then(url=>location.assign(url)).catch(e=>show(e.message))}>Continue with Google</button>
      <small>Google uses a separate profile. Guest progress stays on this device.</small></>}
    <details><summary>{signed?'Generate a password recovery code':'Reset password with a recovery code'}</summary>
      <form onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}>
        {!signed && <input required placeholder="One-time recovery code" name="code" autoComplete="off"/>}
        <input required type="password" placeholder={signed?'Current password':'New password'} name="password"
          autoComplete={signed?'current-password':'new-password'} minLength={MIN_PASSWORD} maxLength={128}/>
        <button className="secondary" disabled={busy}>{signed?'Replace recovery code':'Reset and sign out all devices'}</button>
      </form>
    </details>
    {message && <p className="select-code" role="status">{message}</p>}
  </div>
}
