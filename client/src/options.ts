import { useState } from 'react'

export function preference(key:string) {
  try { return localStorage.getItem('blocktok:'+key)==='yes' } catch {return false}
}
export function setPreference(key:string,on:boolean) {
  try {localStorage.setItem('blocktok:'+key,on?'yes':'no')} catch { /* session only */ }
}
export function usePreference(key:string) {
  const [on,set]=useState(()=>preference(key))
  return [on,()=>{
    setPreference(key,!on)
    set(!on)
  }] as const
}

interface InstallEvent extends Event { prompt():Promise<void> }
let install:InstallEvent|undefined
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();install=e as InstallEvent})
export async function installApp() {
  if (!install) return false
  await install.prompt()
  install=undefined
  return true
}
// Authenticated sessions do not use the old guest service worker.
