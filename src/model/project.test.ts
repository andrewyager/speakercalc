import { describe, expect, it } from 'vitest'
import { delayTimeMs } from '../acoustics/sound'
import { BUILT_IN_LIBRARY } from './library'
import { defaultProject, readProject, speakerStatuses, toSimSpeakers } from './project'

describe('project', () => {
  it('the default project uses models that exist in the built-in library', () => {
    const p = defaultProject()
    const st = speakerStatuses(p, BUILT_IN_LIBRARY)
    expect(toSimSpeakers(p, st)).toHaveLength(p.speakers.length)
  })

  it('aligns a delay speaker at itself by default', () => {
    const p = defaultProject()
    const st = speakerStatuses(p, BUILT_IN_LIBRARY)
    const d = st['delay-1'].delay!
    expect(d.delayDistanceM).toBe(0)
    expect(st['delay-1'].delayMs).toBeCloseTo(delayTimeMs(d.mainDistanceM, 0, 20, 15), 6)
  })

  it('a manual delay overrides the calculated one', () => {
    const p = defaultProject()
    p.speakers[2].manualDelayMs = 42
    expect(speakerStatuses(p, BUILT_IN_LIBRARY)['delay-1'].delayMs).toBe(42)
  })

  it('warns when a speaker is driven past its rating', () => {
    const p = defaultProject()
    p.speakers[0].powerW = 5000
    expect(speakerStatuses(p, BUILT_IN_LIBRARY)['main-l'].warnings.join(' ')).toMatch(/continuous rating/)
  })

  it('reads its own saved file back', () => {
    const p = defaultProject()
    expect(readProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })

  it('rejects something that is not a project', () => {
    expect(() => readProject({ speakers: 3 })).toThrow(/project/)
  })
})
