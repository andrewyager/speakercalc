/**
 * Typical mid-frequency (about 500 Hz to 1 kHz) absorption and scattering
 * coefficients. Rounded published values, for planning only. Every surface
 * in a project can be edited, so these are starting points, not truth.
 */
export interface Material {
  id: string
  name: string
  /** Fraction of energy absorbed at each bounce, 0 to 1. */
  absorption: number
  /** Fraction of reflected energy scattered rather than mirrored, 0 to 1. */
  scattering: number
}

export const MATERIALS: readonly Material[] = [
  { id: 'open-air', name: 'Open air (no surface)', absorption: 1, scattering: 0 },
  { id: 'concrete', name: 'Concrete, painted', absorption: 0.02, scattering: 0.05 },
  { id: 'brick', name: 'Brick, unglazed', absorption: 0.04, scattering: 0.1 },
  { id: 'plasterboard', name: 'Plasterboard on studs', absorption: 0.05, scattering: 0.1 },
  { id: 'glass', name: 'Glass window', absorption: 0.03, scattering: 0.05 },
  { id: 'timber-floor', name: 'Timber floor', absorption: 0.07, scattering: 0.1 },
  { id: 'plywood', name: 'Plywood panelling', absorption: 0.1, scattering: 0.1 },
  { id: 'carpet', name: 'Carpet on concrete', absorption: 0.3, scattering: 0.1 },
  { id: 'curtain', name: 'Heavy curtains, draped', absorption: 0.55, scattering: 0.4 },
  { id: 'acoustic-tile', name: 'Acoustic ceiling tile', absorption: 0.7, scattering: 0.1 },
  { id: 'audience', name: 'Audience, seated', absorption: 0.8, scattering: 0.7 },
  { id: 'audience-standing', name: 'Audience, standing', absorption: 0.7, scattering: 0.6 },
]

export function findMaterial(id: string): Material | undefined {
  return MATERIALS.find((m) => m.id === id)
}
