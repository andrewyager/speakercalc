import { describe, expect, it } from 'vitest'
import { imageSources } from './imageSources'
import { uniformRoom } from './room'

const room = uniformRoom(10, 20, 5, { absorption: 0.2, scattering: 0.1 })
const src = { x: 2, y: 3, z: 4 }

describe('image sources', () => {
  it('order 0 is just the speaker', () => {
    const images = imageSources(room, src, 0)
    expect(images).toHaveLength(1)
    expect(images[0].position).toEqual(src)
  })

  it('has six first-order images, one per surface', () => {
    expect(imageSources(room, src, 1).filter((i) => i.order === 1)).toHaveLength(6)
  })

  it('has 25 images up to order 2 and 63 up to order 3', () => {
    expect(imageSources(room, src, 2)).toHaveLength(25)
    expect(imageSources(room, src, 3)).toHaveLength(63)
  })

  it('mirrors the speaker below the floor', () => {
    const floor = imageSources(room, src, 1).find((i) => i.hits.floor === 1)!
    expect(floor.position).toEqual({ x: 2, y: 3, z: -4 })
    expect(floor.mirrored.z).toBe(true)
  })

  it('mirrors the speaker beyond the right wall', () => {
    const right = imageSources(room, src, 1).find((i) => i.hits.right === 1)!
    expect(right.position.x).toBeCloseTo(18, 6)
  })

  it('loses (1 − α)(1 − s) of energy at each bounce', () => {
    const keep = 0.8 * 0.9
    for (const image of imageSources(room, src, 3)) {
      expect(image.energyFactor).toBeCloseTo(keep ** image.order, 9)
    }
  })

  it('drops images that bounce off open air', () => {
    const open = { ...room, surfaces: { ...room.surfaces, ceiling: { absorption: 1, scattering: 0 } } }
    expect(imageSources(open, src, 1).some((i) => i.hits.ceiling > 0)).toBe(false)
  })
})
