import { describe, expect, it } from 'vitest'
import { BAND_CENTRES } from '../acoustics/bands'
import { crossovers, sumBands } from './filters'

const sr = 48000
const impulseBands = (gains: number[], n = sr) => gains.map((g) => {
  const b = new Float32Array(n)
  b[100] = g
  return b
})
const energy = (b: Float32Array) => b.reduce((e, v) => e + v * v, 0)
/** Level of a sine through the summed filter bank, dB. */
function sineGain(gains: number[], f: number): number {
  const n = sr / 2
  const bands = gains.map((g) => Float32Array.from({ length: n }, (_, i) => g * Math.sin((2 * Math.PI * f * i) / sr)))
  const out = sumBands(bands, sr)
  const tail = out.slice(n / 2)
  return 10 * Math.log10(energy(tail) / (tail.length / 2))
}

describe('octave filter bank', () => {
  it('crossovers sit between the band centres', () => {
    const xs = crossovers()
    expect(xs).toHaveLength(BAND_CENTRES.length - 1)
    expect(xs[3]).toBeCloseTo(Math.sqrt(1000 * 2000), 6)
  })

  it('equal gains give back the same energy (the sum is an all-pass)', () => {
    const out = sumBands(impulseBands([1, 1, 1, 1, 1, 1, 1]), sr)
    expect(energy(out)).toBeCloseTo(1, 3)
  })

  it('equal gains are flat at every frequency, including the crossovers', () => {
    for (const f of [100, 177, 700, 1414, 5657, 10000]) expect(Math.abs(sineGain([1, 1, 1, 1, 1, 1, 1], f))).toBeLessThan(0.1)
  })

  it('turning down the top band takes out the treble and leaves the mids', () => {
    const g = [1, 1, 1, 1, 1, 1, 0.1]
    expect(sineGain(g, 1000)).toBeGreaterThan(-0.5)
    expect(sineGain(g, 12000)).toBeLessThan(-15)
  })
})
