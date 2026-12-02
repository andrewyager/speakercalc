import { describe, expect, it } from 'vitest'
import type { Arrival } from '../acoustics/simulate'
import { buildImpulseResponse, earGains, energyOf, interauralDelayMs, relativeAzimuthDeg, REFERENCE_DB } from './impulse'

const listener = { x: 10, y: 20, z: 1.6 }
const facingStage = 180
const arrival = (over: Partial<Arrival>): Arrival => ({
  speakerId: 'a', role: 'main', order: 0, timeMs: 50, levelDb: REFERENCE_DB, pathM: 17, from: { x: 10, y: 0, z: 5 }, ...over,
})
const base = { diffuse: [], rt60S: 1, listener, facingDeg: facingStage, sampleRate: 48000 }

describe('head directions', () => {
  it('a source on the stage is straight ahead when facing the stage', () => {
    expect(relativeAzimuthDeg(listener, facingStage, { x: 10, y: 0, z: 5 })).toBeCloseTo(0, 6)
  })

  it('facing the stage, +x is on your left', () => {
    expect(relativeAzimuthDeg(listener, facingStage, { x: 20, y: 20, z: 1.6 })).toBeCloseTo(-90, 6)
  })

  it('pans equal-power and puts the near ear first', () => {
    const g = earGains(90)
    expect(g.right).toBeCloseTo(1, 6)
    expect(g.left).toBeCloseTo(0, 6)
    expect(earGains(30).left ** 2 + earGains(30).right ** 2).toBeCloseTo(1, 9)
    expect(interauralDelayMs(90)).toBeCloseTo(0.656, 2)
    expect(interauralDelayMs(-90)).toBeCloseTo(-0.656, 2)
    expect(interauralDelayMs(0)).toBe(0)
  })
})

describe('impulse response', () => {
  it('a source straight ahead lands equally in both ears with the right energy', () => {
    const ir = buildImpulseResponse({ ...base, arrivals: [arrival({ levelDb: REFERENCE_DB - 6 })] })
    expect(energyOf(ir.left)).toBeCloseTo(energyOf(ir.right), 6)
    expect(energyOf(ir.left, ir.right)).toBeCloseTo(10 ** (-6 / 10), 2)
  })

  it('puts a later arrival later, by the right number of samples', () => {
    const ir = buildImpulseResponse({ ...base, arrivals: [arrival({ timeMs: 50 }), arrival({ speakerId: 'b', timeMs: 70 })] })
    const peaks = [...ir.left].map((v, i) => [v, i]).filter(([v]) => v > 0.1).map(([, i]) => i)
    expect(peaks[peaks.length - 1] - peaks[0]).toBeCloseTo(0.02 * 48000, -1)
  })

  it('leaves out muted speakers', () => {
    const ir = buildImpulseResponse({ ...base, arrivals: [arrival({}), arrival({ speakerId: 'b' })], muted: new Set(['a', 'b']) })
    expect(energyOf(ir.left, ir.right)).toBe(0)
  })

  it('smoothing a reflection keeps its energy and spreads it in time', () => {
    const arrivals = [arrival({ order: 2, timeMs: 60, levelDb: REFERENCE_DB - 6 })]
    const sharp = buildImpulseResponse({ ...base, arrivals, smoothReflections: false })
    const smooth = buildImpulseResponse({ ...base, arrivals })
    const e = 10 ** (-6 / 10)
    expect(energyOf(sharp.left, sharp.right)).toBeCloseTo(e, 3)
    expect(Math.abs(energyOf(smooth.left, smooth.right) / e - 1)).toBeLessThan(0.15)
    const peak = (b: Float32Array) => b.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    expect(peak(smooth.left)).toBeLessThan(peak(sharp.left))
  })

  it('never smooths the direct sound', () => {
    const ir = buildImpulseResponse({ ...base, arrivals: [arrival({})] })
    expect(ir.left.filter((v) => v !== 0).length).toBeLessThanOrEqual(2)
  })

  it('can leave out reflections', () => {
    const arrivals = [arrival({}), arrival({ order: 1, timeMs: 60, levelDb: REFERENCE_DB - 3 })]
    const all = energyOf(...Object.values(buildImpulseResponse({ ...base, arrivals })).slice(0, 2) as Float32Array[])
    const ir = buildImpulseResponse({ ...base, arrivals, reflections: false })
    expect(energyOf(ir.left, ir.right)).toBeLessThan(all)
    expect(energyOf(ir.left, ir.right)).toBeCloseTo(1, 2)
  })

  it('gives the diffuse tail the energy of the diffuse level', () => {
    const ir = buildImpulseResponse({ ...base, arrivals: [], diffuse: [{ speakerId: 'a', levelDb: REFERENCE_DB - 10, startMs: 40 }], rt60S: 0.8 })
    expect(energyOf(ir.left, ir.right)).toBeCloseTo(0.1, 1)
    expect(Math.abs(energyOf(ir.left, ir.right) / 0.1 - 1)).toBeLessThan(0.15)
  })

  it('the tail is 60 dB down after RT60', () => {
    const sr = 48000
    const rt = 0.5
    const ir = buildImpulseResponse({ ...base, sampleRate: sr, arrivals: [], diffuse: [{ speakerId: 'a', levelDb: REFERENCE_DB, startMs: 0 }], rt60S: rt })
    const window = (fromS: number) => energyOf(ir.left.slice(Math.round((0.005 + fromS) * sr), Math.round((0.005 + fromS + 0.02) * sr)))
    expect(10 * Math.log10(window(rt) / window(0.02))).toBeCloseTo(-60 * ((rt - 0.02) / rt), -1)
  })
})
