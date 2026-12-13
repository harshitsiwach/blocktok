import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'client',
  server: {
    fs: {
      allow: ['client', 'shared', 'node_modules'].map(path => resolve(path)),
    },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    license: { fileName: 'third-party-licenses.md' },
    rollupOptions: {
      output: { manualChunks: { three: ['three'] } },
    },
  },
})
