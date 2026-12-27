import { Connection, PublicKey, SystemProgram, Transaction, clusterApiUrl } from '@solana/web3.js'
import bs58 from 'bs58'

// All account reads, signatures, QR labels and explorer URLs refer to this cluster.
export const cluster = 'devnet'
export const network = 'Solana Devnet'
export const endpoint = clusterApiUrl(cluster)
const rpc = new Connection(endpoint, {commitment:'confirmed', disableRetryOnRateLimit:true,
  fetch: (url,options)=>fetch(url,{...options,signal:AbortSignal.timeout(12000)})})

const scale = 1_000_000_000n
export function parseSOL(value:string) {
  const input=value.trim()
  if(!/^\d{1,11}(\.\d{1,9})?$/.test(input)) throw Error('Enter SOL with up to 9 decimal places.')
  const [whole,fraction='']=input.split('.')
  const units=BigInt(whole)*scale+BigInt(fraction.padEnd(9,'0'))
  if(units<=0n||units>18446744073709551615n) throw Error('Enter a positive amount within range.')
  return units
}
export function displaySOL(value:bigint) {
  const fraction=String(value%scale).padStart(9,'0').replace(/0+$/,'')
  return String(value/scale)+(fraction?'.'+fraction:'')
}
export function recipientAddress(input:string,owner:string) {
  const key=input.trim()
  try {
    const recipient=new PublicKey(key)
    if(recipient.toBase58()!==key || !PublicKey.isOnCurve(recipient.toBytes()) || recipient.equals(PublicKey.default)) throw Error()
  } catch { throw Error('Enter a valid Solana wallet address.') }
  if(key===owner) throw Error('Choose a different wallet.')
  return key
}
export type Quote={from:string;to:string;amount:bigint;fee:bigint;bytes:Uint8Array;lastBlock:number}
export type WalletPort={
  address:string
  balance:()=>Promise<bigint>
  quote:(to:string,amount:string)=>Promise<Quote>
  send:(quote:Quote)=>Promise<string>
  status:(signature:string)=>Promise<'confirmed'|'failed'|'pending'>
  // Signs without sending. The server checks the result and passes it on.
  approve:(transaction:string,action:string)=>Promise<string>
}
export const explorer=(signature:string)=>'https://explorer.solana.com/tx/'+encodeURIComponent(signature)+'?cluster='+cluster

const toBytes=(text:string)=>Uint8Array.from(atob(text),c=>c.charCodeAt(0))
const toText=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes))
export function solWallet(address:string,signAndSend:(bytes:Uint8Array)=>Promise<Uint8Array>,sign:(bytes:Uint8Array,action:string)=>Promise<Uint8Array>,connection=rpc):WalletPort {
  const from=new PublicKey(address)
  async function balance(){
    const value=await connection.getBalance(from)
    if(!Number.isSafeInteger(value)) throw Error('Could not read an exact balance.')
    return BigInt(value)
  }
  return {
    address,balance,
    approve:async(transaction,action)=>toText(await sign(toBytes(transaction),action).catch(()=>{throw Error('Nothing was signed, so nothing changed.')})),
    async quote(input,value){
      const to=recipientAddress(input,address)
      const amount=parseSOL(value)
      const recipient=new PublicKey(to)
      const [funds,block,account,rent]=await Promise.all([balance(),connection.getLatestBlockhash(),
        connection.getAccountInfo(recipient),connection.getMinimumBalanceForRentExemption(0)])
      if(account && (!account.owner.equals(SystemProgram.programId) || account.executable || account.data.length))
        throw Error('Use a regular SOL wallet. Program and token accounts are unsupported.')
      if(!account && amount<BigInt(rent)) throw Error('New wallets require at least '+displaySOL(BigInt(rent))+' SOL.')
      const tx=new Transaction({feePayer:from,blockhash:block.blockhash,lastValidBlockHeight:block.lastValidBlockHeight})
        .add(SystemProgram.transfer({fromPubkey:from,toPubkey:recipient,lamports:amount}))
      const {value:cost}=await connection.getFeeForMessage(tx.compileMessage())
      if(cost===null) throw Error('Fee unavailable. Review again.')
      const fee=BigInt(cost)
      if(amount+fee>funds) throw Error('Insufficient SOL including the network fee.')
      if(funds>amount+fee && funds-amount-fee<BigInt(rent)) throw Error('Leave at least '+displaySOL(BigInt(rent))+' SOL after fees.')
      return {from:address,to,amount,fee,bytes:new Uint8Array(tx.serialize({requireAllSignatures:false,verifySignatures:false})),lastBlock:block.lastValidBlockHeight}
    },
    async send(quote){
      if(quote.from!==address || await connection.getBlockHeight()>=quote.lastBlock-5)
        throw Error('Review expired. Review the transfer again.')
      const signature=await signAndSend(quote.bytes)
      if(signature.length!==64) throw Error('Missing signature')
      return bs58.encode(signature)
    },
    async status(signature){
      const {value}=await connection.getSignatureStatus(signature,{searchTransactionHistory:true})
      if(value?.err) return 'failed'
      return value?.confirmationStatus==='confirmed'||value?.confirmationStatus==='finalized'?'confirmed':'pending'
    },
  }
}
