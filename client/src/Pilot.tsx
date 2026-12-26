import { useState, type FormEvent } from 'react'
import { ArrowRight, Check, CloudCheck, Eye, EyeOff, Globe2, KeyRound, LogOut, MonitorSmartphone, UserRoundPlus } from 'lucide-react'
import { MAX_BIO, MAX_NAME, MIN_PASSWORD, pilotColors, VALID_HANDLE, validName, type PilotAccount, type Player } from '../../shared/api.ts'
import { games, type GameId } from '../../shared/catalog.ts'
import { guestProgress } from '../../shared/progress.ts'
import { api } from './api.ts'
import { format, level, save, type OpenPanel, type Profile } from './profile.ts'
import './pilot.css'
import { Recovery } from './Network.tsx'

export function PilotBadge({ name, handle, color, label }: {
  name: string; handle?: string; color: number; label: string
}) {
  return <div className="pilot-badge">
    <img src="/pilot.svg" data-color={color} alt=""/>
    <div>
      <span className="eyebrow">{label}</span>
      <h3>{name}</h3>
      {handle ? <span className="pilot-handle">@{handle}</span> : <span className="pilot-handle">On this device</span>}
    </div>
  </div>
}

interface LoginProps {
  profile: Profile
  register: boolean
  signedIn: (player: PilotAccount) => void
}

export function Login({ profile, register, signedIn }: LoginProps) {
  const [create, setMode] = useState(register)
  const [handle, setHandle] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState('')
  const key = handle.toLowerCase().trim()
  const valid = VALID_HANDLE.test(key)
  const ready = valid && password.length >= MIN_PASSWORD && !busy
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready) return
    warn('')
    setBusy(true)
    try {
      const name = profile.name === 'Guest Pilot' ? key.slice(0,MAX_NAME) : profile.name
      const action = create ? 'register' : 'login'
      const account = await api<PilotAccount>(`account/${action}`, {
        handle: key, password, ...(create ? { name, progress: guestProgress(profile) } : {}),
      })
      if (create) save(profile,account.handle)
      signedIn(account)
    } catch (err) {
      warn(err instanceof Error && err.name === 'Error' ? err.message : 'Unable to reach the account server.')
      setBusy(false)
    }
  }
  return <>
    <div className="segment">
      {['Sign in','Create account'].map((label,i) => <button key={label} disabled={busy} aria-pressed={create === !!i}
        onClick={() => { setMode(!!i); warn(''); setPassword(''); setVisible(false) }}>{label}</button>)}
    </div>
    <form className="pilot-form" onSubmit={submit}>
      <div className="sync-copy">
        <MonitorSmartphone/>
        <p>{create ? 'Bring your progress, tickets, likes and games. Your guest comments and scores will show your public profile.'
          : 'Bring your saved pilot to this device. Your current guest save stays separate.'}</p>
      </div>
      <label htmlFor="handle">Player handle</label>
      <div className="pilot-input">
        <b>@</b>
        <input id="handle" name="username" value={handle} autoComplete="username" autoCapitalize="none"
          autoCorrect="off" spellCheck={false} required maxLength={16} placeholder="your_handle"
          onChange={e => setHandle(e.target.value.replace(/^@/,''))}/>
      </div>
      {(create || handle && !valid) && <p className="note">3-16 letters, digits or underscores. Start with a letter.</p>}
      <label htmlFor="password">Password</label>
      <div className="pilot-input">
        <input id="password" name="password" type={visible ? 'text' : 'password'} required minLength={MIN_PASSWORD}
          maxLength={128} autoComplete={create ? 'new-password' : 'current-password'} value={password}
          placeholder={`At least ${MIN_PASSWORD} characters`} onChange={e => setPassword(e.target.value)}/>
        <button type="button" aria-label={visible ? 'Hide password' : 'Show password'} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff/> : <Eye/>}
        </button>
      </div>
      {!!password && password.length < MIN_PASSWORD && <p className="note">Use at least {MIN_PASSWORD} characters.</p>}
      {create && <p className="note">Your handle, name, bio, verified records and listed games are public. Save your password and create a recovery code in Profile.</p>}
      {!window.isSecureContext && <p className="board-error">This LAN connection is not encrypted. Use HTTPS or localhost for real accounts.</p>}
      {error && <p className="board-error" role="alert">{error}</p>}
      <button className="primary" disabled={!ready}>{busy ? 'Please wait...' : create ? 'Create my account' : 'Sign me in'}<ArrowRight/></button>
    </form>
    <Recovery/>
  </>
}

interface EditorProps {
  profile: Profile
  player: Player | null
  game: GameId
  open: OpenPanel
  rename: (name: string) => void
  switchPlayer: (player: PilotAccount | null) => void
}

export function ProfileEditor({ profile: p, player, game, open, rename, switchPlayer }: EditorProps) {
  const [name, setName] = useState(p.name)
  const [bio, setBio] = useState(player?.bio ?? '')
  const [color, setColor] = useState(player?.color ?? 0)
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = validName(name)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    try {
      if (player) switchPlayer(await api<PilotAccount>('account/profile',{ name, bio, color }))
      rename(name.trim())
      open(null)
    } catch (err) { warn((err as Error).message); setBusy(false) }
  }
  async function logout() {
    setBusy(true)
    try {
      await api('account/logout',{})
      switchPlayer(null)
    } catch { warn('Unable to sign out. Reconnect and try again.'); setBusy(false) }
  }
  return <>
    <PilotBadge name={name.trim() || p.name} handle={player?.handle} color={color} label={`Level ${level(p.xp)} / ${format(p.xp)} XP`}/>
    {!player ? <>
      <p className="note">Create a free account to sync progress and follow creators. No wallet needed.</p>
      <div className="action-pair">
        <button className="secondary" onClick={() => open('auth','login')}><KeyRound/>Sign in</button>
        <button className="primary" onClick={() => open('auth','register')}><UserRoundPlus/>Create account</button>
      </div>
    </> : <div className="line profile-links">
      <span><CloudCheck/>Account save</span>
      <button onClick={() => open('player',player.handle)}><Globe2/>Public profile</button>
    </div>}
    <div className="pilot-stats">
      <span><b>{format(p.runs)}</b>Runs</span>
      <span><b>{format(p.wins)}</b>Cleared</span>
      <span><b>{format(p.bests[game])}</b>{games[game].name} best</span>
    </div>
    <form className="pilot-form" onSubmit={submit}>
      <label htmlFor="callsign">Pilot name</label>
      <input id="callsign" autoComplete="off" maxLength={MAX_NAME} value={name} onChange={e => setName(e.target.value)}/>
      {!valid && <p className="note">Start with a letter or number. Spaces, - and _ are OK.</p>}
      {player && <>
        <label htmlFor="pilot-bio">Public bio</label>
        <textarea id="pilot-bio" maxLength={MAX_BIO} value={bio} rows={2} placeholder="What do you play or build?"
          onChange={e => setBio(e.target.value)}/>
        <div className="line suit-palette">
          <span>Pilot colors</span>
          <div>{pilotColors.map((label,i) => <button type="button" key={label} aria-label={label} title={label}
            aria-pressed={i === color} onClick={() => setColor(i)}>
            <img src="/pilot.svg" alt="" data-color={i}/>{color === i && <Check/>}
          </button>)}</div>
        </div>
      </>}
      {error && <p role="alert" className="board-error">{error}</p>}
      <button className="primary" disabled={!valid || busy}>Save profile</button>
    </form>
    {player && <button className="text-action" disabled={busy} onClick={logout}><LogOut/>Sign out</button>}
  </>
}
