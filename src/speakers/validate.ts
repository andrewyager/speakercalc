/**
 * Reading speaker library files. Pure: text or objects in, speakers and
 * plain-language problems out. A bad speaker is skipped; good ones load.
 */
import type { PolarData, PolarPoint } from '../acoustics/directivity'
import type { SpeakerModel } from '../model/types'

export interface FieldLimit {
  min: number
  max: number
  unit: string
  label: string
}

export const LIMITS = {
  sensitivityDb: { min: 70, max: 130, unit: 'dB', label: 'Sensitivity' },
  powerContinuousW: { min: 1, max: 50000, unit: 'W', label: 'Continuous power' },
  maxSplDb: { min: 80, max: 160, unit: 'dB', label: 'Max SPL' },
  impedanceOhms: { min: 1, max: 100, unit: 'Ω', label: 'Impedance' },
  coverageHorizontalDeg: { min: 5, max: 360, unit: '°', label: 'Horizontal coverage' },
  coverageVerticalDeg: { min: 5, max: 360, unit: '°', label: 'Vertical coverage' },
  rearRejectionDb: { min: -60, max: 0, unit: 'dB', label: 'Rear rejection' },
} as const satisfies Record<string, FieldLimit>

type NumericField = keyof typeof LIMITS

const REQUIRED_NUMBERS: NumericField[] = [
  'sensitivityDb', 'powerContinuousW', 'maxSplDb', 'impedanceOhms', 'coverageHorizontalDeg', 'coverageVerticalDeg',
]

export interface SpeakerProblem {
  /** Which speaker, e.g. "Speaker 2 (EX-15)". */
  where: string
  field: string
  message: string
}

export interface LibraryParseResult {
  speakers: SpeakerModel[]
  problems: SpeakerProblem[]
  /** Set when the file as a whole could not be read. */
  fatal?: string
}

/** Turn a name into an id: lower case, dashes. */
export function slugify(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'speaker'
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function checkNumber(value: unknown, limit: FieldLimit): string | null {
  if (value === undefined || value === null || value === '') return `${limit.label} is missing.`
  const n = typeof value === 'string' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n)) return `${limit.label} must be a number, got "${String(value)}".`
  if (n < limit.min || n > limit.max) {
    return `${limit.label} of ${n} ${limit.unit} is outside ${limit.min} to ${limit.max} ${limit.unit}.`
  }
  return null
}

function readPolarTable(value: unknown, plane: string, problems: string[]): PolarPoint[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) {
    problems.push(`polar.${plane} must be a list of { angleDeg, db } points.`)
    return []
  }
  const out: PolarPoint[] = []
  value.forEach((p, i) => {
    if (!isRecord(p) || typeof p.angleDeg !== 'number' || typeof p.db !== 'number' ||
      !Number.isFinite(p.angleDeg) || !Number.isFinite(p.db)) {
      problems.push(`polar.${plane} point ${i + 1} needs numeric angleDeg and db.`)
      return
    }
    if (p.angleDeg < 0 || p.angleDeg > 180) problems.push(`polar.${plane} point ${i + 1}: angle ${p.angleDeg}° is outside 0 to 180°.`)
    else if (p.db > 6 || p.db < -60) problems.push(`polar.${plane} point ${i + 1}: ${p.db} dB is outside −60 to +6 dB relative to on axis.`)
    else out.push({ angleDeg: p.angleDeg, db: p.db })
  })
  return out.sort((a, b) => a.angleDeg - b.angleDeg)
}

/**
 * Check one speaker object. Returns the cleaned speaker, or problems
 * (field → message). Strings for numbers are accepted if they parse.
 */
export function validateSpeaker(raw: unknown): { speaker?: SpeakerModel; problems: Record<string, string> } {
  const problems: Record<string, string> = {}
  if (!isRecord(raw)) return { problems: { speaker: 'Each speaker must be an object with named fields.' } }

  const text = (field: string, required: boolean): string => {
    const v = raw[field]
    if (v === undefined || v === null || String(v).trim() === '') {
      if (required) problems[field] = `${field === 'model' ? 'Model name' : 'Manufacturer'} is missing.`
      return ''
    }
    return String(v).trim()
  }
  const manufacturer = text('manufacturer', false)
  const model = text('model', true)

  const numbers: Partial<Record<NumericField, number>> = {}
  for (const field of REQUIRED_NUMBERS) {
    const msg = checkNumber(raw[field], LIMITS[field])
    if (msg) problems[field] = msg
    else numbers[field] = Number(raw[field])
  }
  let rearRejectionDb: number | undefined
  if (raw.rearRejectionDb !== undefined && raw.rearRejectionDb !== null && raw.rearRejectionDb !== '') {
    const msg = checkNumber(raw.rearRejectionDb, LIMITS.rearRejectionDb)
    if (msg) problems.rearRejectionDb = msg
    else rearRejectionDb = Number(raw.rearRejectionDb)
  }

  let polar: PolarData | undefined
  if (raw.polar !== undefined && raw.polar !== null) {
    const polarProblems: string[] = []
    if (!isRecord(raw.polar)) polarProblems.push('polar must be an object with horizontal and vertical lists.')
    else {
      const horizontal = readPolarTable(raw.polar.horizontal, 'horizontal', polarProblems)
      const vertical = readPolarTable(raw.polar.vertical, 'vertical', polarProblems)
      if (horizontal.length || vertical.length) polar = { horizontal, vertical }
    }
    if (polarProblems.length) problems.polar = polarProblems.join(' ')
  }

  if (numbers.sensitivityDb !== undefined && numbers.powerContinuousW !== undefined && numbers.maxSplDb !== undefined) {
    const at1m = numbers.sensitivityDb + 10 * Math.log10(numbers.powerContinuousW)
    if (numbers.maxSplDb < numbers.sensitivityDb) {
      problems.maxSplDb = `Max SPL (${numbers.maxSplDb} dB) is below the sensitivity (${numbers.sensitivityDb} dB), which cannot be right.`
    } else if (numbers.maxSplDb > at1m + 15) {
      problems.maxSplDb = `Max SPL (${numbers.maxSplDb} dB) is more than 15 dB above sensitivity at full power (${at1m.toFixed(1)} dB). Check the spec sheet.`
    }
  }

  if (Object.keys(problems).length) return { problems }
  const idRaw = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `${manufacturer} ${model}`
  return {
    problems,
    speaker: {
      id: slugify(idRaw),
      manufacturer,
      model,
      description: typeof raw.description === 'string' ? raw.description : undefined,
      sensitivityDb: numbers.sensitivityDb!,
      powerContinuousW: numbers.powerContinuousW!,
      maxSplDb: numbers.maxSplDb!,
      impedanceOhms: numbers.impedanceOhms!,
      coverageHorizontalDeg: numbers.coverageHorizontalDeg!,
      coverageVerticalDeg: numbers.coverageVerticalDeg!,
      ...(rearRejectionDb !== undefined ? { rearRejectionDb } : {}),
      ...(polar ? { polar } : {}),
    },
  }
}

/** Read a library: a JSON string, `{ speakers: [...] }`, or a bare list. */
export function parseLibrary(input: unknown): LibraryParseResult {
  let data = input
  if (typeof input === 'string') {
    try {
      data = JSON.parse(input)
    } catch (e) {
      return { speakers: [], problems: [], fatal: `This is not a valid JSON file: ${(e as Error).message}` }
    }
  }
  const list = Array.isArray(data) ? data : isRecord(data) ? data.speakers : undefined
  if (!Array.isArray(list)) {
    return { speakers: [], problems: [], fatal: 'Expected a "speakers" list in the file.' }
  }
  const speakers: SpeakerModel[] = []
  const problems: SpeakerProblem[] = []
  const seen = new Set<string>()
  list.forEach((raw, i) => {
    const name = isRecord(raw) && raw.model ? ` (${String(raw.model)})` : ''
    const where = `Speaker ${i + 1}${name}`
    const { speaker, problems: p } = validateSpeaker(raw)
    for (const [field, message] of Object.entries(p)) problems.push({ where, field, message })
    if (!speaker) return
    let id = speaker.id
    for (let n = 2; seen.has(id); n++) id = `${speaker.id}-${n}`
    if (id !== speaker.id) problems.push({ where, field: 'id', message: `Duplicate id "${speaker.id}", renamed to "${id}".` })
    seen.add(id)
    speakers.push({ ...speaker, id })
  })
  return { speakers, problems }
}

/** Polar tables that reproduce the coverage-angle model, every 15°, as a starting point. */
export function polarFromCoverage(model: Pick<SpeakerModel, 'coverageHorizontalDeg' | 'coverageVerticalDeg' | 'rearRejectionDb'>): PolarData {
  const floor = model.rearRejectionDb ?? -25
  const table = (coverage: number, maxAngle: number) => {
    const out: PolarPoint[] = []
    for (let a = 0; a <= maxAngle; a += 15) {
      const db = coverage >= 360 ? 0 : Math.max(floor, -6 * (a / (coverage / 2)) ** 2)
      out.push({ angleDeg: a, db: Math.round(db * 10) / 10 + 0 })
    }
    return out
  }
  return { horizontal: table(model.coverageHorizontalDeg, 180), vertical: table(model.coverageVerticalDeg, 90) }
}
