/**
 * Octave bands for the listening demo only. The planner's numbers stay at a
 * single broadband level (about 1 kHz, CLAUDE.md). Here we work out how much
 * louder or quieter each band of an arrival is than its 1 kHz level, so the
 * playback can sound like a real room: soft surfaces and air take the top end
 * out of reflections, and rough surfaces scatter more as the wavelength gets
 * shorter. Pure: numbers in, numbers out.
 */
import { findMaterial } from './materials'
import { clamp } from './geometry'
import { eyringRt60, meanAbsorption, meanScattering, totalSurfaceArea, SURFACE_IDS, type Room, type SurfaceId } from './room'
import { diffuseEnergyFactor } from './simulate'

/** Octave band centre frequencies, Hz. */
export const BAND_CENTRES = [125, 250, 500, 1000, 2000, 4000, 8000] as const
/** Index of the 1 kHz band: the band the planner works in. */
export const REF_BAND = 3

/**
 * Air absorption at 20 °C, 70 % RH (ISO 9613-1), dB per km, per band. The
 * project's air absorption m sets the 1 kHz value; the others scale with it.
 */
export const AIR_DB_PER_KM = [0.3, 1.1, 2.8, 5.0, 9.0, 22.9, 76.6] as const

/**
 * Scattering relative to its 1 kHz value. Scattering depends on surface
 * roughness against wavelength (34 cm at 1 kHz, 4 cm at 8 kHz), so it rises
 * with frequency. A generic rule, capped at 0.95.
 */
export const SCATTER_FACTOR = [0.3, 0.5, 0.7, 1, 1.3, 1.6, 2] as const

/** Air absorption m (1/m, intensity) in a band, from the project's 1 kHz value. */
export function bandAirPerM(airAbsorptionPerM: number, band: number): number {
  return airAbsorptionPerM * (AIR_DB_PER_KM[band] / AIR_DB_PER_KM[REF_BAND])
}

/**
 * Absorption and scattering of one surface in a band. A surface from a
 * material with band data follows that material's shape, scaled so the
 * 1 kHz band equals the surface's own (possibly edited) absorption. Custom
 * surfaces are flat.
 */
export function bandSurface(room: Room, id: SurfaceId, band: number): { absorption: number; scattering: number } {
  const s = room.surfaces[id]
  const m = s.materialId ? findMaterial(s.materialId) : undefined
  let absorption = s.absorption
  if (m?.bandAbsorption && m.bandAbsorption[REF_BAND] > 0) {
    absorption = s.absorption >= 1 ? 1 : clamp((m.bandAbsorption[band] * s.absorption) / m.bandAbsorption[REF_BAND], 0, 0.99)
  }
  return { absorption, scattering: clamp(s.scattering * SCATTER_FACTOR[band], 0, 0.95) }
}

/** The room with every surface's band values, for the RT60 and diffuse formulas. */
export function bandRoom(room: Room, band: number): Room {
  const surfaces = Object.fromEntries(
    SURFACE_IDS.map((id) => [id, { ...bandSurface(room, id, band), materialId: room.surfaces[id].materialId }]),
  ) as Room['surfaces']
  return { ...room, surfaces }
}

/** Energy kept by one bounce off a surface: (1 − α)(1 − s). */
function keep(room: Room, id: SurfaceId, band: number): number {
  const b = bandSurface(room, id, band)
  return (1 - b.absorption) * (1 - b.scattering)
}

/**
 * Level of an arrival in each band relative to its 1 kHz level, dB. Bounces
 * (`hits`, none for direct sound) and the extra air absorption over its path.
 */
export function arrivalBandOffsetsDb(
  room: Room,
  airAbsorptionPerM: number,
  pathM: number,
  hits?: Partial<Record<SurfaceId, number>>,
): number[] {
  const refAir = bandAirPerM(airAbsorptionPerM, REF_BAND)
  return BAND_CENTRES.map((_, b) => {
    let db = -10 * Math.log10(Math.E) * (bandAirPerM(airAbsorptionPerM, b) - refAir) * pathM
    if (hits) {
      for (const id of SURFACE_IDS) {
        const k = hits[id] ?? 0
        if (k === 0) continue
        const kb = keep(room, id, b)
        const kr = keep(room, id, REF_BAND)
        db += kb <= 0 ? -Infinity : kr <= 0 ? 0 : 10 * k * Math.log10(kb / kr)
      }
    }
    return db
  })
}

export interface BandDiffuse {
  /** Diffuse level in each band relative to the 1 kHz diffuse level, dB. */
  offsetsDb: number[]
  /** Reverberation time in each band (Eyring), s. */
  rt60S: number[]
}

/** The diffuse field in each band: D from the band's mean absorption and scattering, and its RT60. */
export function diffuseBands(room: Room, airAbsorptionPerM: number, reflectionOrder: number): BandDiffuse {
  const s = totalSurfaceArea(room)
  const levels = BAND_CENTRES.map((_, b) => {
    const r = bandRoom(room, b)
    const d = diffuseEnergyFactor(meanAbsorption(r, bandAirPerM(airAbsorptionPerM, b)), meanScattering(r), reflectionOrder)
    return d > 0 ? 10 * Math.log10((4 * d) / s) : -Infinity
  })
  return {
    offsetsDb: levels.map((l) => l - levels[REF_BAND]),
    rt60S: BAND_CENTRES.map((_, b) => eyringRt60(bandRoom(room, b), bandAirPerM(airAbsorptionPerM, b))),
  }
}
