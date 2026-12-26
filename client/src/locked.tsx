import { createRoot } from 'react-dom/client'
import { Gate } from './Shell.tsx'

createRoot(document.getElementById('root')!).render(<Gate status="Privy sign-in is unavailable. Install the wallet dependencies and restart BlockTok."/>)

