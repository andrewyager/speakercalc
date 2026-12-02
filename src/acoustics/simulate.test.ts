import { describe, expect, it } from 'vitest'
import { uniformRoom, totalSurfaceArea, meanAbsorption, meanScattering } from './room'
import {
  DEFAULT_SIM_SETTINGS,
  LOCALISATION_CODES,
  analysePoint,
  diffuseEnergyFactor,
  diffuseLevelDb,
  lateReflections,
  localise,
  prepareSpeakers,
  simulateGrid,
  simulateSection,
  soundPowerLevelDb,
  type Arrival,
  type SimSettings,
  type SimSpeaker,
} from './simulate'
import { splAtOneMetre } from './sound'
import { handCase, tolerance, within } from './testData'

const omni = { coverageHorizontalDeg: 360, coverageVerticalDeg: 360 }

function speaker(over: Partial<SimSpeaker> = {}): SimSpeaker {
  return {
    id: 's', role: 'main', position: { x: 5, y: 1, z: 3 }, azimuthDeg: 0, tiltDeg: 0,
    sensitivityDb: 97, powerW: 100, directivity: omni, delayMs: 0, ...over,
  }
}

const quiet: SimSettings = { ...DEFAULT_SIM_SETTINGS, airAbsorptionPerM: 0, diffuse: false, reflectionOrder: 0 }

describe('floor reflection', () => {
  it('matches the hand calculation', () => {
    const c = handCase('floor-reflection')
    const absorbent = { absorption: 1, scattering: 0 }
    const room = uniformRoom(50, 50, 50, absorbent)
    room.surfaces.floor = { absorption: c.inputs.floorAlpha, scattering: 0 }
    const s = speaker({ position: { x: 25, y: 25, z: c.inputs.speakerHeightM }, sensitivityDb: c.inputs.sensitivityDb, powerW: c.inputs.powerW })
    const settings = { ...quiet, reflectionOrder: 1, temperatureC: c.inputs.temperatureC }
    const point = { x: 25, y: 25 + c.inputs.horizontalDistanceM, z: c.inputs.listenerHeightM }
    const r = analysePoint(prepareSpeakers(room, [s], settings), point, settings)
    const direct = r.arrivals.find((a) => a.order === 0)!
    const floor = r.arrivals.find((a) => a.order === 1)!
    expect(r.arrivals).toHaveLength(2)
    expect(within(direct.levelDb, c.expected.directDb, tolerance.db)).toBe(true)
    expect(within(floor.levelDb, c.expected.reflectionDb, tolerance.db)).toBe(true)
    expect(within(floor.timeMs - direct.timeMs, c.expected.reflectionLagMs, tolerance.ms)).toBe(true)
  })
})

describe('diffuse field', () => {
  it('matches the Hopkins–Stryker hand calculation at order 0', () => {
    const c = handCase('reverberant-level')
    const room = uniformRoom(c.inputs.widthM, c.inputs.lengthM, c.inputs.heightM, { absorption: c.inputs.alpha, scattering: c.inputs.scattering })
    const lw = soundPowerLevelDb(splAtOneMetre(c.inputs.sensitivityDb, c.inputs.powerW), c.inputs.q)
    expect(within(lw, c.expected.soundPowerDb, tolerance.db)).toBe(true)
    const f = diffuseEnergyFactor(meanAbsorption(room), meanScattering(room), c.inputs.reflectionOrder)
    expect(within(diffuseLevelDb(lw, f, totalSurfaceArea(room)), c.expected.diffuseDb, tolerance.db)).toBe(true)
  })

  it('matches the hand calculation once first-order reflections are tracked', () => {
    const c = handCase('diffuse-after-first-order')
    const room = uniformRoom(c.inputs.widthM, c.inputs.lengthM, c.inputs.heightM, { absorption: c.inputs.alpha, scattering: c.inputs.scattering })
    const s = speaker({ sensitivityDb: c.inputs.sensitivityDb, powerW: c.inputs.powerW })
    const settings = { ...quiet, diffuse: true, reflectionOrder: c.inputs.reflectionOrder }
    const [p] = prepareSpeakers(room, [s], settings)
    expect(within(p.diffuseDb, c.expected.diffuseDb, tolerance.db)).toBe(true)
  })

  it('is silent in open air', () => {
    expect(diffuseEnergyFactor(1, 0, 0)).toBe(0)
    expect(diffuseLevelDb(120, 0, 100)).toBe(-Infinity)
  })

  it('keeps total energy roughly constant as the reflection order rises', () => {
    // Far from the speaker in a big live room, adding explicit reflections
    // moves energy from the diffuse field into reflections; the total should
    // not jump by more than a couple of dB.
    const room = uniformRoom(20, 40, 10, { absorption: 0.15, scattering: 0.1 })
    const point = { x: 10, y: 30, z: 1.2 }
    const totals = [0, 1, 2, 3].map((order) => {
      const settings = { ...quiet, diffuse: true, reflectionOrder: order }
      return analysePoint(prepareSpeakers(room, [speaker()], settings), point, settings).totalDb
    })
    for (const t of totals) expect(Math.abs(t - totals[0])).toBeLessThan(2)
  })
})

describe('point analysis', () => {
  const room = uniformRoom(20, 40, 8, { absorption: 1, scattering: 0 })

  it('with no reflections and no diffuse field equals the plain SPL formula', () => {
    const r = analysePoint(prepareSpeakers(room, [speaker()], quiet), { x: 5, y: 9, z: 3 }, quiet)
    expect(r.totalDb).toBeCloseTo(97 + 20 - 20 * Math.log10(8), 6)
  })

  it('adds electronic delay to arrival time', () => {
    const r = analysePoint(prepareSpeakers(room, [speaker({ delayMs: 10 })], quiet), { x: 5, y: 9, z: 3 }, quiet)
    expect(r.arrivals[0].timeMs).toBeCloseTo(10 + (8 / 343.42) * 1000, 3)
  })

  it('air absorption lowers the level over a long path', () => {
    const withAir = { ...quiet, airAbsorptionPerM: 0.0012 }
    const p = { x: 5, y: 39, z: 3 }
    const a = analysePoint(prepareSpeakers(room, [speaker()], quiet), p, quiet).totalDb
    const b = analysePoint(prepareSpeakers(room, [speaker()], withAir), p, withAir).totalDb
    expect(b).toBeLessThan(a)
  })
})

describe('localisation', () => {
  const s = DEFAULT_SIM_SETTINGS
  const arrival = (role: 'main' | 'delay', timeMs: number, levelDb: number): Arrival =>
    ({ speakerId: role, role, order: 0, timeMs, levelDb, pathM: 0 })

  it('is at the stage when the main arrives first', () => {
    expect(localise([arrival('main', 50, 90), arrival('delay', 60, 95)], s)).toBe('stage')
  })

  it('is pulled to the delay speaker when it arrives first', () => {
    expect(localise([arrival('main', 60, 90), arrival('delay', 50, 92)], s)).toBe('pulled')
  })

  it('is pulled when the delay speaker is much louder', () => {
    expect(localise([arrival('main', 50, 80), arrival('delay', 55, 95)], s)).toBe('pulled')
  })

  it('is an echo when a strong arrival is outside the precedence window', () => {
    expect(localise([arrival('main', 10, 95), arrival('delay', 80, 92)], s)).toBe('echo')
  })

  it('ignores very quiet late arrivals', () => {
    expect(localise([arrival('main', 10, 95), arrival('delay', 80, 70)], s)).toBe('stage')
  })

  it('is silent with nothing', () => {
    expect(localise([], s)).toBe('silent')
  })
})

describe('late reflections', () => {
  const s = { ...DEFAULT_SIM_SETTINGS, programme: 'transient' as const }
  const a = (order: number, timeMs: number, levelDb: number): Arrival =>
    ({ speakerId: 'm', role: 'main', order, timeMs, levelDb, pathM: 0 })

  it('flags a strong reflection past the echo window, measured from the first strong direct sound', () => {
    const r = lateReflections([a(0, 50, 90), a(1, 55, 85), a(1, 84, 84), a(1, 90, 70)], s)
    expect(r).toHaveLength(1)
    expect(r[0].lagMs).toBe(34)
    expect(r[0].levelDiffDb).toBe(-6)
  })

  it('the speech window lets a 20 ms reflection through', () => {
    const arr = [a(0, 50, 90), a(1, 70, 86)]
    expect(lateReflections(arr, s)).toHaveLength(1)
    expect(lateReflections(arr, { ...s, programme: 'speech' })).toHaveLength(0)
  })
})

describe('grid', () => {
  it('covers the room at the chosen resolution and gets quieter away from the speaker', () => {
    const room = uniformRoom(10, 20, 5, { absorption: 1, scattering: 0 })
    const g = simulateGrid(room, [speaker({ position: { x: 5, y: 0.5, z: 1.2 } })], quiet, { resolutionM: 1, heightM: 1.2 })
    expect(g.cols).toBe(10)
    expect(g.rows).toBe(20)
    const near = g.totalDb[1 * g.cols + 5]
    const far = g.totalDb[19 * g.cols + 5]
    expect(near).toBeGreaterThan(far)
  })
})

describe('fast grid path', () => {
  it('gives the same numbers as the full point analysis', () => {
    const room = uniformRoom(12, 18, 6, { absorption: 0.2, scattering: 0.2 })
    const settings = { ...DEFAULT_SIM_SETTINGS, reflectionOrder: 2 }
    const speakers = [
      speaker({ id: 'm', position: { x: 3, y: 1, z: 4 }, azimuthDeg: 15, tiltDeg: 10, directivity: { coverageHorizontalDeg: 90, coverageVerticalDeg: 60 } }),
      speaker({ id: 'd', role: 'delay', position: { x: 6, y: 9, z: 3 }, delayMs: 30, directivity: { coverageHorizontalDeg: 120, coverageVerticalDeg: 40 } }),
    ]
    const g = simulateGrid(room, speakers, settings, { resolutionM: 1, heightM: 1.5 })
    const k = 13 * g.cols + 7
    const r = analysePoint(prepareSpeakers(room, speakers, settings), { x: 7.5, y: 13.5, z: 1.5 }, settings)
    expect(g.totalDb[k]).toBeCloseTo(r.totalDb, 3)
    expect(g.directDb[k]).toBeCloseTo(r.directDb, 3)
    expect(g.reflectionsDb[k]).toBeCloseTo(r.reflectionsDb, 3)
    expect(LOCALISATION_CODES[g.localisation[k]]).toBe(r.localisation)
  })
})

describe('vertical section', () => {
  it('matches the point analysis and shows a tilted speaker favouring the floor in front', () => {
    const room = uniformRoom(10, 30, 8, { absorption: 1, scattering: 0 })
    const settings = { ...DEFAULT_SIM_SETTINGS, reflectionOrder: 0, diffuse: false, airAbsorptionPerM: 0 }
    const s = speaker({ position: { x: 5, y: 0.5, z: 6 }, tiltDeg: 30, directivity: { coverageHorizontalDeg: 90, coverageVerticalDeg: 20 } })
    const sec = simulateSection(room, [s], settings, { axis: 'x', atM: 5, resolutionM: 1 })
    expect(sec.cols).toBe(30)
    expect(sec.rows).toBe(8)
    const k = 1 * sec.cols + 10 // z = 1.5, y = 10.5
    const r = analysePoint(prepareSpeakers(room, [s], settings), { x: 5, y: 10.5, z: 1.5 }, settings)
    expect(sec.totalDb[k]).toBeCloseTo(r.totalDb, 3)
    // Same distance band: on the tilted axis (low) is louder than high up near the ceiling.
    const low = sec.directDb[1 * sec.cols + 9]
    const high = sec.directDb[7 * sec.cols + 9]
    expect(low).toBeGreaterThan(high)
  })
})
