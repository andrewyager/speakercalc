import { describe, expect, it } from 'vitest'
import {
  aimVector,
  directivityIndexDb,
  directivityQ,
  interpolatePolar,
  offAxisAngles,
  offAxisAttenuationDb,
} from './directivity'
import { handCase, tolerance, within } from './testData'

describe('directivity factor', () => {
  it('matches the hand calculation for 90 × 60', () => {
    const c = handCase('directivity-q-90x60')
    const q = directivityQ(c.inputs.coverageHorizontalDeg, c.inputs.coverageVerticalDeg)
    expect(within(q, c.expected.q, tolerance.ratio)).toBe(true)
    expect(within(directivityIndexDb(q), c.expected.diDb, tolerance.db)).toBe(true)
  })

  it('is 1 for an omni and grows as coverage narrows', () => {
    expect(directivityQ(360, 360)).toBe(1)
    expect(directivityQ(60, 40)).toBeGreaterThan(directivityQ(90, 60))
  })
})

describe('off-axis attenuation', () => {
  const box = { coverageHorizontalDeg: 90, coverageVerticalDeg: 60 }

  it('is 0 dB on axis', () => {
    expect(offAxisAttenuationDb(box, 0, 0)).toBe(0)
  })

  it('is −6 dB at the edge of the coverage in each plane', () => {
    expect(offAxisAttenuationDb(box, 45, 0)).toBeCloseTo(-6, 6)
    expect(offAxisAttenuationDb(box, 0, 30)).toBeCloseTo(-6, 6)
  })

  it('never goes below the rear rejection', () => {
    expect(offAxisAttenuationDb(box, 180, 0)).toBe(-25)
    expect(offAxisAttenuationDb({ ...box, rearRejectionDb: -15 }, 180, 0)).toBe(-15)
  })

  it('uses measured polar data when given', () => {
    const polar = {
      horizontal: [{ angleDeg: 0, db: 0 }, { angleDeg: 60, db: -3 }, { angleDeg: 180, db: -20 }],
      vertical: [{ angleDeg: 0, db: 0 }, { angleDeg: 90, db: -10 }],
    }
    expect(offAxisAttenuationDb({ ...box, polar }, 30, 0)).toBeCloseTo(-1.5, 6)
    expect(offAxisAttenuationDb({ ...box, polar }, 60, 45)).toBeCloseTo(-8, 6)
  })

  it('interpolates and holds the end values of a table', () => {
    const t = [{ angleDeg: 10, db: -1 }, { angleDeg: 20, db: -3 }]
    expect(interpolatePolar(t, 0)).toBe(-1)
    expect(interpolatePolar(t, 15)).toBeCloseTo(-2, 6)
    expect(interpolatePolar(t, 90)).toBe(-3)
  })
})

describe('off-axis angles', () => {
  const at = { x: 0, y: 0, z: 2 }

  it('points along +y at azimuth 0 and along +x at azimuth 90', () => {
    expect(aimVector({ azimuthDeg: 0, tiltDeg: 0 }).y).toBeCloseTo(1, 6)
    expect(aimVector({ azimuthDeg: 90, tiltDeg: 0 }).x).toBeCloseTo(1, 6)
  })

  it('is zero straight down the axis', () => {
    const a = offAxisAngles(at, { azimuthDeg: 0, tiltDeg: 0 }, { x: 0, y: 10, z: 2 })
    expect(a.horizontalDeg).toBeCloseTo(0, 6)
    expect(a.verticalDeg).toBeCloseTo(0, 6)
  })

  it('measures 45° horizontally to the side', () => {
    const a = offAxisAngles(at, { azimuthDeg: 0, tiltDeg: 0 }, { x: 5, y: 5, z: 2 })
    expect(a.horizontalDeg).toBeCloseTo(45, 6)
  })

  it('is 180° directly behind', () => {
    const a = offAxisAngles(at, { azimuthDeg: 0, tiltDeg: 0 }, { x: 0, y: -5, z: 2 })
    expect(a.horizontalDeg).toBeCloseTo(180, 6)
  })

  it('a tilted speaker is on axis to a point below in front', () => {
    const a = offAxisAngles(at, { azimuthDeg: 0, tiltDeg: 45 }, { x: 0, y: 2, z: 0 })
    expect(a.verticalDeg).toBeCloseTo(0, 6)
    expect(a.horizontalDeg).toBeCloseTo(0, 6)
  })
})
