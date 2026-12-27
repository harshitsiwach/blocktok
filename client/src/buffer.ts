import { Buffer } from 'buffer/'

// Privy's Solana signing and @solana/web3.js expect Node's Buffer. Import this before either of them.
Object.assign(globalThis, { Buffer: (globalThis as { Buffer?: unknown }).Buffer ?? Buffer })
