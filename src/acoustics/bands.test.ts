import { describe, expect, it } from 'vitest'
import { arrivalBandOffsetsDb, bandAirPerM, bandSurface, diffuseBands, REF_BAND } from './bands'
import { MATERIALS, presetSurfaces, ROOM_PRESETS } from './materials'
import type { Room } from './room'

const room = (preset: string): Room =>
  ({ widthM: 24, lengthM: 40, heightM: 9, surfaces: presetSurfaces(ROOM_PRESETS.find((p) => p.id === preset)!) })

describe('octave bands', () => {
  it('every material has seven bands whose 1 kHz value is its broadband absorption', () => {
    for (const m of MATERIALS) {
      expect(m.bandAbsorption, m.id).toHaveLength(7)
      expect(m.bandAbsorption![REF_BAND], m.id).toBe(m.absorption)
    }
  })

  it('the 1 kHz band is unchanged, so the planner and playback agree there', () => {
    const offsets = arrivalBandOffsetsDb(room('treated'), 0.0012, 70, { back: 1, floor: 1 })
    expect(offsets[REF_BAND]).toBeCloseTo(0, 9)
  })

  it('air takes more off high frequencies on longer paths', () => {
    const near = arrivalBandOffsetsDb(room('warehouse'), 0.0012, 10)
    const far = arrivalBandOffsetsDb(room('warehouse'), 0.0012, 70)
    expect(far[6]).toBeLessThan(near[6])
    expect(far[6]).toBeLessThan(-5)
    // 70 m at 8 kHz: (76.6 − 5.0) dB/km × 0.07 km = 5.0 dB more than at 1 kHz.
    expect(far[6]).toBeCloseTo(-(76.6 - 5.0) * 0.07 * (0.0012 * 4.343 * 1000 / 5.0), 1)
  })

  it('a bounce off curtains loses much more treble than one off brick', () => {
    const curtain = arrivalBandOffsetsDb(room('treated'), 0, 30, { back: 1 })
    const brick = arrivalBandOffsetsDb(room('school-hall'), 0, 30, { back: 1 })
    expect(curtain[5]).toBeLessThan(brick[5] - 2)
  })

  it('an edited surface keeps the material shape, scaled to its new 1 kHz value', () => {
    const r = room('event-hall')
    r.surfaces.back = { ...r.surfaces.back, absorption: 0.08 } // brick doubled
    expect(bandSurface(r, 'back', REF_BAND).absorption).toBeCloseTo(0.08, 9)
    expect(bandSurface(r, 'back', 5).absorption).toBeCloseTo(0.14, 9)
  })

  it('treble dies away faster than the mids in a treated room', () => {
    const d = diffuseBands(room('treated'), 0.0012, 2)
    expect(d.offsetsDb[REF_BAND]).toBeCloseTo(0, 9)
    expect(d.rt60S[6]).toBeLessThan(d.rt60S[REF_BAND])
    expect(d.rt60S[0]).toBeGreaterThan(d.rt60S[REF_BAND])
  })

  it('band air absorption follows the table, anchored at the project value', () => {
    expect(bandAirPerM(0.0012, REF_BAND)).toBe(0.0012)
    expect(bandAirPerM(0.0012, 6)).toBeCloseTo(0.0012 * 76.6 / 5, 9)
  })
})
