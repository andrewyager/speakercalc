/**
 * Geometry helpers. Positions are in metres, measured from the room's
 * bottom-left corner at floor level when viewed from above.
 * x runs across the room, y along it (away from the stage), z up.
 *
 * This file is the pattern for everything else in src/acoustics:
 * small pure functions, units in the doc comment, and a test file beside it.
 */

export interface Point {
  /** Metres across the room. */
  x: number
  /** Metres along the room. */
  y: number
}

export interface Point3 extends Point {
  /** Metres above the floor. */
  z: number
}

/** Straight-line distance between two points on the plan, in metres. */
export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/** Straight-line distance between two points in 3D, in metres. */
export function distance3(a: Point3, b: Point3): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
}

export const DEG = Math.PI / 180

/** Clamp a number into [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
