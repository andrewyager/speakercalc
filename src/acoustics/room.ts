/**
 * The rectangular room: sizes, surfaces and reverberation time.
 * Metres, square metres, cubic metres, seconds.
 */
import { clamp } from './geometry'

export type SurfaceId = 'floor' | 'ceiling' | 'front' | 'back' | 'left' | 'right'

export const SURFACE_IDS: readonly SurfaceId[] = ['floor', 'ceiling', 'front', 'back', 'left', 'right']

export interface Surface {
  /** Fraction absorbed per bounce, 0 to 1. */
  absorption: number
  /** Fraction of reflected energy scattered, 0 to 1. */
  scattering: number
  /** Material preset the values came from, if any. */
  materialId?: string
}

export interface Room {
  /** Size along x. */
  widthM: number
  /** Size along y. Stage end is y = 0 ("front"). */
  lengthM: number
  /** Size along z. */
  heightM: number
  surfaces: Record<SurfaceId, Surface>
}

/** Mean absorption is kept in this range so the diffuse maths stays finite. */
export const MIN_MEAN_ABSORPTION = 0.01

export function roomVolume(room: Room): number {
  return room.widthM * room.lengthM * room.heightM
}

export function surfaceAreas(room: Room): Record<SurfaceId, number> {
  const { widthM: w, lengthM: l, heightM: h } = room
  return { floor: w * l, ceiling: w * l, front: w * h, back: w * h, left: l * h, right: l * h }
}

export function totalSurfaceArea(room: Room): number {
  const a = surfaceAreas(room)
  return SURFACE_IDS.reduce((sum, id) => sum + a[id], 0)
}

/** Total absorption in m² sabins, including air: Σ Sα + 4mV. */
export function absorptionArea(room: Room, airAbsorptionPerM = 0): number {
  const a = surfaceAreas(room)
  const surfaces = SURFACE_IDS.reduce((sum, id) => sum + a[id] * room.surfaces[id].absorption, 0)
  return surfaces + 4 * airAbsorptionPerM * roomVolume(room)
}

/** Area-weighted mean absorption including air, clamped to [0.01, 1]. */
export function meanAbsorption(room: Room, airAbsorptionPerM = 0): number {
  return clamp(absorptionArea(room, airAbsorptionPerM) / totalSurfaceArea(room), MIN_MEAN_ABSORPTION, 1)
}

/** Area-weighted mean scattering coefficient. */
export function meanScattering(room: Room): number {
  const a = surfaceAreas(room)
  const sum = SURFACE_IDS.reduce((s, id) => s + a[id] * room.surfaces[id].scattering, 0)
  return sum / totalSurfaceArea(room)
}

/** Sabine RT60 in seconds: 0.161 V / A. */
export function sabineRt60(room: Room, airAbsorptionPerM = 0): number {
  return (0.161 * roomVolume(room)) / (meanAbsorption(room, airAbsorptionPerM) * totalSurfaceArea(room))
}

/** Eyring RT60 in seconds: 0.161 V / (−S ln(1 − ᾱ)). Zero when ᾱ = 1. */
export function eyringRt60(room: Room, airAbsorptionPerM = 0): number {
  const alpha = meanAbsorption(room, airAbsorptionPerM)
  if (alpha >= 1) return 0
  return (0.161 * roomVolume(room)) / (-totalSurfaceArea(room) * Math.log(1 - alpha))
}

/** A room with the same surface on all six sides. Handy for tests. */
export function uniformRoom(widthM: number, lengthM: number, heightM: number, surface: Surface): Room {
  const surfaces = Object.fromEntries(SURFACE_IDS.map((id) => [id, { ...surface }])) as Record<SurfaceId, Surface>
  return { widthM, lengthM, heightM, surfaces }
}
