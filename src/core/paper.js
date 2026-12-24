// Coordinates never depend on the screen. Time in a study is measured in seconds.
export const W = 1200,
  H = 800,
  HALF = W / 2,
  AREA = W * H,
  N = AREA / 2
export const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v))
export const mix = (a, b, t) => a + (b - a) * t
export const mirror = (x) => Math.abs(x - HALF)
export const halfIndex = (x, y) => y * HALF + (x < HALF ? HALF - 1 - x : x - HALF)
export const fullIndex = (i) => i + (Math.floor(i / HALF) + 1) * HALF

export function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const inks = [
  ['Carbon', '#201e23'],
  ['Carmine', '#d92345'],
  ['Marigold', '#f69918'],
  ['Sap green', '#657e35'],
  ['Peacock', '#0b666f'],
  ['Ultramarine', '#234799'],
  ['Mulberry', '#81366b'],
  ['Burnt sienna', '#994328'],
]
export const palettes = [
  { name: 'Original inks', method: 'original', colors: inks.map((i) => i[1]) },
  { name: 'Black & white', method: 'mono', colors: ['#d7d6d5', '#908e8d', '#555455', '#18181a'] },
  { name: 'Tidal pool', method: 'density', colors: ['#eca32a', '#1dada1', '#0d6173', '#15264c'] },
  { name: 'Embers', method: 'density', colors: ['#f4ab1d', '#e64c22', '#b61846', '#371635'] },
  { name: 'Wild iris', method: 'density', colors: ['#e79284', '#b96aab', '#5b438a', '#20173c'] },
  {
    name: 'Botanical',
    method: 'shape',
    colors: ['#4e7636', '#e49c37', '#c5493b', '#135950', '#802854'],
  },
  { name: 'Confetti', method: 'shape', colors: ['#ec5275', '#3a54b8', '#178ca0', '#ef792b', '#bf2b52'] },
  {
    name: 'Night garden',
    method: 'ink',
    colors: ['#221d48', '#5063ab', '#b84788', '#447c91', '#62358a', '#d5275c', '#b3864f', '#2c3a53'],
  },
  {
    name: 'Earth pigments',
    method: 'ink',
    colors: ['#382929', '#b94727', '#ce8026', '#747637', '#31534c', '#863637', '#865641', '#ad6531'],
  },
]
export const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
export const inkColor = (ink) => (typeof ink === 'string' ? ink : inks[ink][1])

export function normalizeHex(value) {
  if (typeof value !== 'string') return null
  const match = /^#?([a-f0-9]{3}|[a-f0-9]{6})$/i.exec(value.trim())
  if (!match) return null
  const code = match[1].toLowerCase()
  return '#' + (code.length === 3 ? code.replace(/./g, '$&$&') : code)
}

// Re-sample the gesture by distance so fast swipes and sparse pointer events
// leave a continuous thread. Drop area, including the satellites, is fixed.
export const VOLUME = 36 ** 2
// A bead's area grows with radius squared. Along a continuous trail only
// the strip since the previous sample adds volume, so it grows linearly.
export const markVolume = (m) => (m.thread ? Math.min(m.r * m.r, 1.45 * m.r) : m.r * m.r)

function doseScale(marks) {
  let scale = 1
  for (let pass = 0; pass < 8; pass++) {
    let disks = 0,
      strips = 0
    for (const m of marks) {
      if (m.thread && scale * m.r > 1.45) strips += 1.45 * m.r
      else disks += m.r * m.r
    }
    const next = strips
      ? (2 * VOLUME) / (strips + Math.sqrt(strips * strips + 4 * disks * VOLUME))
      : Math.sqrt(VOLUME / disks)
    if (!strips || Math.abs(next - scale) < 1e-10) return next
    scale = next
  }
  return scale
}

export function deposits(action) {
  const { x, y, t, seed, path } = action
  const rand = random(seed)
  const marks = []
  const add = (x, y, r, t, thread = false) => marks.push({ x, y, r, t, thread })
  const place = (cx, cy, r, t, amount, major) => {
    add(cx, cy, r, t)
    const main = rand() * 6.283
    for (let j = 0; j < amount; j++) {
      const a = main + (j < 3 ? rand() * 0.7 : rand() * 6.28)
      const s = j < 2 ? 0.17 + rand() * 0.135 : 0.024 + 0.17 * rand() ** 3
      const d = r * (1.05 + s + rand() ** 0.79 * (major ? 3.4 : 2.3))
      add(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * s, t)
    }
  }
  if (!path?.length) {
    place(x, y, 34, t, 10 + Math.floor(rand() * 11), true)
  } else {
    let px = x,
      py = y,
      pt = t,
      fuel = 1,
      untilFleck = 16,
      running = 0
    place(x, y, 17, t, 6, false)
    for (const [qx, qy, dt] of path) {
      const dx = qx - px,
        dy = qy - py,
        length = Math.hypot(dx, dy)
      const duration = Math.max(0.001, t + dt - pt)
      const factor = clamp(0.74 + (0.36 * length) / (duration * 530), 0.77, 1.4)
      if (duration > 0.13 && fuel > 0.05) {
        const take = Math.min(fuel, 0.17 * duration)
        add(px, py, Math.sqrt(take) * 31, pt)
        fuel -= take
      }
      const step = 2.2
      const n = Math.max(1, Math.ceil(length / step))
      for (let j = 1; j <= n && fuel > 0; j++) {
        const u = j / n,
          cx = px + dx * u,
          cy = py + dy * u,
          ct = pt + duration * u
        const r = (1 + 9.8 * fuel ** 1.65) / factor
        const ds = length / n
        fuel -= ds / (410 * factor)
        running += ds
        if (fuel > 0.23 || Math.sin(running * 0.24) + rand() * 0.8 > 1 - fuel * 3) {
          add(cx, cy, r * (0.89 + rand() * 0.22), ct, true)
        }
        if ((untilFleck -= ds) < 0) {
          const a = rand() * 6.28,
            d = rand() * 17 + 1.3 * r
          add(cx + d * Math.sin(a), cy + d * Math.cos(a), r * (0.12 + 0.42 * rand()), ct)
          untilFleck = 7 + rand() * 24
        }
      }
      if (fuel <= 0) break
      px = qx
      py = qy
      pt += duration
    }
    if (fuel > 0.012) place(px, py, Math.sqrt(fuel) * 28, pt, Math.ceil(fuel * 4), false)
  }
  // Overlapping dabs along a string represent one continuous amount of liquid.
  const scale = doseScale(marks)
  for (const m of marks) {
    m.r *= scale
    m.life = clamp(25 + 335 * (m.r / 33) ** 1.24, 30, 380)
  }
  return marks
}
