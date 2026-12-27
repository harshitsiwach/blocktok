import { useEffect, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Check, ChevronDown, Copy, ExternalLink, RefreshCw, X } from 'lucide-react'
import { FreeSol } from './coins/act.tsx'
import { useSocial } from './library.tsx'
import type { Session } from './session.tsx'
import { displaySOL, explorer, network, type Quote, type WalletPort } from './sol.ts'

export function ProfileWallet({wallet,session}:{wallet:WalletPort;session:Session}){
  const {wallets}=useSocial(),active=session.wallets.find(w=>w.address===wallet.address)
  const [balance,setBalance]=useState<bigint>()
  const [offline,unavailable]=useState(false)
  const [view,show]=useState<'main'|'receive'|'send'|'review'|'receipt'>('main')
  const [recipient,destination]=useState('')
  const [value,amount]=useState('')
  const [quote,review]=useState<Quote>()
  const [busy,lock]=useState(false)
  const [error,warn]=useState('')
  const [copied,copy]=useState(false)
  const [signature,receipt]=useState('')
  const [status,update]=useState<'confirmed'|'pending'|'failed'>('pending')
  const [version,refresh]=useState(0)
  const sending=useRef(false)
  const mounted=useRef(false)
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
  useEffect(()=>{
    let live=true
    const read=()=>wallet.balance().then(n=>{if(live){setBalance(n);unavailable(false)}})
      .catch(()=>{if(live) unavailable(true)})
    void read()
    const interval=setInterval(()=>{if(!document.hidden) void read()},20000)
    return ()=>{live=false;clearInterval(interval)}
  },[wallet.address,version])
  useEffect(()=>{
    if(!signature || status!=='pending') return
    let live=true
    let timer:number
    async function check(){
      const result=await wallet.status(signature).catch(()=>'pending' as const)
      if(!live) return
      update(result)
      if(result==='pending') timer=window.setTimeout(check,4000)
      else refresh(v=>v+1)
    }
    void check()
    return ()=>{live=false;clearTimeout(timer)}
  },[signature,status,wallet.address])
  async function prepare(){
    if(busy) return
    lock(true);warn('')
    try {review(await wallet.quote(recipient,value)); show('review')}
    catch(e){warn(e instanceof Error?e.message:'Unable to estimate the fee. Please retry.')}
    finally {lock(false)}
  }
  async function submit(){
    if(!quote||sending.current||!mounted.current) return
    sending.current=true
    lock(true);warn('')
    try {
      const id=await wallet.send(quote)
      receipt(id);update('pending');show('receipt');amount('');destination('')
    } catch(e){
      const expired=e instanceof Error && e.message.includes('Review expired')
      warn(expired?'Transfer review expired. Review again.':'Transfer cancelled or unconfirmed. Check your wallet activity before retrying.')
      show('send')
    } finally {review(undefined);lock(false);sending.current=false}
  }
  function close(){
    show('main');review(undefined);warn('');copy(false)
  }
  async function copyAddress(){
    try {await navigator.clipboard.writeText(wallet.address);copy(true);warn('')}
    catch {warn('Select and copy the address above.')}
  }
  return <section className="bt-wallet">
    {active&&view==='main'&&<button className="which" onClick={wallets}><img src={active.icon} alt=""/><span><b>{active.name}</b><small>{active.own?'Made for you. Tap to connect your own.':'Pays and gets paid. Tap to switch.'}</small></span><ChevronDown/></button>}
    <header><span className="chain"><i/>{network}</span>
      {view==='main'?<button aria-label="Refresh balance" onClick={()=>refresh(v=>v+1)}><RefreshCw/></button>
        :<button aria-label="Close transfer" disabled={busy} onClick={close}><X/></button>}</header>
    {view==='main' && <>
      <div className="balance"><small>Available balance</small>
        <strong>{offline||balance===undefined?'—':displaySOL(balance)} <em>SOL</em></strong>
        {offline&&<small role="alert">Couldn’t load your balance. Try refreshing.</small>}
      </div>
      <div className="wallet-actions">
        <button className="sun" onClick={()=>show('receive')}><ArrowDownLeft/>Receive</button>
        <button className="night" disabled={!!signature&&status==='pending'} onClick={()=>show('send')}><ArrowUpRight/>Send</button>
      </div>
      {balance!==undefined&&balance<20_000_000n&&!offline&&<p className="free-sol">Nothing to spend yet?<FreeSol done={()=>refresh(v=>v+1)}/></p>}
      {signature && <button className="quiet" onClick={()=>show('receipt')}>Last transfer · {status} ↗</button>}
    </>}
    {view==='receive' && <>
      <h2>Receive SOL</h2>
      <div className="qr">{session.qr(wallet.address)}</div>
      <p>In your other wallet, select Solana Devnet and scan or paste this address.</p>
      <code>{wallet.address}</code>
      <button className="sun" onClick={copyAddress}>{copied?<><Check/>Copied</>:<><Copy/>Copy address</>}</button>
    </>}
    {view==='send' && <form onSubmit={e=>{e.preventDefault();void prepare()}}>
      <h2>Send SOL</h2>
      <label>Recipient address<input required autoComplete="off" autoCapitalize="none" spellCheck={false}
        placeholder="Solana wallet address" maxLength={64} value={recipient} disabled={busy} onChange={e=>destination(e.target.value)}/></label>
      <label>Amount in SOL<input required inputMode="decimal" placeholder="0.00" maxLength={22}
        value={value} disabled={busy} onChange={e=>amount(e.target.value)}/></label>
      {balance!==undefined&&!offline&&<small>Available · {displaySOL(balance)} SOL</small>}
      <button className="sun" disabled={busy}>{busy?'Checking fee…':'Review transfer'}</button>
    </form>}
    {view==='review' && quote && <>
      <h2>Review transfer</h2>
      <small>To</small><code>{quote.to}</code>
      <div className="summary">Amount <strong>{displaySOL(quote.amount)} SOL</strong></div>
      <div className="summary">Network fee <strong>{displaySOL(quote.fee)} SOL</strong></div>
      <div className="summary">Total <strong>{displaySOL(quote.amount+quote.fee)} SOL</strong></div>
      <button className="sun" disabled={busy} onClick={submit}>{busy?'Waiting for your wallet…':'Confirm and send'}</button>
      <button className="quiet" disabled={busy} onClick={()=>{review(undefined);show('send')}}>Edit transfer</button>
    </>}
    {view==='receipt' && <>
      <h2>{status==='pending'?'Waiting for confirmation':status==='confirmed'?'Transfer confirmed':'Transfer failed'}</h2>
      <a className="night" href={explorer(signature)} target="_blank" rel="noopener noreferrer">Transaction on Explorer <ExternalLink/></a>
    </>}
    {error && <p role="alert">{error}</p>}
    <small>Test SOL only. Do not send real funds.</small>
  </section>
}
