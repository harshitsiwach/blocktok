// Whether this machine can show the built scenes at all. It takes a real graphics card: one imitated by the processor would crawl.
let able: boolean | undefined
export const canBuild = () => able ??= (() => { const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); gl?.getExtension('WEBGL_lose_context')?.loseContext(); return !!gl })()
// A scene failed or turned out far too slow. Games that can also be painted flat are, for the rest of the visit.
export const giveUp = () => { able = false }
// The most milliseconds the cheapest picture may take before painting is the better choice.
export const PATIENCE = 18
