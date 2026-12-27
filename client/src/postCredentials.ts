import bs58 from 'bs58'
import {postMessage} from '../../shared/privy.ts'

type Getter=()=>Promise<string|null>
type Sign=(bytes:Uint8Array)=>Promise<Uint8Array>
export type Headers=Record<string,string>
// Call it for headers that prove the wallet. `read` never asks for anything and is enough for viewing.
export interface Token {(verify?:boolean):Promise<Headers>;read:()=>Promise<Headers>;forget:()=>void}
export class VerificationRequired extends Error {}

// Proofs are useless without the live Privy session they name, so they can be kept until that session ends.
const KEY='blocktok:proofs'
type Proofs=Record<string,{session:string,proof:string}>
function recall():Proofs{
  try{
    const saved=JSON.parse(localStorage.getItem(KEY)||'{}') as Proofs
    return Object.fromEntries(Object.entries(saved).filter(([address,p])=>typeof p?.session==='string'&&typeof p.proof==='string'&&p.proof.startsWith(address+'.')))
  }catch{return {}}
}

// `other` is a wallet from outside, like Phantom, that the player pays and gets paid with. It proves itself the same way.
export function postCredentials(user:string|undefined,address:string|undefined,identity:Getter,access:Getter,sign:Sign,other?:{address:string,sign:Sign}):Token{
  const saved=recall()
  let asking:Promise<Headers>|undefined
  async function session(){
    if(!user)throw Error('Sign in again to continue.')
    const token=await access()
    if(!token)throw Error('Your Privy session expired. Please sign in again.')
    // Read only to construct the message. The server validates the JWT signature and all claims.
    const {sub,sid}=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
    if(sub!==user||typeof sid!=='string'||!sid)throw Error('Session changed. Please sign in again.')
    return {token,sid}
  }
  const fits=(who:string|undefined,sid:string)=>!!who&&saved[who]?.session===sid
  const headers=(token:string,sid:string):Headers=>({Authorization:'Bearer '+token,...(fits(address,sid)?{'X-Post-Proof':saved[address!].proof}:{}),...(other&&fits(other.address,sid)?{'X-Wallet-Proof':saved[other.address].proof}:{})})
  async function prove(){
    if(!user||!address)throw Error('Your wallet is still loading. Try again in a moment.')
    const {token,sid}=await session()
    for(const [who,by] of other?[[address,sign],[other.address,other.sign]] as const:[[address,sign]] as const){
      if(fits(who,sid))continue
      const signature=await by(postMessage(user,sid,who)).catch(()=>{throw Error('Sign the message to continue. It is free and moves no funds.')})
      saved[who]={session:sid,proof:who+'.'+bs58.encode(signature)}
      try{localStorage.setItem(KEY,JSON.stringify(saved))}catch{ /* Asked again after a reload. */ }
    }
    return headers(token,sid)
  }
  async function token(verify=false):Promise<Headers>{
    // Several things can need the proof at once. Show one signing window, not a stack of them.
    if(verify)return asking??=prove().finally(()=>{asking=undefined})
    if(!user||!address)throw Error('Your wallet is still loading. Try again in a moment.')
    if(!other&&!saved[address]){
      const token=await identity().catch(()=>null)
      if(token)return {Authorization:'Bearer '+token}
    }
    const {token,sid}=await session()
    if(!fits(address,sid)||(other&&!fits(other.address,sid)))throw new VerificationRequired()
    return headers(token,sid)
  }
  return Object.assign(token,{
    read:()=>token().catch(async()=>{const {token,sid}=await session();return headers(token,sid)}).catch(()=>({})),
    forget(){
      for(const who of Object.keys(saved))delete saved[who]
      try{localStorage.removeItem(KEY)}catch{ /* Nothing stored. */ }
    },
  })
}

// For requests that change something: asks for the one-time signature when it is missing or no longer accepted.
export async function withProof<T>(token:Token,run:(headers:Headers)=>Promise<T>):Promise<T>{
  const needed=(e:unknown)=>{if(!(e instanceof VerificationRequired))throw e}
  let headers:Headers
  try{headers=await token()}catch(e){needed(e);headers=await token(true)}
  try{return await run(headers)}catch(e){
    needed(e)
    token.forget()
    try{return await run(await token(true))}catch(e){needed(e);throw Error('Your sign-in could not be confirmed. Log out, log back in and try again.')}
  }
}
