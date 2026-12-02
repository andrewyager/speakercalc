/**
 * Typical mid-frequency (about 500 Hz to 1 kHz) absorption and scattering
 * coefficients. Rounded published values, for planning only. Every surface
 * in a project can be edited, so these are starting points, not truth.
 */
import { SURFACE_IDS, type Surface, type SurfaceId } from './room'

export interface Material {
  id: string
  name: string
  /** Fraction of energy absorbed at each bounce, 0 to 1. */
  absorption: number
  /** Fraction of reflected energy scattered rather than mirrored, 0 to 1. */
  scattering: number
  /**
   * Absorption in the octave bands 125, 250, 500, 1k, 2k, 4k, 8k Hz (bands.ts).
   * The 1 kHz entry equals `absorption`. Typical published values, rounded.
   */
  bandAbsorption?: readonly number[]
}

export const MATERIALS: readonly Material[] = [
  { id: 'open-air', name: 'Open air (no surface)', absorption: 1, scattering: 0, bandAbsorption: [1, 1, 1, 1, 1, 1, 1] },
  { id: 'concrete', name: 'Concrete, painted', absorption: 0.02, scattering: 0.05, bandAbsorption: [0.01, 0.01, 0.015, 0.02, 0.02, 0.02, 0.03] },
  { id: 'brick', name: 'Brick, unglazed', absorption: 0.04, scattering: 0.1, bandAbsorption: [0.03, 0.03, 0.03, 0.04, 0.05, 0.07, 0.07] },
  { id: 'plasterboard', name: 'Plasterboard on studs', absorption: 0.05, scattering: 0.1, bandAbsorption: [0.29, 0.1, 0.06, 0.05, 0.07, 0.09, 0.09] },
  { id: 'glass', name: 'Glass window', absorption: 0.03, scattering: 0.05, bandAbsorption: [0.18, 0.06, 0.04, 0.03, 0.02, 0.02, 0.02] },
  { id: 'timber-floor', name: 'Timber floor', absorption: 0.07, scattering: 0.1, bandAbsorption: [0.15, 0.11, 0.1, 0.07, 0.06, 0.07, 0.07] },
  { id: 'plywood', name: 'Plywood panelling', absorption: 0.1, scattering: 0.1, bandAbsorption: [0.28, 0.22, 0.17, 0.1, 0.1, 0.11, 0.11] },
  { id: 'carpet', name: 'Carpet on concrete', absorption: 0.3, scattering: 0.1, bandAbsorption: [0.02, 0.06, 0.14, 0.3, 0.55, 0.65, 0.65] },
  { id: 'curtain', name: 'Heavy curtains, draped', absorption: 0.55, scattering: 0.4, bandAbsorption: [0.1, 0.3, 0.45, 0.55, 0.65, 0.7, 0.7] },
  { id: 'acoustic-tile', name: 'Acoustic ceiling tile', absorption: 0.7, scattering: 0.1, bandAbsorption: [0.5, 0.7, 0.6, 0.7, 0.7, 0.5, 0.5] },
  { id: 'audience', name: 'Audience, seated', absorption: 0.8, scattering: 0.7, bandAbsorption: [0.5, 0.65, 0.75, 0.8, 0.85, 0.85, 0.85] },
  { id: 'audience-standing', name: 'Audience, standing', absorption: 0.7, scattering: 0.6, bandAbsorption: [0.4, 0.55, 0.65, 0.7, 0.75, 0.75, 0.75] },
  { id: 'stone', name: 'Stone or marble', absorption: 0.02, scattering: 0.1, bandAbsorption: [0.01, 0.01, 0.015, 0.02, 0.02, 0.02, 0.03] },
  { id: 'metal-roof', name: 'Corrugated metal roof', absorption: 0.06, scattering: 0.3, bandAbsorption: [0.15, 0.1, 0.08, 0.06, 0.05, 0.05, 0.05] },
  { id: 'seats-empty', name: 'Upholstered seats, empty', absorption: 0.6, scattering: 0.6, bandAbsorption: [0.45, 0.55, 0.58, 0.6, 0.62, 0.62, 0.62] },
  { id: 'grass', name: 'Grass or soft ground', absorption: 0.3, scattering: 0.3, bandAbsorption: [0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.55] },
  // Sound mostly passes through fabric; what leaves the room counts as absorbed.
  { id: 'tent-fabric', name: 'Marquee fabric (sound passes through)', absorption: 0.6, scattering: 0.1, bandAbsorption: [0.65, 0.65, 0.6, 0.6, 0.6, 0.6, 0.6] },
]

export function findMaterial(id: string): Material | undefined {
  return MATERIALS.find((m) => m.id === id)
}

/** A room type: a material for each of the six surfaces. Starting points, not measurements. */
export interface RoomPreset {
  id: string
  name: string
  /** What it sounds like, for the picker. */
  character: string
  surfaces: Record<SurfaceId, string>
}

export const ROOM_PRESETS: readonly RoomPreset[] = [
  {
    id: 'event-hall', name: 'Event hall (default)', character: 'standing crowd, plaster and brick',
    surfaces: { floor: 'audience-standing', ceiling: 'plasterboard', front: 'curtain', back: 'brick', left: 'plasterboard', right: 'plasterboard' },
  },
  {
    id: 'school-hall', name: 'School hall, empty', character: 'hard and lively',
    surfaces: { floor: 'timber-floor', ceiling: 'plasterboard', front: 'curtain', back: 'brick', left: 'brick', right: 'brick' },
  },
  {
    id: 'gym', name: 'Gymnasium', character: 'very live, long echoes',
    surfaces: { floor: 'timber-floor', ceiling: 'metal-roof', front: 'concrete', back: 'concrete', left: 'concrete', right: 'concrete' },
  },
  {
    id: 'warehouse', name: 'Concrete warehouse', character: 'the hardest case',
    surfaces: { floor: 'concrete', ceiling: 'metal-roof', front: 'concrete', back: 'concrete', left: 'concrete', right: 'concrete' },
  },
  {
    id: 'church', name: 'Church or cathedral', character: 'stone, very long reverb',
    surfaces: { floor: 'stone', ceiling: 'plywood', front: 'stone', back: 'stone', left: 'stone', right: 'stone' },
  },
  {
    id: 'theatre', name: 'Theatre, full', character: 'controlled, seated audience',
    surfaces: { floor: 'audience', ceiling: 'plasterboard', front: 'curtain', back: 'curtain', left: 'plywood', right: 'plywood' },
  },
  {
    id: 'club', name: 'Club or bar', character: 'treated ceiling, hard walls',
    surfaces: { floor: 'audience-standing', ceiling: 'acoustic-tile', front: 'plasterboard', back: 'curtain', left: 'plasterboard', right: 'plasterboard' },
  },
  {
    id: 'treated', name: 'Treated room', character: 'dead: almost no reflections',
    surfaces: { floor: 'carpet', ceiling: 'acoustic-tile', front: 'curtain', back: 'curtain', left: 'curtain', right: 'curtain' },
  },
  {
    id: 'marquee', name: 'Marquee on grass', character: 'sound escapes through the walls',
    surfaces: { floor: 'grass', ceiling: 'tent-fabric', front: 'tent-fabric', back: 'tent-fabric', left: 'tent-fabric', right: 'tent-fabric' },
  },
  {
    id: 'outdoor', name: 'Outdoor stage', character: 'open air; only the ground and the stage shell reflect',
    surfaces: { floor: 'grass', ceiling: 'open-air', front: 'plywood', back: 'open-air', left: 'open-air', right: 'open-air' },
  },
]

/** The six surfaces for a preset. */
export function presetSurfaces(preset: RoomPreset): Record<SurfaceId, Surface> {
  const out = {} as Record<SurfaceId, Surface>
  for (const id of SURFACE_IDS) {
    const m = findMaterial(preset.surfaces[id])!
    out[id] = { absorption: m.absorption, scattering: m.scattering, materialId: m.id }
  }
  return out
}

/** The preset a room's surfaces exactly match, if any. */
export function matchPreset(surfaces: Record<SurfaceId, Surface>): RoomPreset | undefined {
  return ROOM_PRESETS.find((p) => SURFACE_IDS.every((id) => {
    const m = findMaterial(p.surfaces[id])!
    const s = surfaces[id]
    return s.materialId === m.id && s.absorption === m.absorption && s.scattering === m.scattering
  }))
}
