import {useEffect,useState} from 'react'
import {ArrowLeft, Heart, Link2, Play, RefreshCw, Shuffle} from 'lucide-react'
import {originalOf} from './library.tsx'
import {call,problemText} from './maker/api.ts'
import type {Token} from './postCredentials.ts'

type Item={id:number,author:string,body:string,created:string,likes:number,liked:boolean}
type Page={items:Item[],more:boolean}
const short=(address:string)=>address.slice(0,6)+'…'+address.slice(-5)
const request=(token:Token,path:string,method='GET',text?:string)=>call<Page>(token,'/api/posts'+path,method,text===undefined?undefined:{text})

function Post({item,token}:{item:Item,token:Token}){
  const [data,set]=useState(item)
  const [busy,lock]=useState(false)
  const [note,show]=useState('')
  const link=location.origin+location.pathname+'#posts/'+item.id
  // A pasted game link becomes something you can play.
  const game=item.body.match(/(?:https?:\/\/[^\s#]+)?#(game|token)\/([\w-]{1,32})/)
  const coin=game?.[1]==='token'
  const known=game&&!coin&&originalOf(game[2])
  const words=game?item.body.replace(game[0],'').trim():item.body
  async function like(){
    lock(true);show('')
    try{set((await request(token,'/'+item.id+'/like',data.liked?'DELETE':'PUT')).items[0])}
    catch(e){show(problemText(e))}
    finally{lock(false)}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(link);show('Link copied')}
    catch{show(link)}
  }
  return <article className="post-card">
    <header><strong>{short(item.author)}</strong>
      <time dateTime={item.created}>{new Date(item.created).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</time>
    </header>
    {words&&<p>{words}</p>}
    {game&&<button className="post-game" onClick={()=>{location.hash=game[1]+'/'+game[2]}}>
      <img alt="" src={known?known.cover:coin?'/stickers/coin.webp':'/stickers/invader.webp'} style={known?undefined:{objectFit:'contain'}}/>
      <span>{known?known.title:coin?'See this token':'Play this game'}<small>{known?known.genre:coin?'Earned by playing':'Made by a player'}</small></span><i><Play fill="currentColor"/></i>
    </button>}
    <footer>
      <button aria-label={data.liked?'Unlike':'Like'} aria-pressed={!!data.liked} disabled={busy} onClick={like}>
        <Heart fill={data.liked?'currentColor':'none'}/>{data.likes}</button>
      <button onClick={copy} aria-label="Copy post link"><Link2/> Copy link</button>
    </footer>
    {note&&<small role="status">{note}</small>}
  </article>
}

export function Posts({token,address,mine,post}:{token:Token,address?:string,mine?:boolean,post?:string}){
  const [feed,choose]=useState(mine?'mine':'latest')
  const [draft,edit]=useState('')
  const [items,set]=useState<Item[]>([])
  const [more,next]=useState(false)
  const [pending,lock]=useState(false)
  const [error,warn]=useState('')
  const [version,refresh]=useState(0)
  const path=post?'/'+post:'?feed='+feed+(mine?'&author='+address:'')
  useEffect(()=>{
    if(!address)return
    let live=true
    lock(true);warn('');set([]);next(false)
    request(token,path).then(page=>{if(live){set(page.items);next(page.more)}})
      .catch(e=>{if(live)warn(problemText(e))}).finally(()=>{if(live)lock(false)})
    return ()=>{live=false}
  },[path,version,address,token])
  async function submit(){
    if(pending||!draft.trim())return
    lock(true);warn('')
    try{
      await request(token,'','POST',draft.trim())
      edit('');choose('latest');refresh(n=>n+1)
    }catch(e){warn(problemText(e));lock(false)}
  }
  async function older(){
    lock(true);warn('')
    try{
      const page=await request(token,path+'&before='+items.at(-1)!.id)
      set([...items,...page.items]);next(page.more)
    }catch(e){warn(problemText(e))}
    finally{lock(false)}
  }
  return <section className="post-feed">
    {post&&<button className="quiet" onClick={()=>location.hash='posts'}><ArrowLeft/>All posts</button>}
    <div className="feed-title">{mine?<h2>My posts</h2>:<h1>{post?'Post':'Posts'}</h1>}
      <button aria-label="Refresh posts" disabled={pending} onClick={()=>refresh(n=>n+1)}><RefreshCw/></button>
    </div>
    {!mine&&!post&&<>
      <form className="composer" onSubmit={e=>{e.preventDefault();void submit()}}>
        {address&&<strong>{short(address)}</strong>}
        <textarea aria-label="Post text" rows={3} maxLength={280} placeholder="What’s on your mind?" value={draft}
          disabled={!address||pending} onChange={e=>edit(e.target.value)}/>
        <footer><small>{draft.length} / 280</small><button disabled={!address||pending||!draft.trim()} className="sun">Post</button></footer>
      </form>
      <div className="feed-filters">
        <button disabled={pending} aria-pressed={feed==='latest'} onClick={()=>{choose('latest');refresh(n=>n+1)}}>Latest</button>
        <button disabled={pending} aria-pressed={feed==='random'} onClick={()=>{choose('random');refresh(n=>n+1)}}><Shuffle/>Random</button>
      </div>
    </>}
    {error&&<p role="alert">{error}</p>}
    {items.map(item=><Post key={item.id} item={item} token={token}/>)}
    {!address?<p>Waiting for your wallet…</p>:pending?<p role="status">Loading…</p>:more?
      <button className="night" onClick={older}>Older posts</button>:!items.length&&!error&&<p>{mine?'You haven’t posted yet.':'No posts yet. Share the first idea.'}</p>}
  </section>
}
