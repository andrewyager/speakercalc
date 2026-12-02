import { describe, expect, it } from 'vitest'
import { distance, distance3 } from './geometry'

describe('distance', () => {
  it('is 5 m across a 3 m by 4 m right triangle', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBeCloseTo(5, 6)
  })

  it('is 0 m from a point to itself', () => {
    expect(distance({ x: 2, y: 7 }, { x: 2, y: 7 })).toBe(0)
  })

  it('is the same in both directions', () => {
    const a = { x: 1, y: 1 }
    const b = { x: 6, y: 13 }
    expect(distance(a, b)).toBeCloseTo(distance(b, a), 6)
  })
})

describe('distance3', () => {
  it('is 3 m along the diagonal of a 1, 2, 2 box', () => {
    expect(distance3({ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 2 })).toBeCloseTo(3, 6)
  })

  it('matches the plan distance when both points are at the same height', () => {
    expect(distance3({ x: 0, y: 0, z: 1.5 }, { x: 3, y: 4, z: 1.5 })).toBeCloseTo(5, 6)
  })
})
