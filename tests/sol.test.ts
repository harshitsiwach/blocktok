import test from 'node:test'
import assert from 'node:assert/strict'
import { Keypair, SystemInstruction, Transaction, type Connection } from '@solana/web3.js'
import { parseSOL, displaySOL, recipientAddress, solWallet } from '../client/src/sol.ts'

const key=()=>Keypair.generate().publicKey.toBase58()
const sender=key(),to=key()
test('SOL amounts retain all nine decimal places without floating point rounding',()=>{
  assert.equal(parseSOL('0.000000001'),1n)
  assert.equal(displaySOL(parseSOL('1.2300')),'1.23')
  for(const value of ['0','-1','1e5','0.1234567891','NaN','+1','99999999999',''])
    assert.throws(()=>parseSOL(value))
  assert.throws(()=>recipientAddress(sender,sender))
  assert.throws(()=>recipientAddress('11111111111111111111111111111111',sender))
  assert.throws(()=>recipientAddress('0x1234',sender))
})
test('review is unsigned, checks funds and sends the reviewed SOL transaction only via the wallet',async()=>{
  let height=1, sent=0
  const mock={
    getBalance:async()=>100000000, getAccountInfo:async()=>null,
    getLatestBlockhash:async()=>({blockhash:key(),lastValidBlockHeight:100}),
    getBlockHeight:async()=>height,getMinimumBalanceForRentExemption:async()=>890880,
    getFeeForMessage:async()=>({value:5000}),getSignatureStatus:async()=>({value:{confirmationStatus:'confirmed'}})
  } as unknown as Connection
  const wallet=solWallet(sender,async bytes=>{
    sent++
    const tx=Transaction.from(bytes)
    assert.equal(tx.signature,null)
    assert.equal(tx.instructions.length,1)
    const decoded=SystemInstruction.decodeTransfer(tx.instructions[0])
    assert.equal(decoded.fromPubkey.toBase58(),sender)
    assert.equal(decoded.toPubkey.toBase58(),to)
    assert.equal(decoded.lamports,10000000n)
    return new Uint8Array(64)
  },async bytes=>bytes,mock)
  await assert.rejects(wallet.quote(to,'0.1'),/Insufficient/)
  await assert.rejects(wallet.quote(to,'0.000000001'),/New wallets/)
  const q=await wallet.quote(to,'0.01')
  assert.equal(q.fee,5000n)
  assert.equal(sent,0)
  assert.equal(await wallet.status(await wallet.send(q)),'confirmed')
  height=99
  await assert.rejects(wallet.send(q),/expired/)
  assert.equal(sent,1)
})
