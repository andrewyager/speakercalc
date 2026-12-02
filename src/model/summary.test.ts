import { describe, expect, it } from 'vitest'
import { analysePoint, prepareSpeakers } from '../acoustics/simulate'
import { BUILT_IN_LIBRARY } from './library'
import { defaultProject, speakerStatuses, toSimSpeakers } from './project'
import { summarise } from './summary'

describe('simulation summary', () => {
  it('records listener levels, delays and RT60, and survives JSON', () => {
    const p = defaultProject()
    p.listeners.push({ id: 'l2', name: 'Front', x: 12, y: 6, z: 1.6 })
    const st = speakerStatuses(p, BUILT_IN_LIBRARY)
    const prepared = prepareSpeakers(p.room, toSimSpeakers(p, st), p.settings)
    const results = p.listeners.map((l) => analysePoint(prepared, { x: l.x, y: l.y, z: l.z }, p.settings))
    const s = summarise(p, st, results, { min: 80, max: 100 })
    expect(s.listeners).toHaveLength(2)
    expect(s.listeners[0].totalDb).toBeCloseTo(results[0].totalDb, 0)
    expect(s.spreadDb).toBeCloseTo(Math.abs(results[0].totalDb - results[1].totalDb), 0)
    expect(s.delays[0].delayMs).toBeCloseTo(st['delay-1'].delayMs, 0)
    expect(s.rt60SabineS).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(s))).toEqual(s)
  })

  it('stores silence as null, not Infinity', () => {
    const p = defaultProject()
    const s = summarise(p, {}, [null], null)
    expect(s.listeners[0].totalDb).toBeNull()
    expect(s.spreadDb).toBeNull()
  })
})
