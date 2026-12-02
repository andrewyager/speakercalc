import { describe, expect, it } from 'vitest'
import { uniformRoom } from './room'
import { DEFAULT_SIM_SETTINGS, analysePoint, prepareSpeakers, type SimSpeaker } from './simulate'
import { combineLevels } from './sound'
import { handCase, tolerance, within } from './testData'
import { directWorking, energySumWorking, sabineWorking } from './working'

const speaker: SimSpeaker = {
  id: 'a', role: 'main', position: { x: 3, y: 1, z: 4 }, azimuthDeg: 20, tiltDeg: 10,
  sensitivityDb: 97, powerW: 200, directivity: { coverageHorizontalDeg: 90, coverageVerticalDeg: 60 }, delayMs: 12,
}

describe('worked sheet numbers', () => {
  it('direct working gives exactly what the simulator uses', () => {
    const room = uniformRoom(20, 30, 8, { absorption: 0.2, scattering: 0.1 })
    const point = { x: 12, y: 18, z: 1.6 }
    const w = directWorking(speaker, point, DEFAULT_SIM_SETTINGS)
    const r = analysePoint(prepareSpeakers(room, [speaker], DEFAULT_SIM_SETTINGS), point, DEFAULT_SIM_SETTINGS)
    expect(w.levelDb).toBeCloseTo(r.perSpeaker[0].directDb, 6)
    expect(w.arrivalMs).toBeCloseTo(r.perSpeaker[0].arrivalMs, 6)
  })

  it('matches exercise 1 for a speaker pointed straight at the listener with no air loss', () => {
    const c = handCase('exercise-1')
    const s = { ...speaker, azimuthDeg: 0, tiltDeg: 0, position: { x: 0, y: 0, z: 1 }, sensitivityDb: c.inputs.sensitivityDb, powerW: c.inputs.powerW }
    const w = directWorking(s, { x: 0, y: c.inputs.distanceM, z: 1 }, { ...DEFAULT_SIM_SETTINGS, airAbsorptionPerM: 0 })
    expect(w.offAxisDb).toBe(0)
    expect(within(w.levelDb, c.expected.splDb, tolerance.db)).toBe(true)
  })

  it('energy sum working matches combineLevels and exercise 3a', () => {
    const c = handCase('exercise-3a')
    const w = energySumWorking(c.inputs.levelsDb)
    expect(within(w.totalDb, c.expected.totalDb, tolerance.db)).toBe(true)
    expect(w.totalDb).toBeCloseTo(combineLevels(c.inputs.levelsDb), 9)
    expect(energySumWorking([90, -Infinity]).terms).toHaveLength(1)
  })

  it('Sabine working matches the hand calculation and adds up', () => {
    const c = handCase('sabine-rt60')
    const w = sabineWorking(uniformRoom(c.inputs.widthM, c.inputs.lengthM, c.inputs.heightM, { absorption: c.inputs.alpha, scattering: 0 }), 0)
    expect(within(w.rt60S, c.expected.sabineS, tolerance.seconds)).toBe(true)
    expect(w.surfaces.reduce((a, s) => a + s.sabins, 0) + w.airSabins).toBeCloseTo(w.totalSabins, 9)
  })
})
