import { W, H, HALF, AREA, clamp, mix, fullIndex, halfIndex, palettes, rgb, random } from './paper.js'
import { layersOf, regions } from './sheet.js'

const colors = palettes.map((p) => p.colors.map(rgb))
const inkNoise = new Float32Array(AREA)
const fiber = random(15796)
for (let i = 0; i < AREA; i++) inkNoise[i] = fiber() + fiber() - 1

function pigmentColor(ink, palette) {
  const lut = colors[palette]
  if (typeof ink === 'number') return lut[ink % lut.length]
  const source = rgb(ink)
  if (palettes[palette].method !== 'ink') return source

  // Palettes keyed to the eight wells use the closest original ink for a custom color.
  const [r, g, b] = source
  let nearest = 0,
    best = Infinity
  for (const [i, [red, green, blue]] of colors[0].entries()) {
    const distance = (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2
    if (distance < best) {
      nearest = i
      best = distance
    }
  }
  return lut[nearest]
}

// Optical density and the color it absorbs are kept separate from moisture.
// A palette change can shade the same pigments without moving their boundaries.
export function compose(sheet, palette) {
  const p = palettes[palette],
    lut = colors[palette]
  const mass = new Float32Array(AREA)
  const red = new Float32Array(AREA),
    green = new Float32Array(AREA),
    blue = new Float32Array(AREA)
  const end = new Float64Array(AREA),
    span = new Float32Array(AREA),
    gloss = new Uint8Array(AREA)
  const wet = []
  for (const layer of layersOf(sheet)) {
    const [r, g, b] = pigmentColor(layer.ink, palette)
    function add(i, k, m) {
      red[i] += r * m
      green[i] += g * m
      blue[i] += b * m
      mass[i] += m
      if (layer.deadline > 0 && layer.until[k] > end[i]) {
        if (!end[i]) wet.push(i)
        end[i] = layer.until[k]
        span[i] = layer.life[k]
        gloss[i] = layer.glint ? layer.glint[k] : clamp(4 + 7 * m + inkNoise[i] * 21, 1, 54)
      }
    }
    for (let k = 0; k < layer.len; k++) {
      const m = layer.amount[k]
      if (m <= 0) continue
      const index = layer.indices[k]
      if (layer.folded) {
        const right = fullIndex(index)
        add(right, k, m)
        add(right - 1 - 2 * (index % HALF), k, m)
      } else add(index, k, m)
    }
  }
  const region = p.method === 'shape' ? regions(mass) : null
  const ink = new Uint8ClampedArray(AREA * 4)
  for (let i = 0; i < AREA; i++) {
    const d = mass[i]
    if (!d) continue
    let r, g, b
    if (p.method === 'mono') {
      r = g = b = 21
    } else if (region) {
      const shape = region[halfIndex(i % W, (i / W) | 0)]
      ;[r, g, b] = lut[(Math.imul(shape, 73) >>> 0) % lut.length]
    } else if (p.method === 'density') {
      const f = clamp((d - 0.12) * 1.78, 0, lut.length - 1.001),
        lo = lut[f | 0],
        hi = lut[(f | 0) + 1]
      r = mix(lo[0], hi[0], f % 1)
      g = mix(lo[1], hi[1], f % 1)
      b = mix(lo[2], hi[2], f % 1)
    } else {
      r = red[i] / d
      g = green[i] / d
      b = blue[i] / d
    }
    const stain = 1 - Math.exp(-1.56 * d)
    const dark = 1 / (1 + (0.23 - 0.17 * clamp((r - 100) / 115)) * Math.max(0, d - 0.78))
    ink[4 * i] = r * dark * stain
    ink[4 * i + 1] = g * dark * stain
    ink[4 * i + 2] = b * dark * stain
    ink[4 * i + 3] = stain * 255
  }
  return { ink, end, span, gloss, wet, deadline: sheet.deadline, mono: p.method === 'mono' }
}

export function sheen(s, t) {
  const rgba = new Uint8ClampedArray(AREA * 4)
  for (const i of s.wet) {
    if (s.end[i] <= t) continue
    rgba[4 * i] = s.mono ? 255 : 248
    rgba[4 * i + 1] = s.mono ? 255 : 250
    rgba[4 * i + 2] = 255
    rgba[4 * i + 3] = s.gloss[i] * Math.sqrt(clamp((s.end[i] - t) / s.span[i]))
  }
  return rgba
}

// Higher resolutions sample the same plate. Add fiber-scale variation at the
// destination resolution, never generate a new impression for an export.
export function render(s, scale = 1, time = null) {
  const width = W * scale,
    height = H * scale
  const pixels = new Uint8ClampedArray(width * height * 4)
  const seed = random(92107),
    pigment = s.ink
  const paper = s.mono ? [253, 253, 253] : [253, 251, 244]
  const creases = new Float32Array(width)
  for (let x = 0; x < width; x++) {
    const offset = (x + 0.5) / scale - HALF
    creases[x] =
      (offset < 0 ? -1 : 1) *
      (8 * Math.exp(-Math.abs(offset) * 0.34) + 3 * Math.exp(-Math.abs(offset) * 0.072))
  }
  const shine = time === null ? null : sheen(s, time)
  for (let y = 0, q = 0; y < height; y++) {
    const ys = (y + 0.5) / scale - 0.5
    for (let x = 0; x < width; x++, q += 4) {
      const grain = seed() + seed() + seed() - 1.5
      const xs = (x + 0.5) / scale - 0.5
      const src = ((y / scale) | 0) * W + ((x / scale) | 0)
      const tooth = grain * 5 + inkNoise[src] * 4
      const base = tooth + creases[x]
      let r, g, b, alpha
      if (scale === 1) {
        r = pigment[q]
        g = pigment[q + 1]
        b = pigment[q + 2]
        alpha = pigment[q + 3]
      } else {
        const px = clamp(xs + grain * 0.38, 0, W - 1.001),
          py = clamp(ys + (seed() - 0.5) * 0.66, 0, H - 1.001)
        const w = px % 1,
          v = py % 1,
          k = ((py | 0) * W + (px | 0)) * 4
        const a1 = (1 - v) * (1 - w),
          a2 = (1 - v) * w,
          a3 = v * (1 - w),
          a4 = v * w
        const j = k + 4 * W
        r = pigment[k] * a1 + pigment[k + 4] * a2 + pigment[j] * a3 + pigment[j + 4] * a4
        g = pigment[k + 1] * a1 + pigment[k + 5] * a2 + pigment[j + 1] * a3 + pigment[j + 5] * a4
        b = pigment[k + 2] * a1 + pigment[k + 6] * a2 + pigment[j + 2] * a3 + pigment[j + 6] * a4
        alpha = pigment[k + 3] * a1 + pigment[k + 7] * a2 + pigment[j + 3] * a3 + pigment[j + 7] * a4
      }
      const a = alpha / 255,
        white = 1 - a
      const pulp = base * (1 - 0.72 * a) + tooth * a * (1 + 5 * white)
      const reflect = shine ? shine[src * 4 + 3] / 255 : 0
      pixels[q] = mix(r + white * paper[0] + pulp, s.mono ? 255 : 248, reflect)
      pixels[q + 1] = mix(g + white * paper[1] + pulp, s.mono ? 255 : 250, reflect)
      pixels[q + 2] = mix(b + white * paper[2] + pulp, 255, reflect)
      pixels[q + 3] = 255
    }
  }
  return pixels
}
