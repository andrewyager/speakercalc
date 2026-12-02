import { describe, expect, it } from 'vitest'
import { findMaterial, matchPreset, MATERIALS, presetSurfaces, ROOM_PRESETS } from './materials'
import { sabineRt60, SURFACE_IDS, type Room } from './room'

const room = (id: string): Room => ({ widthM: 20, lengthM: 30, heightM: 8, surfaces: presetSurfaces(ROOM_PRESETS.find((p) => p.id === id)!) })

describe('materials', () => {
  it('every coefficient is between 0 and 1 and ids are unique', () => {
    for (const m of MATERIALS) {
      expect(m.absorption).toBeGreaterThanOrEqual(0)
      expect(m.absorption).toBeLessThanOrEqual(1)
      expect(m.scattering).toBeGreaterThanOrEqual(0)
      expect(m.scattering).toBeLessThanOrEqual(1)
    }
    expect(new Set(MATERIALS.map((m) => m.id)).size).toBe(MATERIALS.length)
  })
})

describe('room presets', () => {
  it('every preset names a known material for all six surfaces', () => {
    for (const p of ROOM_PRESETS) for (const id of SURFACE_IDS) expect(findMaterial(p.surfaces[id]), `${p.id} ${id}`).toBeDefined()
  })

  it('a preset applied is recognised, and an edit breaks the match', () => {
    const r = room('gym')
    expect(matchPreset(r.surfaces)?.id).toBe('gym')
    r.surfaces.floor = { ...r.surfaces.floor, absorption: 0.5 }
    expect(matchPreset(r.surfaces)).toBeUndefined()
  })

  it('hard rooms ring longer than treated ones', () => {
    const rt = (id: string) => sabineRt60(room(id), 0.0012)
    expect(rt('warehouse')).toBeGreaterThan(rt('school-hall'))
    expect(rt('school-hall')).toBeGreaterThan(rt('theatre'))
    expect(rt('theatre')).toBeGreaterThan(rt('treated'))
  })
})
