/**
 * An octave-band filter bank for the listening demo. Pure.
 *
 * Seven bands split by 4th-order Linkwitz–Riley crossovers half-way (in
 * octaves) between the band centres. In a crossover tree the bands only add
 * back to the original if each band also gets the all-pass of every later
 * crossover; with that, the sum of all bands is an all-pass filter: the same
 * energy and level at every frequency, only a little phase shift. So equal
 * band gains give back the original sound, and unequal ones act as an EQ.
 */
import { BAND_CENTRES } from '../acoustics/bands'

interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

/** RBJ cookbook biquads (bilinear transform), Q = 1/√2 (Butterworth). */
function design(kind: 'lp' | 'hp' | 'ap', f: number, sampleRate: number): Biquad {
  const w = (2 * Math.PI * f) / sampleRate
  const cos = Math.cos(w)
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2)
  const a0 = 1 + alpha
  let b: [number, number, number]
  if (kind === 'lp') b = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2]
  else if (kind === 'hp') b = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2]
  else b = [1 - alpha, -2 * cos, 1 + alpha]
  return { b0: b[0] / a0, b1: b[1] / a0, b2: b[2] / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 }
}

function run(buf: Float32Array, q: Biquad): void {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < buf.length; i++) {
    const x = buf[i]
    const y = q.b0 * x + q.b1 * x1 + q.b2 * x2 - q.a1 * y1 - q.a2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = y
    buf[i] = y
  }
}

/** Crossover frequencies: geometric means of neighbouring band centres. */
export function crossovers(): number[] {
  return BAND_CENTRES.slice(1).map((f, i) => Math.sqrt(f * BAND_CENTRES[i]))
}

/** The biquads for one band of the tree (two per LR4 low/high pass, one all-pass per later crossover). */
function bandChain(band: number, sampleRate: number): Biquad[] {
  const xs = crossovers()
  const chain: Biquad[] = []
  for (let j = 0; j < band; j++) chain.push(design('hp', xs[j], sampleRate), design('hp', xs[j], sampleRate))
  if (band < xs.length) chain.push(design('lp', xs[band], sampleRate), design('lp', xs[band], sampleRate))
  for (let j = band + 1; j < xs.length; j++) chain.push(design('ap', xs[j], sampleRate))
  return chain
}

/** Filter each band's buffer to its band (in place) and return their sum. */
export function sumBands(bands: readonly Float32Array[], sampleRate: number): Float32Array {
  const out = new Float32Array(bands[0].length)
  bands.forEach((buf, b) => {
    for (const q of bandChain(b, sampleRate)) run(buf, q)
    for (let i = 0; i < out.length; i++) out[i] += buf[i]
  })
  return out
}
