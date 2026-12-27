import { createRoot } from 'react-dom/client'
import { SessionHost } from './session.tsx'
import { Shell } from './Shell.tsx'

createRoot(document.getElementById('root')!).render(<SessionHost>{session => <Shell session={session}/>}</SessionHost>)
