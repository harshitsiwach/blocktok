import { Component, useState, useMemo, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { PrivyProvider, usePrivy, getIdentityToken, getAccessToken } from '@privy-io/react-auth'
import { useSignAndSendTransaction, useWallets, useSignMessage } from '@privy-io/react-auth/solana'
import { createSolanaRpc, createSolanaRpcSubscriptions } from '@solana/kit'
import { QRCodeSVG } from 'qrcode.react'
import { endpoint, solWallet } from '../src/sol.ts'
import { Gate, Shell } from '../src/Shell.tsx'

import { postCredentials } from '../src/postCredentials.ts'
import { appId } from '../../shared/privy.ts'
function Account() {
  const {ready,authenticated,user,login,logout}=usePrivy()
  const {wallets,ready:walletsReady}=useWallets()
  const {signAndSendTransaction}=useSignAndSendTransaction()
  const [closing,setClosing]=useState(false)
  const {signMessage}=useSignMessage()
  const linked=user?.linkedAccounts.find(a=>a.type==='wallet' && a.chainType==='solana' && a.walletClientType==='privy')
  const embedded=linked?.type==='wallet' && walletsReady ? wallets.find(w=>w.address===linked.address) : undefined
  const signer=useRef({signMessage,embedded})
  signer.current={signMessage,embedded}
  const token=useMemo(()=>postCredentials(user?.id,embedded?.address,getIdentityToken,getAccessToken,async message=>{
    const {signMessage,embedded}=signer.current
    if(!embedded)throw Error('Wallet disconnected.')
    return (await signMessage({wallet:embedded,message,options:{uiOptions:{showWalletUIs:true}}})).signature
  }),[user?.id,embedded?.address])
  if(!ready || closing) return <Gate status={closing?'Signing out…':'Checking session…'}/>
  if(!authenticated || !user) return <Gate login={()=>login()}/>
  const wallet=embedded ? solWallet(embedded.address,async transaction=>{
    const {signature}=await signAndSendTransaction({
      wallet:embedded,transaction,chain:'solana:devnet',
      options:{uiOptions:{showWalletUIs:true},sponsor:false,skipSimulation:false,optimisticBroadcast:false},
    })
    return signature
  }) : undefined
  async function signOut(){
    setClosing(true)
    try { await logout() } catch { window.alert('Sign out failed. Check your connection and try again.') }
    finally { setClosing(false) }
  }
  return <Shell token={token} key={user.id} email={user.email?.address??'BlockTok player'} wallet={wallet}
    logout={signOut} qr={address=><QRCodeSVG value={address} size={180} marginSize={4} level="M"/>}/>
}

class Boundary extends Component<{children:ReactNode}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){return this.state.failed?<Gate status="Connection unavailable. Reload to try again."/>:this.props.children}
}

createRoot(document.getElementById('root')!).render(<Boundary>
  <PrivyProvider appId={appId} config={{
    appearance:{theme:'dark',accentColor:'#FFCA29',logo:location.origin+'/blocktok.svg',walletChainType:'solana-only'},
    loginMethods:['email'],
    embeddedWallets:{solana:{createOnLogin:'all-users'}},
    solana:{rpcs:{'solana:devnet':{
      rpc:createSolanaRpc(endpoint),rpcSubscriptions:createSolanaRpcSubscriptions(endpoint.replace('https:','wss:')),
    }}},
  }}>
    <Account/>
  </PrivyProvider>
</Boundary>)
