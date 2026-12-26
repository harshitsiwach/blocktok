import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  root:'client',
  resolve:{dedupe:['react','react-dom']},
  plugins:[{
    name:'missing-privy',
    transformIndexHtml:{
      order:'pre',
      handler(html){
        if(existsSync(resolve('client/privy/node_modules/@privy-io/react-auth/package.json'))) return html
        console.warn('Privy SDK unavailable. Login stays locked. Run npm run install:privy and restart.')
        return html.replace('/privy/index.tsx','/src/locked.tsx')
      },
    },
  }],
  server:{fs:{allow:['client','shared','node_modules'].map(path=>resolve(path))}},
  build:{
    target:'es2022',
    outDir:'../dist',
    emptyOutDir:true,
    license:{fileName:'third-party-licenses.md'},
  },
})
