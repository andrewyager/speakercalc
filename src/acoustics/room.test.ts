import { describe, expect, it } from 'vitest'
import { eyringRt60, meanAbsorption, sabineRt60, totalSurfaceArea, uniformRoom, roomVolume } from './room'
import { handCase, tolerance, within } from './testData'

describe('room', () => {
  it('matches the Sabine and Eyring hand calculations', () => {
    const c = handCase('sabine-rt60')
    const room = uniformRoom(c.inputs.widthM, c.inputs.lengthM, c.inputs.heightM, { absorption: c.inputs.alpha, scattering: 0 })
    expect(within(sabineRt60(room), c.expected.sabineS, tolerance.seconds)).toBe(true)
    expect(within(eyringRt60(room), c.expected.eyringS, tolerance.seconds)).toBe(true)
  })

  it('has the volume and surface area of a box', () => {
    const room = uniformRoom(10, 20, 5, { absorption: 0.2, scattering: 0 })
    expect(roomVolume(room)).toBe(1000)
    expect(totalSurfaceArea(room)).toBe(700)
  })

  it('air absorption makes the room more absorbent and the RT shorter', () => {
    const room = uniformRoom(30, 60, 15, { absorption: 0.1, scattering: 0 })
    expect(meanAbsorption(room, 0.0012)).toBeGreaterThan(meanAbsorption(room))
    expect(sabineRt60(room, 0.0012)).toBeLessThan(sabineRt60(room))
  })

  it('keeps mean absorption at least 0.01 so a perfect reflector stays finite', () => {
    const room = uniformRoom(10, 10, 3, { absorption: 0, scattering: 0 })
    expect(meanAbsorption(room)).toBe(0.01)
    expect(Number.isFinite(sabineRt60(room))).toBe(true)
  })

  it('open air has no reverberation', () => {
    const room = uniformRoom(10, 10, 3, { absorption: 1, scattering: 0 })
    expect(eyringRt60(room)).toBe(0)
  })
})
