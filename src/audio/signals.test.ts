import { describe, expect, it } from 'vitest'
import { generateSignal, SIGNALS } from './signals'

describe('test signals', () => {
  it.each(SIGNALS.map((s) => s.value))('%s is a loop of sound inside [−1, 1]', (kind) => {
    const s = generateSignal(kind, 48000)
    expect(s.length).toBeGreaterThanOrEqual(48000)
    let peak = 0
    for (const v of s) peak = Math.max(peak, Math.abs(v))
    expect(peak).toBeGreaterThan(0.1)
    expect(peak).toBeLessThanOrEqual(0.95 + 1e-6)
  })

  it('is the same every time', () => {
    expect(generateSignal('bursts', 8000)).toEqual(generateSignal('bursts', 8000))
  })
})
