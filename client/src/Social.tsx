import { useEffect, useCallback, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Heart, MessageCircle, RefreshCw, Send, Trash2 } from 'lucide-react'
import { MAX_COMMENT, type CommentPage, type GameComment, type Player, type Reactions, type SocialFeed } from '../../shared/api.ts'
import { api } from './api.ts'
import { BoardNotice, GameArt, useBoard } from './Arcade.tsx'
import { format, type OpenPanel } from './profile.ts'
import './social.css'

export function timeAgo(timestamp: number) {
  const minutes = Math.floor((Date.now()-timestamp)/60_000)
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 1440) return `${Math.floor(minutes/60)}h`
  return `${Math.floor(minutes/1440)}d`
}

export function guestLabel(name: string) {
  return name === 'Guest Pilot' ? name : `${name} (guest)`
}

export function useSocialFeed() {
  const { reload, ...board } = useBoard<SocialFeed>('feed')
  // Share write responses across Home, Following, and Play without reloading every page.
  const [updates, setUpdates] = useState<Record<string, Reactions>>({})
  const update = useCallback((target: string, reactions: Reactions) => {
    setUpdates(previous => ({ ...previous, [target]: reactions }))
  },[])
  const refresh = useCallback(() => {
    setUpdates({})
    reload()
  },[reload])
  return { ...board, updates, update, reload: refresh }
}

interface ActionProps {
  target: string
  title: string
  stats?: Reactions
  open: OpenPanel
  changed: (target: string, reactions: Reactions) => void
  rail?: boolean
  children?: ReactNode
}

export function Repost({target}:{target:string}) {
  const [shared,set]=useState<boolean>()
  const [error,warn]=useState('')
  function update(share?:boolean){
    api<boolean>('games/'+target+'/repost',{share}).then(set).catch(e=>warn(e.message))
  }
  useEffect(()=>{update()},[target])
  return error?<p role="alert">{error}</p>:<button className="secondary" disabled={shared===undefined}
    onClick={()=>update(!shared)}>{shared?'Remove repost':'Repost to followers'}</button>
}

export function GameActions({ target, title, stats, open, changed, rail, children }: ActionProps) {
  const [pending, setPending] = useState<boolean>()
  const [error, warn] = useState('')
  const liked = pending ?? stats?.liked ?? false
  const count = (stats?.likes ?? 0) + Number(liked) - Number(!!stats?.liked)
  const total = stats?.comments ?? 0
  async function toggle() {
    if (pending !== undefined) return
    warn('')
    setPending(!liked)
    try {
      const result = await api<Reactions>(`games/${target}/like`,{ liked: !liked })
      changed(target,result)
    } catch (e) { warn((e as Error).message) }
    finally { setPending(undefined) }
  }
  return <div className={rail ? 'reel-actions' : 'social-actions'}>
    <button className="like-game" aria-label={`${liked ? 'Unlike' : 'Like'} ${title}`} aria-pressed={liked}
      aria-description={`${format(count)} likes`} title={liked ? 'Unlike' : 'Like'} onClick={toggle}>
      <Heart fill={liked ? 'currentColor' : 'none'}/><span>{rail || count ? format(count) : 'Like'}</span>
    </button>
    <button aria-label={`Comments on ${title}`} aria-description={`${format(total)} comments`}
      title="Comments" onClick={() => open('comments',target)}>
      <MessageCircle/><span>{rail || total ? format(total) : 'Comment'}</span>
    </button>
    <button aria-label={`Share ${title}`} title="Share" onClick={() => open('share',target)}>
      <Send/>{!rail && <span>Share</span>}
    </button>
    {children}
    {error && <button role="alert" className="reaction-error" onClick={() => warn('')}>{error}</button>}
  </div>
}

export function RemixActions({ code, title, open, rail, feed }: {
  code: string; title: string; open: OpenPanel; rail?: boolean; feed?: ReturnType<typeof useSocialFeed>
}) {
  const board = useBoard<CommentPage>(`games/${code}/comments`,0,feed?.version)
  if (!board.data) return <BoardNotice {...board}/>
  return <GameActions target={code} title={title} open={open} stats={feed?.updates[code] ?? board.data.reactions} rail={rail}
    changed={feed?.update ?? ((_,reactions) => board.setData(page => page && { ...page, reactions }))}/>
}

interface CommentsProps {
  target: string
  name: string
  player: Player | null
  open: OpenPanel
  changed: ActionProps['changed']
}

function Message({ item, open, remove, busy }: {
  item: GameComment; open: OpenPanel; remove: () => void; busy: boolean
}) {
  const [confirm, ask] = useState(false)
  const [report,label] = useState('Report')
  return <li>
    <img src="/pilot.svg" alt="" data-color={item.color}/>
    <div>
      <div className="comment-author">
        {item.handle ? <button onClick={() => open('player',item.handle)}>@{item.handle}</button> : <b>{guestLabel(item.name)}</b>}
        {item.mine && <small>You</small>}
        <time dateTime={new Date(item.created).toISOString()}>{timeAgo(item.created)}</time>
      </div>
      <p>{item.body}</p>
      {!item.mine && <button className="flag" disabled={report==='Reported'} onClick={()=>{
        if(window.confirm('Report this comment for moderator review?')) void api('network/report',{comment:item.id})
          .then(()=>label('Reported')).catch(e=>label(e.message))
      }}>{report}</button>}
      {confirm && <div className="remove-comment">Remove this comment?
        <button onClick={() => ask(false)}>Cancel</button>
        <button onClick={remove} disabled={busy}>Delete</button>
      </div>}
    </div>
    {item.mine && !confirm && <button className="delete-comment" aria-label="Delete comment" title="Delete comment"
      onClick={() => ask(true)}><Trash2/></button>}
  </li>
}

export function Comments({ target, name, player, open, changed }: CommentsProps) {
  const path = `games/${target}/comments`
  const board = useBoard<CommentPage>(path)
  const { data, setData } = board
  const [text, write] = useState('')
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const body = text.trim()

  async function request(kind: 'post' | 'older' | 'delete' | 'refresh', id?: number) {
    if (!data || busy) return
    setBusy(true)
    warn('')
    try {
      if (kind === 'older') {
        const page = await api<CommentPage>(`${path}?before=${data.items.at(-1)!.id}`)
        setData({ ...data, items: [...data.items, ...page.items], more: page.more })
      } else {
        const page = kind === 'delete' ? await api<CommentPage>(`${path}/${id}/delete`,{})
          : await api<CommentPage>(path, kind === 'post' ? { body, name } : undefined)
        setData(page)
        if (kind === 'post') write('')
        list.current?.scrollTo(0,0)
        changed(target,page.reactions)
      }
    } catch (e) { warn((e as Error).message) }
    finally { setBusy(false) }
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (body) void request('post')
  }
  if (!data) return <BoardNotice {...board}/>
  return <>
    <div className="thread-game">
      <GameArt game={data.game}/>
      <span>{data.title}<small>{format(data.reactions.comments)} {data.reactions.comments === 1 ? 'comment' : 'comments'}</small></span>
      <button title="Refresh comments" aria-label="Refresh comments" disabled={busy} onClick={() => request('refresh')}><RefreshCw/></button>
    </div>
    <div className="thread" ref={list}>
      {data.items.length ? <ol>
        {data.items.map(c => <Message item={c} key={c.id} open={open} busy={busy} remove={() => request('delete',c.id)}/>)}
      </ol> : <div className="empty"><MessageCircle/><p>Be the first to comment on {data.title}.</p></div>}
      {data.more && <button className="text-action" disabled={busy} onClick={() => request('older')}>Show older comments</button>}
    </div>
    {error && <p role="alert" className="board-error">{error}</p>}
    <form className="comment-form" onSubmit={submit}>
      <div>Public as {player ? `@${player.handle}` : guestLabel(name)}<span>{text.length} / {MAX_COMMENT}</span></div>
      <div className="comment-input">
        <img src="/pilot.svg" data-color={player?.color} alt=""/>
        <textarea rows={2} value={text} maxLength={MAX_COMMENT} placeholder="Add a comment..." aria-label="Add a comment"
          disabled={busy} onChange={e => write(e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e)
          }}/>
        <button disabled={busy || !body} title="Post comment" aria-label="Post comment"><Send/></button>
      </div>
    </form>
  </>
}
