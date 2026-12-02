import { describe, expect, it } from 'vitest'
import { arrivalDifference, dbToGain, precedenceZone } from './listen'
import { uniformRoom } from './room'
import { DEFAULT_SIM_SETTINGS, analysePoint, prepareSpeakers, type SimSpeaker } from './simulate'

describe('precedence zones', () => {
  it('delay speaker first pulls the image', () => {
    expect(precedenceZone(-5, 0, 30)).toBe('delay-first')
  })
  it('within 1 ms the two fuse between them', () => {
    expect(precedenceZone(0.5, 0, 30)).toBe('summing')
    expect(precedenceZone(-0.5, 0, 30)).toBe('summing')
  })
  it('a few ms late keeps the image at the stage', () => {
    expect(precedenceZone(10, 3, 30)).toBe('stage')
  })
  it('much louder delay speaker wins even when late', () => {
    expect(precedenceZone(10, 12, 30)).toBe('too-loud')
  })
  it('past the window it is an echo, unless very quiet', () => {
    expect(precedenceZone(45, 0, 30)).toBe('echo')
    expect(precedenceZone(45, -15, 30)).toBe('stage')
  })
  it('dB to gain', () => {
    expect(dbToGain(0)).toBe(1)
    expect(dbToGain(-6)).toBeCloseTo(0.501, 3)
  })
})

describe('arrival difference from a simulated point', () => {
  it('a delay speaker aligned at the listener with a 15 ms offset arrives 15 ms after the main', () => {
    const room = uniformRoom(20, 40, 8, { absorption: 1, scattering: 0 })
    const settings = { ...DEFAULT_SIM_SETTINGS, reflectionOrder: 0, diffuse: false, airAbsorptionPerM: 0 }
    const omni = { coverageHorizontalDeg: 360, coverageVerticalDeg: 360 }
    const listener = { x: 10, y: 30, z: 1.5 }
    const main: SimSpeaker = { id: 'm', role: 'main', position: { x: 10, y: 0, z: 1.5 }, azimuthDeg: 0, tiltDeg: 0, sensitivityDb: 100, powerW: 1, directivity: omni, delayMs: 0 }
    const travel = (d: number) => (d / 343.42) * 1000
    const delay: SimSpeaker = { ...main, id: 'd', role: 'delay', position: { x: 10, y: 20, z: 1.5 }, delayMs: travel(30) - travel(10) + 15 }
    const r = analysePoint(prepareSpeakers(room, [main, delay], settings), listener, settings)
    const diff = arrivalDifference(r, 'd', ['m'])!
    expect(diff.lagMs).toBeCloseTo(15, 3)
    expect(diff.levelDiffDb).toBeCloseTo(20 * Math.log10(3), 3)
  })
})
