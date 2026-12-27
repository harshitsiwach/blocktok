// Browsers may round Math.sin and friends differently in the last digit, and one digit is enough to send a replay down another path.
// These use only + - * / and square roots, which every engine computes identically, so the server gets the score the player saw.
const HALF = Math.PI / 2

function wave(a: number, turn: number): number {
  const q = Math.round(a / HALF), r = a - q * HALF, z = r * r
  if ((q + turn) & 1) return ((q + turn) & 2 ? -1 : 1) * (1 - z / 2 + z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 - z * 1.13596475577881948265e-11))))))
  return ((q + turn) & 2 ? -1 : 1) * (r + r * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10))))))
}
export const sin = (a: number) => wave(a, 0)
export const cos = (a: number) => wave(a, 1)

const bends = [3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.11111104054623557880e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2,
  6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2, -3.65315727442169155270e-2, 1.62858201153657823623e-2]
function arc(x: number): number {
  let base = 0
  if (x >= 2.4375) { base = HALF; x = -1 / x }
  else if (x >= 1.1875) { base = .9827937232473290679; x = (x - 1.5) / (1 + 1.5 * x) }
  else if (x >= .6875) { base = HALF / 2; x = (x - 1) / (x + 1) }
  else if (x >= .4375) { base = .4636476090008061162; x = (2 * x - 1) / (2 + x) }
  const z = x * x
  let s = 0
  for (let i = bends.length - 1; i >= 0; i--) s = bends[i] + z * s
  return base + (x - x * z * s)
}
export function atan2(y: number, x: number): number {
  if (!y) return x < 0 ? Math.PI : 0
  const a = x ? arc(Math.abs(y / x)) : HALF
  return (y < 0 ? -1 : 1) * (x < 0 ? Math.PI - a : a)
}
export const hypot = (x: number, y: number) => Math.sqrt(x * x + y * y)
