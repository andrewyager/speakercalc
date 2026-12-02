import { describe, expect, it } from 'vitest'
import { alignDelay, autoDelay, delayCheckPoint, nearestSpeaker } from './delays'
import { haasAllowanceDb } from './precedence'
import { handCase, tolerance, within } from './testData'

describe('aligning a delay speaker', () => {
  it('matches exercise 4 with a listener on a line', () => {
    const c = handCase('exercise-4')
    const listener = { x: 0, y: c.inputs.mainDistanceM, z: 1.5 }
    const mains = [{ id: 'main', position: { x: 0, y: 0, z: 1.5 } }]
    const delay = { x: 0, y: c.inputs.mainDistanceM - c.inputs.delayDistanceM, z: 1.5 }
    const r = alignDelay(mains, delay, listener, c.inputs.temperatureC, c.inputs.offsetMs)!
    expect(within(r.delayMs, c.expected.delayMs, tolerance.ms)).toBe(true)
    expect(r.mainId).toBe('main')
  })

  it('aligned at the delay speaker itself uses the full main-to-delay distance', () => {
    const mains = [{ id: 'm', position: { x: 0, y: 0, z: 3 } }]
    const r = alignDelay(mains, { x: 0, y: 15, z: 3 }, { x: 0, y: 15, z: 3 }, 20, 0)!
    expect(r.delayDistanceM).toBe(0)
    expect(r.mainDistanceM).toBeCloseTo(15, 6)
  })

  it('picks the nearest main speaker', () => {
    const mains = [
      { id: 'left', position: { x: 0, y: 0, z: 3 } },
      { id: 'right', position: { x: 20, y: 0, z: 3 } },
    ]
    expect(nearestSpeaker(mains, { x: 18, y: 10, z: 1.2 })?.id).toBe('right')
  })

  it('clamps at 0 and says so when the delay speaker is further than the main', () => {
    const mains = [{ id: 'm', position: { x: 0, y: 10, z: 1 } }]
    const r = alignDelay(mains, { x: 0, y: 0, z: 1 }, { x: 0, y: 10, z: 1 }, 20, 5)!
    expect(r.delayMs).toBe(0)
    expect(r.clamped).toBe(true)
  })

  it('returns undefined with no main speakers', () => {
    expect(alignDelay([], { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, 20, 15)).toBeUndefined()
  })
})

describe('automatic delay offset', () => {
  const c = handCase('auto-offset')
  const input = {
    mains: [{ id: 'm', position: c.inputs.main }],
    delaySpeaker: c.inputs.delaySpeaker,
    reference: c.inputs.delaySpeaker,
    checkPoint: c.inputs.checkPoint,
    mainsLevelDb: c.inputs.mainsLevelDb,
    delayLevelDb: c.inputs.delayLevelDb,
    temperatureC: c.inputs.temperatureC,
    windowMs: c.inputs.windowMs,
    maxDb: c.inputs.maxDb,
    marginDb: c.inputs.marginDb,
    minOffsetMs: c.inputs.minOffsetMs,
  }
  const check = (a: number, e: number) => expect(within(a, e, tolerance.ms), `expected ${e}, got ${a}`).toBe(true)

  it('matches the hand calculation', () => {
    const a = autoDelay(input)!
    check(a.residualMs, c.expected.residualMs)
    check(a.neededGapMs, c.expected.neededGapMs)
    check(a.offsetMs, c.expected.offsetMs)
    check(a.delayMs, c.expected.delayMs)
  })

  it('gives the check point exactly the gap it needs', () => {
    const a = autoDelay(input)!
    expect(a.gapAtCheckMs).toBeCloseTo(a.neededGapMs, 6)
    expect(haasAllowanceDb(a.gapAtCheckMs, a.windowMs, a.maxDb)).toBeGreaterThanOrEqual(a.levelDiffDb)
  })

  it('uses a longer gap for a louder delay speaker', () => {
    const quiet = autoDelay({ ...input, delayLevelDb: 92 })!
    const loud = autoDelay({ ...input, delayLevelDb: 98 })!
    expect(loud.delayMs).toBeGreaterThan(quiet.delayMs)
  })

  it('never goes below the minimum offset, and flags a speaker too loud to hold', () => {
    expect(autoDelay({ ...input, delayLevelDb: 80 })!.offsetMs).toBe(input.minOffsetMs)
    expect(autoDelay({ ...input, delayLevelDb: 104 })!.tooLoudByDb).toBeCloseTo(4, 9)
  })
})

describe('delay check point', () => {
  it('is where the axis meets the listening plane', () => {
    // 45° down from 4.6 m: meets 1.6 m height 3 m ahead.
    const p = delayCheckPoint({ x: 5, y: 10, z: 4.6 }, { x: 0, y: Math.SQRT1_2, z: -Math.SQRT1_2 }, 20, 40, 1.6)
    expect(p.x).toBeCloseTo(5, 9)
    expect(p.y).toBeCloseTo(13, 9)
  })

  it('is 10 m ahead for a level speaker, kept inside the room', () => {
    expect(delayCheckPoint({ x: 5, y: 10, z: 3 }, { x: 0, y: 1, z: 0 }, 20, 40, 1.6).y).toBeCloseTo(20, 9)
    expect(delayCheckPoint({ x: 5, y: 35, z: 3 }, { x: 0, y: 1, z: 0 }, 20, 40, 1.6).y).toBe(40)
  })
})
