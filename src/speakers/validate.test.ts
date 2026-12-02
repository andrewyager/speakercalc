import { describe, expect, it } from 'vitest'
import example from '../../data/speakers.example.json'
import polarExample from '../../data/speakers.polar-example.json'
import real from '../../data/speakers.real.json'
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

  it('reports a missing coverage angle by name', () => {
    const { coverageVerticalDeg: _, ...rest } = good
    expect(validateSpeaker(rest).problems.coverageVerticalDeg).toMatch(/missing/)
  })

  it('accepts null as "not published" for optional figures', () => {
    const r = validateSpeaker({ ...good, sensitivityDb: null, powerContinuousW: null, maxSplDb: null, maxSplPeakDb: 136, impedanceOhms: null })
    expect(r.problems).toEqual({})
    expect(r.speaker?.sensitivityDb).toBeUndefined()
    expect(r.speaker?.maxSplPeakDb).toBe(136)
  })

  it('needs either a sensitivity or a max SPL', () => {
    const r = validateSpeaker({ ...good, sensitivityDb: null, maxSplDb: null })
    expect(r.problems.sensitivityDb).toMatch(/sensitivity or a max SPL/)
  })

  it('flags a peak below the continuous figure', () => {
    expect(validateSpeaker({ ...good, maxSplPeakDb: 110 }).problems.maxSplPeakDb).toMatch(/below the continuous/)
    expect(validateSpeaker({ ...good, powerPeakW: 100 }).problems.powerPeakW).toMatch(/below continuous/)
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

describe('real manufacturer data', () => {
  it('loads all of data/speakers.real.json with no problems', () => {
    const r = parseLibrary(real)
    expect(r.fatal).toBeUndefined()
    expect(r.problems).toEqual([])
    expect(r.speakers).toHaveLength(real.speakers.length)
  })

  it('keeps nulls as unknown and keeps source and notes', () => {
    const x12 = parseLibrary(real).speakers.find((s) => s.id === 'l-acoustics-x12')!
    expect(x12.sensitivityDb).toBeUndefined()
    expect(x12.maxSplPeakDb).toBe(136)
    expect(x12.source).toMatch(/^https:/)
    const cb10 = parseLibrary(real).speakers.find((s) => s.id === 'qsc-cb10')!
    expect(cb10.powered).toBe(true)
  })
})
