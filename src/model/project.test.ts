import { describe, expect, it } from 'vitest'
import { matchPreset } from '../acoustics/materials'
import { delayTimeMs } from '../acoustics/sound'
import { simulateGrid } from '../acoustics/simulate'
import { BUILT_IN_LIBRARY, REAL_LIBRARY } from './library'
import { defaultProject, readProject, speakerStatuses, toSimSpeakers } from './project'

describe('project', () => {
  it('the default project uses models that exist in the built-in library', () => {
    const p = defaultProject()
    const st = speakerStatuses(p, BUILT_IN_LIBRARY)
    expect(toSimSpeakers(p, st)).toHaveLength(p.speakers.length)
  })

  it('aligns a delay speaker at itself with a fixed offset', () => {
    const p = defaultProject()
    p.settings.offsetMode = 'fixed'
    const st = speakerStatuses(p, BUILT_IN_LIBRARY)
    const d = st['delay-1'].delay!
    expect(d.delayDistanceM).toBe(0)
    expect(st['delay-1'].delayMs).toBeCloseTo(delayTimeMs(d.mainDistanceM, 0, 20, 15), 6)
  })

  it('chooses the offset from the level in auto mode (the default)', () => {
    const p = defaultProject()
    const st = speakerStatuses(p, BUILT_IN_LIBRARY)['delay-1']
    expect(st.auto).toBeDefined()
    expect(st.delay!.offsetMs).toBe(st.auto!.offsetMs)
    expect(st.delayMs).toBeCloseTo(st.auto!.delayMs, 9)
    // Turning the delay speaker up 6 dB needs at least as much gap.
    p.speakers[2].powerW *= 4
    const louder = speakerStatuses(p, BUILT_IN_LIBRARY)['delay-1']
    expect(louder.auto!.levelDiffDb - st.auto!.levelDiffDb).toBeCloseTo(6.02, 1)
    expect(louder.delayMs).toBeGreaterThanOrEqual(st.delayMs)
  })

  it('a manual delay overrides the calculated one', () => {
    const p = defaultProject()
    p.speakers[2].manualDelayMs = 42
    expect(speakerStatuses(p, BUILT_IN_LIBRARY)['delay-1'].delayMs).toBe(42)
  })

  it('warns when a speaker is driven past its rating', () => {
    const p = defaultProject()
    p.speakers[0].powerW = 5000
    const w = speakerStatuses(p, BUILT_IN_LIBRARY)['main-l'].warnings.join(' ')
    expect(w).toMatch(/continuous rating/)
    expect(w).toMatch(/continuous maximum/)
  })

  it('every real speaker makes it through to the simulation with finite levels', () => {
    const p = defaultProject()
    p.speakers = REAL_LIBRARY.map((m, i) => ({
      ...p.speakers[0], id: `s${i}`, modelId: m.id, x: 1 + (i % 20), y: 1 + Math.floor(i / 20),
    }))
    const st = speakerStatuses(p, BUILT_IN_LIBRARY)
    const sims = toSimSpeakers(p, st)
    expect(sims).toHaveLength(REAL_LIBRARY.length)
    for (const s of sims) expect(Number.isFinite(s.sensitivityDb)).toBe(true)
    const g = simulateGrid(p.room, sims, { ...p.settings, reflectionOrder: 1 }, { resolutionM: 2, heightM: 1.6 })
    for (const v of g.totalDb) expect(Number.isFinite(v)).toBe(true)
  })

  it('drives a speaker with no published sensitivity by its 1 m level', () => {
    const p = defaultProject()
    p.speakers[0].modelId = 'l-acoustics-x12'
    let st = speakerStatuses(p, BUILT_IN_LIBRARY)['main-l']
    expect(st.drive).toBe('level')
    expect(st.splOneMetreDb).toBe(136 - 6 - 6)
    p.speakers[0].levelDb = 131
    st = speakerStatuses(p, BUILT_IN_LIBRARY)['main-l']
    expect(st.splOneMetreDb).toBe(131)
    expect(st.warnings.join(' ')).toMatch(/continuous maximum/)
  })

  it('reads its own saved file back', () => {
    const p = defaultProject()
    expect(readProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })

  it('rejects something that is not a project', () => {
    expect(() => readProject({ speakers: 3 })).toThrow(/project/)
  })
})

describe('default room', () => {
  it('is the event hall preset', () => {
    expect(matchPreset(defaultProject().room.surfaces)?.id).toBe('event-hall')
  })
})
