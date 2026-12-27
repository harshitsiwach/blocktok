const pause = (ms: number) => new Promise(done => setTimeout(done, ms))
let line: Promise<unknown> = Promise.resolve()

// Privy answers before its window has finished fading out, and opening the next window during the fade crashes both.
async function clear() {
  for (let i = 0; i < 40 && document.getElementById('privy-modal-content'); i++) await pause(50)
  await pause(60)
}

// Privy also draws its window inside the page, where an open modal dialog of ours would sit on top and block every click.
// So: one window at a time, with our dialogs out of the way until it is done.
export function aside<T>(run: () => Promise<T>): Promise<T> {
  const turn = line.then(async () => {
    await clear()
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog:modal')]
    if (document.pointerLockElement) document.exitPointerLock()
    open.forEach(dialog => dialog.close())
    try { return await run() } finally { open.forEach(dialog => { if (dialog.isConnected && !dialog.open) dialog.showModal() }) }
  })
  line = turn.catch(() => {})
  return turn
}
