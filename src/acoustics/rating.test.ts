import { describe, expect, it } from 'vitest'
import { CREST_FACTOR_DB, defaultLevelDb, driveMode, maxContinuousSplDb, onAxisLevelDb, requiredOneMetreDb } from './rating'
import { splAtDistance } from './sound'

describe('speaker ratings', () => {
  it('drives by power when a sensitivity is published, otherwise by level', () => {
    expect(driveMode({ sensitivityDb: 97 })).toBe('power')
    expect(driveMode({ maxSplPeakDb: 136 })).toBe('level')
  })

  it('prefers the published continuous max SPL', () => {
    expect(maxContinuousSplDb({ maxSplDb: 122, maxSplPeakDb: 128, sensitivityDb: 97, powerContinuousW: 300 })).toBe(122)
  })

  it('takes the crest factor off a peak-only max SPL', () => {
    expect(maxContinuousSplDb({ maxSplPeakDb: 136 })).toBe(136 - CREST_FACTOR_DB)
  })

  it('falls back to sensitivity plus rated power', () => {
    expect(maxContinuousSplDb({ sensitivityDb: 97, powerContinuousW: 100 })).toBeCloseTo(117, 6)
  })

  it('is undefined with nothing to go on', () => {
    expect(maxContinuousSplDb({})).toBeUndefined()
  })

  it('starts a level-driven speaker 6 dB below its continuous max', () => {
    expect(defaultLevelDb({ maxSplPeakDb: 136 })).toBe(124)
  })

  it('gives the same 1 m level either way for the same speaker', () => {
    expect(onAxisLevelDb({ sensitivityDb: 97 }, 100, null)).toBeCloseTo(117, 6)
    expect(onAxisLevelDb({ maxSplPeakDb: 136 }, 999, 117)).toBe(117)
    expect(onAxisLevelDb({ maxSplPeakDb: 136 }, 999, null)).toBe(124)
  })

  it('required 1 m level round-trips with the SPL formula', () => {
    const need = requiredOneMetreDb(95, 8, 10)
    expect(splAtDistance(need, 1, 8)).toBeCloseTo(105, 6)
  })
})
