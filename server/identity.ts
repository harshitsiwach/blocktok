import {createPublicKey,verify,type KeyObject} from 'node:crypto'
import bs58 from 'bs58'
import {appId,postMessage} from '../shared/privy.ts'

let cache:Promise<{kid?:string,key:KeyObject}[]>|undefined
let until=0
async function keys(){
  if(!cache || Date.now()>until){
    until=Date.now()+300000
    cache=fetch('https://auth.privy.io/api/v1/apps/'+appId+'/jwks.json',{signal:AbortSignal.timeout(10000)})
      .then(async response=>{
        if(!response.ok) throw Error('Privy unavailable')
        const {keys}=await response.json() as {keys:(import('node:crypto').JsonWebKey & {kid?:string})[]}
        return keys.filter(k=>k.kty==='EC' && k.crv==='P-256').map(k=>({kid:k.kid,key:createPublicKey({format:'jwk',key:k})}))
      }).catch(err=>{cache=undefined;throw err})
  }
  return cache
}

// A valid Privy session alone never proves ownership of an address.
function verifiedWallet(proof:string,sub:string,sid:string){
  if(typeof sid!=='string'||!sid||!proof.match(/^[1-9A-HJ-NP-Za-km-z]{32,44}\.[1-9A-HJ-NP-Za-km-z]{64,88}$/))return
  const [address,sig]=proof.split('.')
  const bytes=bs58.decode(address)
  if(bytes.length!==32)return
  const key=createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(bytes).toString('base64url')}})
  if(verify(null,postMessage(sub,sid,address),key,bs58.decode(sig)))return address
}

interface Claims{sub:string;sid:string;linked_accounts?:string|{type:string;chain_type?:string;wallet_client_type?:string;address?:string}[]}
async function claimsOf(token:string,loadKeys:typeof keys):Promise<Claims|undefined>{
  if(!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))return
  const [header,body,signature]=token.split('.')
  const parse=(s:string)=>JSON.parse(Buffer.from(s,'base64url').toString())
  try{
    const meta=parse(header)
    if(meta.alg!=='ES256'||meta.crit)return
    const sig=Buffer.from(signature,'base64url')
    if(sig.length!==64 || !(await loadKeys()).some(({kid,key})=>
      (!meta.kid||meta.kid===kid)&&verify('sha256',Buffer.from(header+'.'+body),{key,dsaEncoding:'ieee-p1363'},sig)))return
    const claims=parse(body),now=Date.now()/1000
    if(claims.iss!=='privy.io'||claims.aud!==appId||!claims.sub?.startsWith('did:privy:')||
      !Number.isFinite(claims.exp)||claims.exp<=now||claims.nbf>now||claims.iat>now+60)return
    return claims
  }catch{return}
}

// A wallet from outside, like Phantom, proven to belong to whoever holds this session. It never replaces who they are.
export async function proven(token:string,loadKeys=keys,proof=''):Promise<string|undefined>{
  const claims=proof?await claimsOf(token,loadKeys):undefined
  try{return claims&&verifiedWallet(proof,claims.sub,claims.sid)}catch{return}
}

// Which login this is, whatever wallets it holds.
export const personOf=async(token:string,loadKeys=keys)=>(await claimsOf(token,loadKeys))?.sub

// Someone is signed in, though nothing yet shows which wallet is theirs. Enough for reading.
export const signedIn=async(token:string,loadKeys=keys)=>!!await claimsOf(token,loadKeys)

export async function identity(token:string,loadKeys=keys,proof=''):Promise<string|undefined>{
  const claims=await claimsOf(token,loadKeys)
  if(!claims)return
  try{
    if(proof && !claims.linked_accounts)return verifiedWallet(proof,claims.sub,claims.sid)
    const raw=claims.linked_accounts
    const accounts=typeof raw==='string'?JSON.parse(raw):raw
    for(const a of accounts??[]){
      if(a.type==='wallet'&&a.chain_type==='solana'&&a.wallet_client_type==='privy'&&
        typeof a.address==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a.address))return a.address
    }
  }catch{return}
}
