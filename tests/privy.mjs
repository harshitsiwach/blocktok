// Runs the app with the real Privy SDK while standing in for Privy's servers, so its real windows can be seen and clicked.
// Sessions are signed with a key made here and checked by the app's own identity code. Nothing in this file ships.
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto'
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { identity, personOf, proven, signedIn } from '../server/identity.ts'
import { appId } from '../shared/privy.ts'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' }), keys = async () => [{ kid: 'test', key: publicKey }]
export const authenticate = (token, _keys, proof) => identity(token, keys, proof)
export const session = token => signedIn(token, keys)
export const prove = (token, _keys, proof) => proven(token, keys, proof)
export const person = token => personOf(token, keys)
export const access = { authenticate, session, prove, person }

const pack = value => Buffer.from(JSON.stringify(value)).toString('base64url')
function jwt(sub, sid) {
  const now = Math.floor(Date.now() / 1000), body = `${pack({ alg: 'ES256', typ: 'JWT', kid: 'test' })}.${pack({ sid, iss: 'privy.io', iat: now - 5, aud: appId, sub, exp: now + 3600 })}`
  return `${body}.${sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
}

// The public settings of the BlockTok app as Privy serves them.
const settings = {
  id: appId, name: 'BlockTok', legal_name: null, logo_url: null, icon_url: null, terms_and_conditions_url: null, privacy_policy_url: null, require_users_accept_terms: null, theme: 'System', accent_color: null,
  show_wallet_login_first: false, allowed_domains: [], allowed_native_app_ids: [], allowed_native_app_url_schemes: [], wallet_auth: true, email_auth: true, sms_auth: false, guest_auth: false, solana_wallet_auth: false,
  external_wallets_for_signup_enabled: true, telegram_auth: false, telegram_seamless_auth_enabled: false, disable_plus_emails: false, merge_accounts_by_email: true, farcaster_auth: false, passkey_auth: false,
  passkeys_for_signup_enabled: false, custom_jwt_auth: false, allowlist_enabled: false, allowlist_config: { error_title: null, error_detail: null, cta_text: null, cta_link: null }, custom_oauth_providers: [], custom_api_url: null,
  embedded_wallet_config: { create_on_login: 'off', ethereum: { create_on_login: 'off' }, solana: { create_on_login: 'off' }, user_owned_recovery_options: ['user-passcode'], require_user_password_on_create: false, require_user_owned_recovery_on_create: false, mode: 'user-controlled-server-wallets-only' },
  enforce_wallet_uis: true, legacy_wallet_ui_config: false, fiat_on_ramp_enabled: false, captcha_enabled: false, enabled_captcha_provider: null, twitter_oauth_on_mobile_enabled: true, mfa_methods: [], max_linked_wallets_per_user: null,
  farcaster_link_wallets_enabled: false, whatsapp_enabled: false, smart_wallet_config: { enabled: false }, data_classification: 'public',
  ...Object.fromEntries(['google', 'twitter', 'discord', 'github', 'tiktok', 'line', 'twitch', 'linkedin', 'apple', 'spotify', 'instagram', 'telegram'].map(name => [`${name}_oauth`, false])),
}
const vault = `<!doctype html><script>addEventListener('message', async e => {
  if (!e.data?.event?.startsWith('privy:')) return
  parent.postMessage({ event: e.data.event, id: e.data.id, data: await window.vault(e.data.event) }, '*')
})</script>`

// A wallet from outside, installed the way Phantom and the others announce themselves. It signs for real and, like Phantom, adds a safety
// step of its own to every transaction before signing.
export async function installWallet(context, { wallet = Keypair.generate(), name = 'Phantom', guard = true } = {}) {
  const asked = { messages: 0, transactions: 0 }, part = bytes => Buffer.from(bytes).toString('base64url'), key = createPrivateKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', d: part(wallet.secretKey.slice(0, 32)), x: part(wallet.publicKey.toBytes()) } })
  await context.exposeBinding('outsideWallet', (_source, kind, data) => {
    if (kind === 'message') { asked.messages++; return sign(null, Buffer.from(data, 'base64'), key).toString('base64') }
    asked.transactions++
    const parts = TransactionMessage.decompile(VersionedTransaction.deserialize(Buffer.from(data, 'base64')).message)
    if (guard) parts.instructions.push(new TransactionInstruction({ programId: new PublicKey('L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'), keys: [{ pubkey: wallet.publicKey, isSigner: false, isWritable: false }], data: Buffer.from([0]) }))
    const tx = new VersionedTransaction(parts.compileToV0Message())
    tx.sign([wallet])
    return Buffer.from(tx.serialize()).toString('base64')
  })
  await context.addInitScript(({ address, bytes, name }) => {
    const to64 = b => btoa(String.fromCharCode(...b)), from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), chains = ['solana:devnet', 'solana:mainnet'], heard = new Set()
    const account = { address, publicKey: new Uint8Array(bytes), chains, features: ['solana:signMessage', 'solana:signTransaction', 'solana:signAndSendTransaction'], label: name }
    const each = run => async (...inputs) => Promise.all(inputs.map(run)), wallet = {
      version: '1.0.0', name, icon: 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" rx="2" fill="#ab9ff2"/></svg>'), chains, accounts: [],
      features: {
        'standard:connect': { version: '1.0.0', connect: async () => { wallet.accounts = [account]; heard.forEach(run => run({ accounts: wallet.accounts })); return { accounts: wallet.accounts } } },
        'standard:disconnect': { version: '1.0.0', disconnect: async () => { wallet.accounts = []; heard.forEach(run => run({ accounts: [] })) } },
        'standard:events': { version: '1.0.0', on: (_event, run) => { heard.add(run); return () => heard.delete(run) } },
        'solana:signMessage': { version: '1.0.0', signMessage: each(async ({ message }) => ({ signedMessage: message, signature: from64(await outsideWallet('message', to64(message))) })) },
        'solana:signTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signTransaction: each(async ({ transaction }) => ({ signedTransaction: from64(await outsideWallet('transaction', to64(transaction))) })) },
        'solana:signAndSendTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signAndSendTransaction: async () => { throw Error('Not used here') } },
      },
    }
    const announce = ({ register }) => register(wallet)
    window.addEventListener('wallet-standard:app-ready', e => announce(e.detail))
    window.dispatchEvent(Object.assign(new Event('wallet-standard:register-wallet'), { detail: announce }))
  }, { address: wallet.publicKey.toBase58(), bytes: [...wallet.publicKey.toBytes()], name })
  return { wallet, address: wallet.publicKey.toBase58(), asked }
}

// Signs a browser in as one person. `solana` answers the network calls their browser makes.
export async function signIn(context, { name, solana, wallet = Keypair.generate() }) {
  const did = `did:privy:${name}`, address = wallet.publicKey.toBase58(), token = jwt(did, `session-${name}`), at = 1700000000, times = { verified_at: at, first_verified_at: at, latest_verified_at: at }
  const user = {
    id: did, created_at: at, has_accepted_terms: true, is_guest: false, mfa_methods: [], linked_accounts: [
      { type: 'email', address: `${name}@example.test`, ...times },
      { type: 'wallet', address, public_key: address, chain_type: 'solana', wallet_client: 'privy', wallet_client_type: 'privy', connector_type: 'embedded', recovery_method: 'privy-v2', wallet_index: 0, id: `wallet-${name}`, imported: false, delegated: false, ...times },
    ],
  }
  const part = bytes => Buffer.from(bytes).toString('base64url'), key = createPrivateKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', d: part(wallet.secretKey.slice(0, 32)), x: part(wallet.publicKey.toBytes()) } })
  const asked = { messages: 0, transactions: 0 }
  await context.addInitScript(t => { for (const name of ['token', 'pat']) localStorage.setItem(`privy:${name}`, JSON.stringify(t)); localStorage.setItem('privy:refresh_token', JSON.stringify('refresh')) }, token)
  await context.exposeBinding('vault', (_source, event) => event === 'privy:user-signer:sign' ? { signature: Buffer.alloc(64, 1).toString('base64') } : { address, entropyId: address })
  // Privy waits for the network to say a transfer arrived.
  await context.routeWebSocket(/api\.devnet\.solana\.com/, socket => socket.onMessage(text => {
    const { id, method } = JSON.parse(text), say = body => socket.send(JSON.stringify({ jsonrpc: '2.0', ...body }))
    say({ id, result: 1 })
    if (method === 'signatureSubscribe') setTimeout(() => say({ method: 'signatureNotification', params: { subscription: 1, result: { context: { slot: 2 }, value: { err: null } } } }), 50)
  }))
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), async route => {
    const request = route.request(), url = new URL(request.url()), origin = request.headers().origin ?? '*'
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*', 'access-control-allow-methods': '*' }
    const json = body => route.fulfill({ headers, json: body })
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (url.hostname === 'api.devnet.solana.com') { const { id, method } = request.postDataJSON(); return json({ jsonrpc: '2.0', id, result: solana(method) }) }
    if (url.hostname !== 'auth.privy.io') return route.abort()
    if (url.pathname.includes('/embedded-wallets')) return route.fulfill({ contentType: 'text/html', body: vault })
    if (url.pathname === '/api/v1/sessions') return json({ user, token, privy_access_token: token, refresh_token: 'refresh', session_update_action: 'set' })
    if (url.pathname === '/api/v1/users/me') return json({ user, ...user })
    if (url.pathname.endsWith(`/apps/${appId}`)) return json(settings)
    if (url.pathname.endsWith('/rpc')) {
      const { method, params } = request.postDataJSON()
      if (method === 'signMessage') { asked.messages++; return json({ method, data: { signature: sign(null, Buffer.from(params.message, 'base64'), key).toString('base64'), encoding: 'base64' } }) }
      asked.transactions++
      const tx = VersionedTransaction.deserialize(Buffer.from(params.transaction, 'base64'))
      tx.sign([wallet])
      return json({ method, data: { signed_transaction: Buffer.from(tx.serialize()).toString('base64'), encoding: 'base64' } })
    }
    return json({})
  })
  return { address, asked }
}
