import { useEffect } from 'react'
import type { Backstage } from './session.tsx'

// Used when the sign-in packages are not installed. Games and the maker still work.
export function PrivySession({ asked, report }: Backstage) {
  useEffect(() => report({ state: 'guest', trouble: asked ? 'Sign-in is not installed on this server. Run npm run install:privy and restart.' : '' }), [asked])
  return null
}
