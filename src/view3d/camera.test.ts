import { describe, expect, it } from 'vitest'
import { makeProjector, type Camera } from './camera'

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
