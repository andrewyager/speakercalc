/**
 * How loud a speaker is off its axis. Angles in degrees, levels in dB
 * relative to on-axis (0 or negative). See CLAUDE.md "Directivity".
 */
import { DEG, clamp, type Point3 } from './geometry'

export interface PolarPoint {
  /** Angle off axis, 0 to 180 degrees. */
  angleDeg: number
  /** Level relative to on axis, dB (usually 0 or negative). */
  db: number
}

export interface PolarData {
  horizontal: PolarPoint[]
  vertical: PolarPoint[]
}

export interface DirectivitySpec {
  coverageHorizontalDeg: number
  coverageVerticalDeg: number
  /** Lowest level relative to on axis, e.g. −25 dB behind the box. */
  rearRejectionDb?: number
  /** Measured data. When present it is used instead of the coverage angles. */
  polar?: PolarData
}

export const DEFAULT_REAR_REJECTION_DB = -25

/** Orientation of a placed speaker. */
export interface Aim {
  /** 0° points along +y (down the room); positive turns towards +x. */
  azimuthDeg: number
  /** Degrees downwards from horizontal. */
  tiltDeg: number
}

/**
 * Directivity factor Q from −6 dB coverage angles:
 * Q = 180 / asin(sin(H/2)·sin(V/2)), angles in degrees, each capped at 180.
 * Full 360 × 360 coverage is an omni, Q = 1.
 */
export function directivityQ(coverageHorizontalDeg: number, coverageVerticalDeg: number): number {
  if (coverageHorizontalDeg >= 360 && coverageVerticalDeg >= 360) return 1
  const h = clamp(coverageHorizontalDeg, 1, 180) / 2
  const v = clamp(coverageVerticalDeg, 1, 180) / 2
  const inner = Math.asin(Math.sin(h * DEG) * Math.sin(v * DEG)) / DEG
  return Math.max(1, 180 / inner)
}

/** Directivity index in dB: 10 log10(Q). */
export function directivityIndexDb(q: number): number {
  return 10 * Math.log10(q)
}

/** Coverage-angle model for one plane: −6 dB at the coverage edge, quadratic in angle. */
export function coverageAttenuationDb(offAxisDeg: number, coverageDeg: number): number {
  if (coverageDeg >= 360) return 0
  const half = Math.max(coverageDeg, 1) / 2
  return -6 * (offAxisDeg / half) ** 2
}

/** Linear interpolation in a polar table. Beyond the table, the nearest end value. */
export function interpolatePolar(points: readonly PolarPoint[], angleDeg: number): number {
  if (points.length === 0) return 0
  const sorted = [...points].sort((a, b) => a.angleDeg - b.angleDeg)
  if (angleDeg <= sorted[0].angleDeg) return sorted[0].db
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1]
    const b = sorted[i]
    if (angleDeg <= b.angleDeg) {
      const t = (angleDeg - a.angleDeg) / (b.angleDeg - a.angleDeg || 1)
      return a.db + t * (b.db - a.db)
    }
  }
  return sorted[sorted.length - 1].db
}

/**
 * Attenuation in dB for a horizontal and a vertical off-axis angle.
 * The two planes add, floored at the rear rejection.
 */
export function offAxisAttenuationDb(
  spec: DirectivitySpec,
  horizontalDeg: number,
  verticalDeg: number,
): number {
  const floor = spec.rearRejectionDb ?? DEFAULT_REAR_REJECTION_DB
  let att: number
  if (spec.polar && (spec.polar.horizontal.length > 0 || spec.polar.vertical.length > 0)) {
    att = interpolatePolar(spec.polar.horizontal, horizontalDeg) +
      interpolatePolar(spec.polar.vertical, verticalDeg)
  } else {
    att = coverageAttenuationDb(horizontalDeg, spec.coverageHorizontalDeg) +
      coverageAttenuationDb(verticalDeg, spec.coverageVerticalDeg)
  }
  return Math.max(att, floor) + 0 // + 0 turns −0 into 0
}

/** Unit vector a speaker points along. */
export function aimVector(aim: Aim): Point3 {
  const a = aim.azimuthDeg * DEG
  const t = aim.tiltDeg * DEG
  return { x: Math.sin(a) * Math.cos(t), y: Math.cos(a) * Math.cos(t), z: -Math.sin(t) }
}

/**
 * Off-axis angles from a speaker to a target, in degrees.
 * horizontal: 0 to 180 around the speaker's own vertical axis.
 * vertical: 0 to 90 above or below the speaker's own horizontal plane.
 */
export function offAxisAngles(from: Point3, aim: Aim, to: Point3): { horizontalDeg: number; verticalDeg: number } {
  const a = aim.azimuthDeg * DEG
  const t = aim.tiltDeg * DEG
  const vx = to.x - from.x
  const vy = to.y - from.y
  const vz = to.z - from.z
  const fwd = vx * Math.sin(a) * Math.cos(t) + vy * Math.cos(a) * Math.cos(t) - vz * Math.sin(t)
  const side = vx * Math.cos(a) - vy * Math.sin(a)
  const up = vx * Math.sin(a) * Math.sin(t) + vy * Math.cos(a) * Math.sin(t) + vz * Math.cos(t)
  if (fwd === 0 && side === 0 && up === 0) return { horizontalDeg: 0, verticalDeg: 0 }
  return {
    horizontalDeg: Math.abs(Math.atan2(side, fwd)) / DEG,
    verticalDeg: Math.abs(Math.atan2(up, Math.hypot(fwd, side))) / DEG,
  }
}

/**
 * Aim that points a speaker straight at a target: azimuth from +y towards +x,
 * tilt positive downwards. Degrees. A target at the speaker gives 0, 0.
 */
export function aimAt(from: Point3, to: Point3): Aim {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dz = to.z - from.z
  const flat = Math.hypot(dx, dy)
  if (flat === 0 && dz === 0) return { azimuthDeg: 0, tiltDeg: 0 }
  return {
    azimuthDeg: (flat === 0 ? 0 : Math.atan2(dx, dy) / DEG) + 0,
    tiltDeg: Math.atan2(-dz, flat) / DEG + 0,
  }
}

/** Azimuth in degrees normalised to (−180, 180]. */
export function normaliseAzimuth(deg: number): number {
  const a = ((((deg + 180) % 360) + 360) % 360) - 180
  return a === -180 ? 180 : a + 0
}

/** A speaker's own axes: forward (f), right (r) and up (u), as unit vectors. */
export function aimBasis(aim: Aim): { f: Point3; r: Point3; u: Point3 } {
  const a = aim.azimuthDeg * DEG
  const t = aim.tiltDeg * DEG
  return {
    f: { x: Math.sin(a) * Math.cos(t), y: Math.cos(a) * Math.cos(t), z: -Math.sin(t) },
    r: { x: Math.cos(a), y: -Math.sin(a), z: 0 },
    u: { x: Math.sin(a) * Math.sin(t), y: Math.cos(a) * Math.sin(t), z: Math.cos(t) },
  }
}

/**
 * World direction for angles off a speaker's axis: h across (positive to the
 * speaker's right), v up (positive above its axis). Inverse of offAxisAngles.
 */
export function directionOffAxis(aim: Aim, hDeg: number, vDeg: number): Point3 {
  const { f, r, u } = aimBasis(aim)
  const ch = Math.cos(hDeg * DEG)
  const sh = Math.sin(hDeg * DEG)
  const cv = Math.cos(vDeg * DEG)
  const sv = Math.sin(vDeg * DEG)
  const fw = cv * ch
  const sd = cv * sh
  return {
    x: f.x * fw + r.x * sd + u.x * sv,
    y: f.y * fw + r.y * sd + u.y * sv,
    z: f.z * fw + r.z * sd + u.z * sv,
  }
}

/**
 * Directions around the −6 dB edge of the coverage-angle model: the ellipse
 * h = (H/2)·cos φ, v = (V/2)·sin φ, where the attenuation is exactly −6 dB.
 * Half-angles are capped at 85° so the edge stays in front of the box.
 */
export function coverageRim(aim: Aim, coverageHorizontalDeg: number, coverageVerticalDeg: number, steps = 48): Point3[] {
  const hh = Math.min(coverageHorizontalDeg / 2, 85)
  const vv = Math.min(coverageVerticalDeg / 2, 85)
  const out: Point3[] = []
  for (let k = 0; k < steps; k++) {
    const phi = (2 * Math.PI * k) / steps
    out.push(directionOffAxis(aim, hh * Math.cos(phi), vv * Math.sin(phi)))
  }
  return out
}

export interface Footprint {
  /** Where each rim direction meets the plane, or reaches `maxRangeM` if it never does. */
  outline: Point3[]
  /** Whether each outline point is a real hit on the plane. */
  hits: boolean[]
  /** Where the speaker's axis meets the plane, if it points down to it. */
  aimPoint: Point3 | null
}

/**
 * The −6 dB coverage footprint on a horizontal plane at `planeZ`, e.g. the
 * listening height. Directions that never reach the plane stop at `maxRangeM`.
 */
export function coverageFootprint(
  position: Point3,
  aim: Aim,
  coverageHorizontalDeg: number,
  coverageVerticalDeg: number,
  planeZ: number,
  maxRangeM: number,
  steps = 48,
): Footprint {
  const reach = (d: Point3): { p: Point3; hit: boolean } => {
    const dz = planeZ - position.z
    const t = d.z !== 0 ? dz / d.z : Infinity
    if (t > 0 && Math.hypot(d.x * t, d.y * t, d.z * t) <= maxRangeM) {
      return { p: { x: position.x + d.x * t, y: position.y + d.y * t, z: planeZ }, hit: true }
    }
    const len = maxRangeM / Math.hypot(d.x, d.y, d.z)
    return { p: { x: position.x + d.x * len, y: position.y + d.y * len, z: position.z + d.z * len }, hit: false }
  }
  const rim = coverageRim(aim, coverageHorizontalDeg, coverageVerticalDeg, steps).map(reach)
  const axis = reach(aimVector(aim))
  return { outline: rim.map((r) => r.p), hits: rim.map((r) => r.hit), aimPoint: axis.hit ? axis.p : null }
}
