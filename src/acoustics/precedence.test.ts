import { describe, expect, it } from 'vitest'
import { echoWindowMs, haasAllowanceDb, lagNeededMs, pairVerdict } from './precedence'
import { handCase, tolerance, within } from './testData'

const expectWithin = (actual: number, expected: number, tol: number) =>
  expect(within(actual, expected, tol), `expected ${expected} ± ${tol}, got ${actual}`).toBe(true)

describe('Haas allowance', () => {
  it.each(['haas-allowance-speech', 'haas-allowance-transient'])('matches %s', (id) => {
    const c = handCase(id)
    expectWithin(haasAllowanceDb(c.inputs.lagMs, c.inputs.windowMs, c.inputs.maxDb), c.expected.allowanceDb, tolerance.db)
  })

  it('is flat at the maximum from a third of the window to the window', () => {
    expect(haasAllowanceDb(10, 30, 10)).toBe(10)
    expect(haasAllowanceDb(30, 30, 10)).toBe(10)
  })

  it('allows nothing for a lag that is not later or is past the window', () => {
    expect(haasAllowanceDb(0, 30, 10)).toBe(-Infinity)
    expect(haasAllowanceDb(31, 30, 10)).toBe(-Infinity)
  })

  it('lagNeededMs is the inverse of the rising part', () => {
    const t = lagNeededMs(4, 30, 10)!
    expect(haasAllowanceDb(t, 30, 10)).toBeCloseTo(4, 9)
    expect(lagNeededMs(-3, 30, 10)).toBe(0)
    expect(lagNeededMs(11, 30, 10)).toBeUndefined()
  })
})

describe('echo window', () => {
  const base = { precedenceWindowMs: 30, transientWindowMs: 10, significanceDb: 10 }
  it('uses the window for the programme', () => {
    expect(echoWindowMs({ ...base, programme: 'speech' })).toBe(30)
    expect(echoWindowMs({ ...base, programme: 'transient' })).toBe(10)
  })

  it('a 17 ms lag fuses for speech but echoes for sharp sounds', () => {
    expect(pairVerdict(17, 6, 30, 10)).toBe('fused')
    expect(pairVerdict(17, 6, 10, 10)).toBe('echo')
  })

  it('a louder lag needs more time', () => {
    expect(pairVerdict(2, 6, 30, 10)).toBe('too-loud')
    expect(pairVerdict(2, 1, 30, 10)).toBe('fused')
  })
})
