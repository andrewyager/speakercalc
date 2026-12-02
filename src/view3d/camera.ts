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
