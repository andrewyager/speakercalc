/**
 * Image-source method for a rectangular room (Allen & Berkley). Each wall
 * bounce is replaced by a mirror image of the speaker outside the room.
 * Positions in metres.
 */
import type { Point3 } from './geometry'
import { SURFACE_IDS, type Room, type SurfaceId } from './room'

export const MAX_REFLECTION_ORDER = 4

export interface ImageSource {
  position: Point3
  /** Number of bounces, 0 for the speaker itself. */
  order: number
  /** Bounces off each surface. */
  hits: Record<SurfaceId, number>
  /** Whether the image is mirrored along each axis (odd bounce count on that axis). */
  mirrored: { x: boolean; y: boolean; z: boolean }
  /** Fraction of energy left after all bounces: Π ((1 − α)(1 − s))^hits. */
  energyFactor: number
}

interface AxisImage {
  coord: number
  low: number
  high: number
  mirrored: boolean
}

/** Images along one axis of length L: x = (1 − 2q)s + 2nL; hits at 0: |n − q|, at L: |n|. */
function axisImages(source: number, length: number, maxOrder: number): AxisImage[] {
  const out: AxisImage[] = []
  for (let n = -maxOrder; n <= maxOrder; n++) {
    for (const q of [0, 1]) {
      const low = Math.abs(n - q)
      const high = Math.abs(n)
      if (low + high > maxOrder) continue
      out.push({ coord: (1 - 2 * q) * source + 2 * n * length, low, high, mirrored: q === 1 })
    }
  }
  return out
}

/** Every image source up to a reflection order, including the speaker itself (order 0). */
export function imageSources(room: Room, source: Point3, maxOrder: number): ImageSource[] {
  const order = Math.max(0, Math.min(MAX_REFLECTION_ORDER, Math.floor(maxOrder)))
  const xs = axisImages(source.x, room.widthM, order)
  const ys = axisImages(source.y, room.lengthM, order)
  const zs = axisImages(source.z, room.heightM, order)
  const keep = Object.fromEntries(
    SURFACE_IDS.map((id) => [id, (1 - room.surfaces[id].absorption) * (1 - room.surfaces[id].scattering)]),
  ) as Record<SurfaceId, number>

  const out: ImageSource[] = []
  for (const ix of xs) {
    for (const iy of ys) {
      for (const iz of zs) {
        const total = ix.low + ix.high + iy.low + iy.high + iz.low + iz.high
        if (total > order) continue
        const hits: Record<SurfaceId, number> = {
          left: ix.low, right: ix.high, front: iy.low, back: iy.high, floor: iz.low, ceiling: iz.high,
        }
        let energyFactor = 1
        for (const id of SURFACE_IDS) {
          if (hits[id] > 0) energyFactor *= keep[id] ** hits[id]
        }
        if (total > 0 && energyFactor <= 0) continue
        out.push({
          position: { x: ix.coord, y: iy.coord, z: iz.coord },
          order: total,
          hits,
          mirrored: { x: ix.mirrored, y: iy.mirrored, z: iz.mirrored },
          energyFactor,
        })
      }
    }
  }
  return out.sort((a, b) => a.order - b.order)
}

export interface ReflectionPath {
  surface: SurfaceId
  /** Where the sound hits the surface. */
  point: Point3
  /** Total path length speaker → surface → listener, metres. */
  lengthM: number
  /** Energy kept at the bounce: (1 − α)(1 − s). */
  energyFactor: number
}

/**
 * First-order reflection paths from a speaker to a listener: one per
 * surface that reflects anything. The bounce point is where the line from
 * the image source to the listener crosses that surface.
 */
export function firstOrderPaths(room: Room, source: Point3, listener: Point3): ReflectionPath[] {
  const out: ReflectionPath[] = []
  for (const image of imageSources(room, source, 1)) {
    if (image.order !== 1) continue
    const surface = SURFACE_IDS.find((id) => image.hits[id] === 1)!
    const axis = surface === 'left' || surface === 'right' ? 'x' : surface === 'front' || surface === 'back' ? 'y' : 'z'
    const plane = { left: 0, right: room.widthM, front: 0, back: room.lengthM, floor: 0, ceiling: room.heightM }[surface]
    const span = listener[axis] - image.position[axis]
    if (span === 0) continue
    const t = (plane - image.position[axis]) / span
    if (t < 0 || t > 1) continue
    const point = {
      x: image.position.x + t * (listener.x - image.position.x),
      y: image.position.y + t * (listener.y - image.position.y),
      z: image.position.z + t * (listener.z - image.position.z),
    }
    const lengthM = Math.hypot(listener.x - image.position.x, listener.y - image.position.y, listener.z - image.position.z)
    out.push({ surface, point, lengthM, energyFactor: image.energyFactor })
  }
  return out
}
