/**
 * A small orbit camera for the 3D view: world points (metres, z up) to
 * screen pixels. Pure maths, no canvas.
 */
import type { Point3 } from '../acoustics/geometry'

export interface Camera {
  /** Turn around the vertical axis, degrees. 0 looks along +y (from the stage end). */
  yawDeg: number
  /** Angle above the horizon, degrees. 90 looks straight down. */
  pitchDeg: number
  /** Distance from the target, metres. */
  distance: number
  target: Point3
  fovDeg: number
}

export interface Projected {
  x: number
  y: number
  /** Distance in front of the camera, metres. Larger is further away. */
  depth: number
}

export type Projector = (p: Point3) => Projected | null

const NEAR = 0.1

export function makeProjector(cam: Camera, width: number, height: number): Projector {
  const yaw = (cam.yawDeg * Math.PI) / 180
  const pitch = (cam.pitchDeg * Math.PI) / 180
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const f = height / 2 / Math.tan((cam.fovDeg * Math.PI) / 360)
  return (p) => {
    const vx = p.x - cam.target.x
    const vy = p.y - cam.target.y
    const vz = p.z - cam.target.z
    // Turn the world so the camera always looks along +y before pitching.
    const x1 = vx * cy - vy * sy
    const y1 = vx * sy + vy * cy
    const depth = y1 * cp - vz * sp + cam.distance
    if (depth < NEAR) return null
    const up = y1 * sp + vz * cp
    return { x: width / 2 + (f * x1) / depth, y: height / 2 - (f * up) / depth, depth }
  }
}

/** A camera that fits a room of the given size. */
export function defaultCamera(widthM: number, lengthM: number, heightM: number): Camera {
  return {
    yawDeg: -30,
    pitchDeg: 35,
    distance: Math.max(widthM, lengthM, heightM) * 1.6,
    target: { x: widthM / 2, y: lengthM / 2, z: heightM * 0.3 },
    fovDeg: 45,
  }
}

export interface Ray {
  origin: Point3
  dir: Point3
}

/** The world ray through a screen pixel, from the camera. Inverse of makeProjector. */
export function screenRay(cam: Camera, width: number, height: number, sx: number, sy: number): Ray {
  const yaw = (cam.yawDeg * Math.PI) / 180
  const pitch = (cam.pitchDeg * Math.PI) / 180
  const cy = Math.cos(yaw)
  const sy_ = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const f = height / 2 / Math.tan((cam.fovDeg * Math.PI) / 360)
  const right = { x: cy, y: -sy_, z: 0 }
  const forward = { x: sy_ * cp, y: cy * cp, z: -sp }
  const up = { x: sy_ * sp, y: cy * sp, z: cp }
  const a = (sx - width / 2) / f
  const b = (height / 2 - sy) / f
  return {
    origin: {
      x: cam.target.x - cam.distance * forward.x,
      y: cam.target.y - cam.distance * forward.y,
      z: cam.target.z - cam.distance * forward.z,
    },
    dir: {
      x: forward.x + right.x * a + up.x * b,
      y: forward.y + right.y * a + up.y * b,
      z: forward.z + right.z * a + up.z * b,
    },
  }
}

/** Where a ray meets the horizontal plane at height z, if in front of the camera. */
export function intersectPlaneZ(ray: Ray, z: number): Point3 | null {
  if (ray.dir.z === 0) return null
  const t = (z - ray.origin.z) / ray.dir.z
  if (t <= 0) return null
  return { x: ray.origin.x + ray.dir.x * t, y: ray.origin.y + ray.dir.y * t, z }
}
