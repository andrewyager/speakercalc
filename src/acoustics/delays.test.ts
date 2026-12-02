import { describe, expect, it } from 'vitest'
import { alignDelay, nearestSpeaker } from './delays'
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
