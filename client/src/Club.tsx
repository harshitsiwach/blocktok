import { useState, useEffect } from 'react'
import { games, gameIds, type GameId } from '../../shared/catalog.ts'
import { api } from './api.ts'
import type { OpenPanel } from './profile.ts'

interface ClubData {
  current?:{name:string;code:string}
  members:{handle:string}[]
  board:{mine:boolean;name:string;points:number;members:number}[]
  available:number;stars:number;runs:number;owned:number[]
  frame?:number;country?:string;banner?:GameId
}
export function Club({open}:{open:OpenPanel}) {
  const [data,set]=useState<ClubData>()
  const [problem,warn]=useState('')
  const [busy,lock]=useState(false)
  const [text,edit]=useState('')
  const [gift,send]=useState('')
  const [country,region]=useState('')
  const [banner,select]=useState('')
  async function update(body:object={}) {
    lock(true)
    try {
      const d=await api<ClubData>('club',body)
      set(d)
      region(d.country??'')
      select(d.banner??'')
      warn('')
    } catch(e){warn((e as Error).message)}
    finally {lock(false)}
  }
  useEffect(()=>{void update()},[])
  return <div className="network">
    {problem && <p role="alert">{problem}</p>}
    {!data?<button onClick={()=>update()} disabled={busy}>{busy?'Loading…':'Retry'}</button>:<>
      <h3>Season pass · {data.stars} stars</h3>
      <p>Score in an official game for 10 daily stars. Your {data.runs} scoring rounds this month count toward free pass rewards.</p>
      <div className="badges">{[5,15,30,60].map(n=><span key={n}>{data.runs>=n?'✓ ':''}{n} runs · {2*n} ★</span>)}</div>
      <button className="primary" disabled={busy||!data.available} onClick={()=>update({action:'claim'})}>
        {data.available?'Collect '+data.available+' stars':'No unclaimed stars'}
      </button>
      <h3>Profile frames</h3>
      <input placeholder="Optional friend handle for a gift" aria-label="Gift to friend" value={gift} onChange={e=>send(e.target.value.toLowerCase().replace(/^@/,''))}/>
      {['Classic','Solar','Lagoon','Aurora'].map((name,frame)=>{
        const owned=!gift && (!frame||data.owned.includes(frame))
        return <button className="network-row" key={name} disabled={busy||(!owned && data.stars<frame*20)||!!gift&&!frame}
          onClick={()=>{
            if (gift && !confirm('Send '+name+' to @'+gift+' for '+frame*20+' stars?')) return
            void update({action:gift?'gift':'frame',frame,handle:gift})
          }}>
          <img data-frame={frame} width="32" src="/pilot.svg" alt=""/><span>{name}</span>
          {owned?((data.frame??0)===frame?'Equipped':'Equip'):(gift?'Gift ':'Buy ')+frame*20+' ★'}
        </button>
      })}
      <h3>Public profile</h3>
      <label>Banner<select value={banner} onChange={e=>select(e.target.value)}>
        <option value="">Default</option>{gameIds.map(id=><option key={id} value={id}>{games[id].name}</option>)}
      </select></label>
      <label>Country code for regional rankings (optional)
        <input value={country} maxLength={2} placeholder="IN" onChange={e=>region(e.target.value.toUpperCase())}/></label>
      <button className="secondary" disabled={busy} onClick={()=>update({action:'customize',country,banner})}>Save appearance and region</button>
      <h3>{data.current?.name??'Squads'}</h3>
      {data.current?<><p className="select-code">Invite code {data.current.code}</p>
        {data.members.map(m=><button key={m.handle} className="text-action" onClick={()=>open('player',m.handle)}>@{m.handle}</button>)}
        <button className="secondary" disabled={busy} onClick={()=>{if(confirm('Leave this squad?')) void update({action:'leave'})}}>Leave squad</button></>:<>
        <input aria-label="Squad name or code" placeholder="Squad name or invitation code" maxLength={14} value={text} onChange={e=>edit(e.target.value)}/>
        <div className="action-pair">
          <button className="secondary" disabled={!text||busy} onClick={()=>update({action:'create',name:text})}>Create squad</button>
          <button className="secondary" disabled={!text||busy} onClick={()=>update({action:'join',code:text.trim().toUpperCase()})}>Join squad</button>
        </div>
      </>}
      <h3>Weekly squad standings</h3>
      <p>Up to eight friends. Each member earns one point per official game they score in after joining. Resets Monday UTC.</p>
      {data.board.map((row,i)=><div className="network-row" key={i}><b>{i+1}</b><span>{row.name}{row.mine?' · You':''}<small>{row.members}/8 members</small></span>{row.points} pts</div>)}
    </>}
  </div>
}
