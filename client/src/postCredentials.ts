import bs58 from 'bs58'
import {postMessage} from '../../shared/privy.ts'

type Getter=()=>Promise<string|null>
export class VerificationRequired extends Error {}
export function postCredentials(user:string|undefined,address:string|undefined,identity:Getter,access:Getter,sign:(bytes:Uint8Array)=>Promise<Uint8Array>){
  let saved:{session:string,proof:string}|undefined
  return async (verify=false):Promise<Record<string,string>>=>{
    if(!user||!address)throw Error('Reconnect your Privy wallet.')
    if(!saved&&!verify){
      const token=await identity().catch(()=>null)
      if(token)return {Authorization:'Bearer '+token}
    }
    const token=await access()
    if(!token)throw Error('Your Privy session expired. Please sign in again.')
    // Read only to construct the message. The server validates the JWT signature and all claims.
    const {sub,sid}=JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))
    if(sub!==user||typeof sid!=='string'||!sid)throw Error('Session changed. Please sign in again.')
    if(saved?.session!==sid){
      if(!verify)throw new VerificationRequired()
      const signature=await sign(postMessage(user,sid,address))
      saved={session:sid,proof:address+'.'+bs58.encode(signature)}
    }
    return {Authorization:'Bearer '+token,'X-Post-Proof':saved.proof}
  }
}
