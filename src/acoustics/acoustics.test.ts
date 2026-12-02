import { describe, expect, it } from 'vitest'
import {
  combineLevels,
  delayTimeMs,
  levelChangeForPower,
  powerForLevelIncrease,
  powerForTargetSpl,
  speedOfSound,
  splAtDistance,
} from './sound'
import { handCase, tolerance, within } from './testData'

function expectWithin(actual: number, expected: number, tol: number) {
  expect(within(actual, expected, tol), `expected ${expected} ± ${tol}, got ${actual}`).toBe(true)
}

describe('speed of sound', () => {
  it('matches the value you chose for 20 °C', () => {
    const c = handCase('speed-of-sound-20c')
    expectWithin(speedOfSound(c.inputs.temperatureC), c.expected.metresPerSecond, tolerance.metresPerSecond)
  })

  it('matches 35 °C', () => {
    const c = handCase('speed-of-sound-35c')
    expectWithin(speedOfSound(c.inputs.temperatureC), c.expected.metresPerSecond, tolerance.metresPerSecond)
  })

  it('is faster on a 35 °C day', () => {
    expect(speedOfSound(35)).toBeGreaterThan(speedOfSound(20))
  })
})

describe('SPL at a distance from one speaker', () => {
  it('matches the worked example', () => {
    const c = handCase('worked-example')
    expectWithin(splAtDistance(c.inputs.sensitivityDb, c.inputs.powerW, c.inputs.distanceM), c.expected.splDb, tolerance.db)
  })

  it.each(['exercise-1', 'exercise-2', 'exercise-7'])('matches %s', (id) => {
    const c = handCase(id)
    expectWithin(splAtDistance(c.inputs.sensitivityDb, c.inputs.powerW, c.inputs.distanceM), c.expected.splDb, tolerance.db)
  })

  it('drops by about 6 dB when the distance doubles', () => {
    expect(splAtDistance(97, 100, 8) - splAtDistance(97, 100, 16)).toBeCloseTo(6.02, 2)
  })

  it('rises by about 3 dB when the power doubles', () => {
    expect(splAtDistance(97, 200, 8) - splAtDistance(97, 100, 8)).toBeCloseTo(3.01, 2)
  })

  it('treats 0 m as 0.1 m so the answer stays finite', () => {
    expect(splAtDistance(97, 1, 0)).toBeCloseTo(splAtDistance(97, 1, 0.1), 6)
    expect(Number.isFinite(splAtDistance(97, 1, 0))).toBe(true)
  })

  it('is silent (−Infinity) at 0 W', () => {
    expect(splAtDistance(97, 0, 4)).toBe(-Infinity)
  })
})

describe('combining several speakers', () => {
  it.each(['exercise-3a', 'exercise-3b'])('matches %s', (id) => {
    const c = handCase(id)
    expectWithin(combineLevels(c.inputs.levelsDb), c.expected.totalDb, tolerance.db)
  })

  it('one speaker on its own is unchanged', () => {
    expect(combineLevels([91.3])).toBeCloseTo(91.3, 6)
  })

  it('ignores silent speakers, and nothing at all is silent', () => {
    expect(combineLevels([90, -Infinity])).toBeCloseTo(90, 6)
    expect(combineLevels([])).toBe(-Infinity)
  })
})

describe('delay time', () => {
  it.each(['exercise-4', 'exercise-5'])('matches %s', (id) => {
    const c = handCase(id)
    const { mainDistanceM, delayDistanceM, temperatureC, offsetMs } = c.inputs
    expectWithin(delayTimeMs(mainDistanceM, delayDistanceM, temperatureC, offsetMs), c.expected.delayMs, tolerance.ms)
  })

  it('includes the precedence offset', () => {
    expect(delayTimeMs(20, 5, 20, 15) - delayTimeMs(20, 5, 20, 0)).toBeCloseTo(15, 6)
  })

  it('gets shorter on a hot day', () => {
    expect(delayTimeMs(20, 5, 35, 15)).toBeLessThan(delayTimeMs(20, 5, 20, 15))
  })

  it('is never negative', () => {
    expect(delayTimeMs(5, 20, 20, 0)).toBe(0)
  })
})

describe('amplifier power for a target SPL', () => {
  it('matches exercise 6', () => {
    const c = handCase('exercise-6')
    expectWithin(levelChangeForPower(c.inputs.startPowerW, c.expected.powerW), c.expected.increaseDb, tolerance.db)
    expectWithin(powerForLevelIncrease(c.inputs.startPowerW, c.expected.increaseDb), c.expected.powerW, tolerance.w)
  })

  it('needs ten times the power for 10 dB more', () => {
    expect(powerForTargetSpl(110, 97, 8) / powerForTargetSpl(100, 97, 8)).toBeCloseTo(10, 6)
  })

  it('round-trips with the SPL formula', () => {
    const p = powerForTargetSpl(98.9, 97, 8)
    expect(splAtDistance(97, p, 8)).toBeCloseTo(98.9, 6)
  })

  it('adds headroom as extra level', () => {
    expect(powerForTargetSpl(100, 97, 8, 10) / powerForTargetSpl(100, 97, 8)).toBeCloseTo(10, 6)
  })
})
