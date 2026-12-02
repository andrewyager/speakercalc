import { describe, expect, it } from 'vitest'
import { intersectPlaneZ, makeProjector, screenRay, type Camera } from './camera'

const cam: Camera = { yawDeg: 0, pitchDeg: 90, distance: 50, target: { x: 10, y: 10, z: 0 }, fovDeg: 60 }

describe('3D camera', () => {
  it('puts the target in the middle of the screen', () => {
    const p = makeProjector(cam, 800, 600)(cam.target)!
    expect(p.x).toBeCloseTo(400, 6)
    expect(p.y).toBeCloseTo(300, 6)
    expect(p.depth).toBeCloseTo(50, 6)
  })

  it('looking straight down, +x is right and +y is up the screen', () => {
    const project = makeProjector(cam, 800, 600)
    expect(project({ x: 15, y: 10, z: 0 })!.x).toBeGreaterThan(400)
    expect(project({ x: 10, y: 15, z: 0 })!.y).toBeLessThan(300)
  })

  it('higher points are closer when looking down', () => {
    const project = makeProjector(cam, 800, 600)
    expect(project({ x: 10, y: 10, z: 5 })!.depth).toBeLessThan(50)
  })

  it('from a low angle, nearer floor points sit lower on screen', () => {
    const project = makeProjector({ ...cam, pitchDeg: 30 }, 800, 600)
    expect(project({ x: 10, y: 5, z: 0 })!.y).toBeGreaterThan(project({ x: 10, y: 15, z: 0 })!.y)
  })

  it('hides points behind the camera', () => {
    const project = makeProjector({ ...cam, pitchDeg: 0, distance: 5 }, 800, 600)
    expect(project({ x: 10, y: -10, z: 0 })).toBeNull()
  })
})

describe('clicking into the 3D view', () => {
  it('a click on a projected point leads back to that point on its plane', () => {
    const c: Camera = { yawDeg: -35, pitchDeg: 30, distance: 60, target: { x: 12, y: 20, z: 2 }, fovDeg: 45 }
    const world = { x: 7.5, y: 31, z: 1.6 }
    const p = makeProjector(c, 900, 600)(world)!
    const hit = intersectPlaneZ(screenRay(c, 900, 600, p.x, p.y), 1.6)!
    expect(hit.x).toBeCloseTo(world.x, 6)
    expect(hit.y).toBeCloseTo(world.y, 6)
  })

  it('a ray pointing up never meets the floor', () => {
    const c: Camera = { yawDeg: 0, pitchDeg: 5, distance: 20, target: { x: 0, y: 0, z: 2 }, fovDeg: 45 }
    expect(intersectPlaneZ(screenRay(c, 800, 600, 400, 0), 0)).toBeNull()
  })
})
