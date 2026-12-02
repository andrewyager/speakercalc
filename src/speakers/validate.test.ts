import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import polarExample from '../../data/speakers.polar-example.json'
import { parseLibrary, polarFromCoverage, slugify, validateSpeaker } from './validate'

const good = {
  manufacturer: 'Example Audio', model: 'EX-12', sensitivityDb: 97, powerContinuousW: 300,
  maxSplDb: 122, impedanceOhms: 8, coverageHorizontalDeg: 90, coverageVerticalDeg: 60,
}

describe('speaker validation', () => {
  it('loads every speaker in the example file with no problems', () => {
    const r = parseLibrary(example)
    expect(r.problems).toEqual([])
    expect(r.speakers).toHaveLength(example.speakers.length)
  })

  it('accepts a good speaker and makes an id from the names', () => {
    const r = validateSpeaker(good)
    expect(r.speaker?.id).toBe('example-audio-ex-12')
  })

  it('rejects a sensitivity of 900 dB with a clear message', () => {
    const r = validateSpeaker({ ...good, sensitivityDb: 900 })
    expect(r.speaker).toBeUndefined()
    expect(r.problems.sensitivityDb).toMatch(/outside 70 to 130 dB/)
  })

  it('reports a missing field by name', () => {
    const { powerContinuousW: _, ...rest } = good
    expect(validateSpeaker(rest).problems.powerContinuousW).toMatch(/missing/)
  })

  it('accepts numbers written as text', () => {
    expect(validateSpeaker({ ...good, sensitivityDb: '97' }).speaker?.sensitivityDb).toBe(97)
  })

  it('flags a max SPL far above what the power can give', () => {
    expect(validateSpeaker({ ...good, maxSplDb: 150 }).problems.maxSplDb).toMatch(/15 dB above/)
  })

  it('keeps good speakers and skips bad ones in the same file', () => {
    const r = parseLibrary({ speakers: [good, { ...good, model: 'Bad', coverageVerticalDeg: -4 }] })
    expect(r.speakers).toHaveLength(1)
    expect(r.problems[0].where).toBe('Speaker 2 (Bad)')
    expect(r.problems[0].field).toBe('coverageVerticalDeg')
  })

  it('renames duplicate ids', () => {
    const r = parseLibrary([good, good])
    expect(r.speakers.map((s) => s.id)).toEqual(['example-audio-ex-12', 'example-audio-ex-12-2'])
  })

  it('gives a fatal message, not a crash, for broken JSON or the wrong shape', () => {
    expect(parseLibrary('{ not json').fatal).toMatch(/not a valid JSON/)
    expect(parseLibrary({ hello: 1 }).fatal).toMatch(/speakers/)
  })

  it('validates polar data', () => {
    const polar = { horizontal: [{ angleDeg: 0, db: 0 }, { angleDeg: 200, db: -3 }], vertical: [] }
    expect(validateSpeaker({ ...good, polar }).problems.polar).toMatch(/outside 0 to 180/)
  })

  it('builds polar tables that match the coverage model at the edge', () => {
    const p = polarFromCoverage({ coverageHorizontalDeg: 90, coverageVerticalDeg: 60 })
    expect(p.horizontal.find((x) => x.angleDeg === 45)?.db).toBe(-6)
    expect(p.vertical.find((x) => x.angleDeg === 30)?.db).toBe(-6)
  })

  it('slugifies names', () => {
    expect(slugify('Example Audio EX-12 (fly)')).toBe('example-audio-ex-12-fly')
  })
})

describe('polar example file', () => {
  it('loads with no problems and keeps its polar data', () => {
    const r = parseLibrary(polarExample)
    expect(r.problems).toEqual([])
    expect(r.speakers[0].polar?.horizontal).toHaveLength(8)
  })
})
