import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'client',
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [{
    name: 'sign-in',
    enforce: 'pre',
    resolveId(id) {
      if (id !== 'virtual:sign-in') return
      if (existsSync(resolve('client/privy/node_modules/@privy-io/react-auth/package.json'))) return resolve('client/privy/Session.tsx')
      console.warn('Privy SDK unavailable. Nobody can sign in. Run npm run install:privy and restart.')
      return resolve('client/src/locked.tsx')
    },
  }],
  server: { fs: { allow: ['client', 'shared', 'node_modules'].map(path => resolve(path)) } },
  optimizeDeps: { entries: ['index.html', 'play.html', 'privy/Session.tsx'] },
  build: {
    target: 'es2022',
    outDir: '../dist',
    emptyOutDir: true,
    license: { fileName: 'third-party-licenses.md' },
    rollupOptions: { input: { index: resolve('client/index.html'), play: resolve('client/play.html') } },
  },
})
