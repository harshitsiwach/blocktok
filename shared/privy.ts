export const appId='cmy0deknb00oc0fl4bcd33z2b'

export function postMessage(user:string,session:string,address:string){
  return new TextEncoder().encode([
    'Verify my wallet for BlockTok posts, games, likes and earnings.',
    'This does not authorize any transactions.',
    'Privy app '+appId,'Account '+user,'Session '+session,'Solana '+address,
  ].join('\n'))
}
