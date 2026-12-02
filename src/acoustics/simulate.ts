/**
 * The room simulator: what arrives at a point, how loud, and when.
 * Levels in dB SPL, times in ms, distances in metres.
 *
 * Three parts add as energy:
 *   direct       inverse square, off-axis attenuation, air absorption
 *   reflections  image sources up to the chosen order
 *   diffuse      what the image sources do not track (CLAUDE.md "Diffuse field")
 */
import {
  aimBasis,
  directivityQ,
  offAxisAttenuationDb,
  type Aim,
  type DirectivitySpec,
} from './directivity'
import { clamp, distance3, type Point3 } from './geometry'
import { imageSources, type ImageSource } from './imageSources'
import { meanAbsorption, meanScattering, totalSurfaceArea, type Room, type SurfaceId } from './room'
import { echoWindowMs, haasAllowanceDb, SUMMING_WINDOW_MS, type Programme } from './precedence'
import { airLossDb, combineLevels, splAtDistance, splAtOneMetre, travelTimeMs } from './sound'

export type SpeakerRole = 'main' | 'delay'

export interface SimSpeaker extends Aim {
  id: string
  role: SpeakerRole
  position: Point3
  sensitivityDb: number
  powerW: number
  directivity: DirectivitySpec
  /** Electronic delay applied to this speaker's signal. */
  delayMs: number
}

export interface SimSettings {
  temperatureC: number
  /** 0 = direct sound only from the image sources. */
  reflectionOrder: number
  /** Intensity attenuation coefficient m, 1/m. */
  airAbsorptionPerM: number
  /** Include the diffuse reverberant field. */
  diffuse: boolean
  /** Echo window for speech: arrivals within this after the first fuse with it (precedence effect). */
  precedenceWindowMs: number
  /** Echo window for transients (clicks, claps, drums), ms. */
  transientWindowMs: number
  /** Which echo window applies (see precedence.ts). */
  programme: Programme
  /**
   * Arrivals more than this far below the loudest direct sound are ignored
   * for precedence; also the most a later arrival may beat the first by.
   */
  significanceDb: number
}

export const DEFAULT_SIM_SETTINGS: SimSettings = {
  temperatureC: 20,
  reflectionOrder: 2,
  airAbsorptionPerM: 0.0012,
  diffuse: true,
  precedenceWindowMs: 30,
  transientWindowMs: 10,
  programme: 'transient',
  significanceDb: 10,
}

export interface Arrival {
  speakerId: string
  role: SpeakerRole
  /** 0 for direct sound, otherwise the number of bounces. */
  order: number
  /** Time after the signal leaves the desk: electronic delay plus travel time. */
  timeMs: number
  levelDb: number
  pathM: number
  /** Where the sound appears to come from: the speaker, or its mirror image for a reflection. */
  from?: Point3
  /** Bounces off each surface, for reflections. */
  hits?: Record<SurfaceId, number>
}

/** Sound power level: Lw = SPL(1 m, on axis) + 10 log10(4π / Q). */
export function soundPowerLevelDb(splOneMetreDb: number, q: number): number {
  return splOneMetreDb + 10 * Math.log10((4 * Math.PI) / q)
}

/**
 * Share of energy left for the diffuse field, relative to the power:
 * D = (1 − α)/α − Σ_{k=1..N} ((1 − α)(1 − s))^k. Never below 0.
 */
export function diffuseEnergyFactor(meanAlpha: number, meanScatter: number, reflectionOrder: number): number {
  const alpha = clamp(meanAlpha, 0.01, 1)
  if (alpha >= 1) return 0
  const all = (1 - alpha) / alpha
  const keep = (1 - alpha) * (1 - clamp(meanScatter, 0, 1))
  let tracked = 0
  for (let k = 1; k <= reflectionOrder; k++) tracked += keep ** k
  return Math.max(0, all - tracked)
}

/** Diffuse level in dB: Lw + 10 log10(4D / S). −Infinity when nothing is left. */
export function diffuseLevelDb(soundPowerDb: number, factor: number, surfaceAreaM2: number): number {
  if (!(factor > 0) || !Number.isFinite(soundPowerDb)) return -Infinity
  return soundPowerDb + 10 * Math.log10((4 * factor) / surfaceAreaM2)
}

/** A speaker with its image sources and diffuse level worked out once, ready for many points. */
export interface PreparedSpeaker {
  speaker: SimSpeaker
  images: ImageSource[]
  splOneMetreDb: number
  soundPowerDb: number
  diffuseDb: number
  /** Speaker axes: forward, right and up unit vectors. */
  basis: { f: Point3; r: Point3; u: Point3 }
}

const speakerBasis = aimBasis

const RAD_TO_DEG = 180 / Math.PI

/** Off-axis attenuation for a direction leaving the speaker, using precomputed axes. */
function attenuationAlong(p: PreparedSpeaker, dx: number, dy: number, dz: number): number {
  const { f, r, u } = p.basis
  const fwd = dx * f.x + dy * f.y + dz * f.z
  const side = dx * r.x + dy * r.y
  const up = dx * u.x + dy * u.y + dz * u.z
  if (fwd === 0 && side === 0 && up === 0) return 0
  const h = Math.abs(Math.atan2(side, fwd)) * RAD_TO_DEG
  const v = Math.abs(Math.atan2(up, Math.hypot(fwd, side))) * RAD_TO_DEG
  return offAxisAttenuationDb(p.speaker.directivity, h, v)
}

/** Keep a point inside the room so the image-source maths holds. */
export function clampToRoom(room: Room, p: Point3): Point3 {
  return {
    x: clamp(p.x, 0, room.widthM),
    y: clamp(p.y, 0, room.lengthM),
    z: clamp(p.z, 0, room.heightM),
  }
}

export function prepareSpeakers(room: Room, speakers: readonly SimSpeaker[], settings: SimSettings): PreparedSpeaker[] {
  const alpha = meanAbsorption(room, settings.airAbsorptionPerM)
  const scatter = meanScattering(room)
  const surface = totalSurfaceArea(room)
  const factor = diffuseEnergyFactor(alpha, scatter, settings.reflectionOrder)
  return speakers.map((speaker) => {
    const position = clampToRoom(room, speaker.position)
    const splOneMetreDb = splAtOneMetre(speaker.sensitivityDb, speaker.powerW)
    const q = directivityQ(speaker.directivity.coverageHorizontalDeg, speaker.directivity.coverageVerticalDeg)
    const soundPowerDb = soundPowerLevelDb(splOneMetreDb, q)
    return {
      speaker: { ...speaker, position },
      images: imageSources(room, position, settings.reflectionOrder),
      splOneMetreDb,
      soundPowerDb,
      diffuseDb: settings.diffuse ? diffuseLevelDb(soundPowerDb, factor, surface) : -Infinity,
      basis: speakerBasis(speaker),
    }
  })
}

/** Level and timing of one image source at a point. */
function imageArrival(p: PreparedSpeaker, image: ImageSource, point: Point3, settings: SimSettings): Arrival {
  const s = p.speaker
  const pathM = distance3(image.position, point)
  // Direction from the image to the point, mirrored back into the room, gives
  // the direction the sound left the real speaker in.
  const att = attenuationAlong(
    p,
    (point.x - image.position.x) * (image.mirrored.x ? -1 : 1),
    (point.y - image.position.y) * (image.mirrored.y ? -1 : 1),
    (point.z - image.position.z) * (image.mirrored.z ? -1 : 1),
  )
  const levelDb =
    splAtDistance(s.sensitivityDb, s.powerW, pathM) +
    att +
    (image.order > 0 ? 10 * Math.log10(image.energyFactor) : 0) -
    airLossDb(pathM, settings.airAbsorptionPerM)
  return {
    speakerId: s.id,
    role: s.role,
    order: image.order,
    timeMs: s.delayMs + travelTimeMs(pathM, settings.temperatureC),
    levelDb,
    pathM,
    from: image.position,
    hits: image.order > 0 ? image.hits : undefined,
  }
}

/** Every direct and reflected arrival at a point, earliest first. */
export function arrivalsAt(prepared: readonly PreparedSpeaker[], point: Point3, settings: SimSettings): Arrival[] {
  const out: Arrival[] = []
  for (const p of prepared) {
    for (const image of p.images) out.push(imageArrival(p, image, point, settings))
  }
  return out.sort((a, b) => a.timeMs - b.timeMs)
}

/** Where the sound seems to come from at a point. */
export type Localisation = 'stage' | 'pulled' | 'echo' | 'silent'

/**
 * Precedence verdict from the direct arrivals at a point (CLAUDE.md
 * "Precedence and echo"). The steps are in precedenceSteps (working.ts
 * shows them); this is just the answer.
 */
export function localise(direct: readonly Arrival[], settings: SimSettings): Localisation {
  return precedenceSteps(direct, settings).verdict
}

export interface PrecedenceStep {
  arrival: Arrival
  /** After the first significant arrival, ms. */
  lagMs: number
  /** Relative to the best main (or the first arrival if there are no mains), dB. */
  levelDiffDb: number
  /** How much louder it could be at this lag, dB (−Infinity past the window). */
  allowanceDb: number
  outcome: 'first' | 'quiet' | 'echo' | 'fused' | 'too-loud' | 'main'
}

export interface PrecedenceResult {
  verdict: Localisation
  windowMs: number
  loudestDb: number
  first?: Arrival
  bestMainDb: number
  steps: PrecedenceStep[]
  reason: string
}

/**
 * The precedence decision, step by step:
 *  - silent: nothing audible
 *  - significant arrivals are those within `significanceDb` of the loudest
 *  - echo: a significant arrival comes more than the echo window after the first
 *  - pulled: the first significant arrival is a delay speaker, or a delay
 *    speaker is louder than the best main by more than the Haas allowance
 *    at its lag (precedence.ts)
 *  - stage: otherwise
 */
export function precedenceSteps(direct: readonly Arrival[], settings: SimSettings): PrecedenceResult {
  const windowMs = echoWindowMs(settings)
  const audible = direct.filter((a) => Number.isFinite(a.levelDb)).sort((a, b) => a.timeMs - b.timeMs)
  if (audible.length === 0) {
    return { verdict: 'silent', windowMs, loudestDb: -Infinity, bestMainDb: -Infinity, steps: [], reason: 'Nothing reaches this point.' }
  }
  const loudestDb = Math.max(...audible.map((a) => a.levelDb))
  const mains = audible.filter((a) => a.role === 'main')
  const bestMainDb = mains.length ? Math.max(...mains.map((a) => a.levelDb)) : -Infinity
  const first = audible.find((a) => a.levelDb >= loudestDb - settings.significanceDb)!
  const reference = Number.isFinite(bestMainDb) ? bestMainDb : first.levelDb
  const steps: PrecedenceStep[] = audible.map((a) => {
    const lagMs = a.timeMs - first.timeMs
    const levelDiffDb = a.levelDb - reference
    const allowanceDb = haasAllowanceDb(lagMs, windowMs, settings.significanceDb)
    let outcome: PrecedenceStep['outcome']
    if (a === first) outcome = 'first'
    else if (a.levelDb < loudestDb - settings.significanceDb) outcome = 'quiet'
    else if (lagMs > windowMs) outcome = 'echo'
    else if (a.role === 'main') outcome = 'main'
    else outcome = levelDiffDb > allowanceDb && lagMs > SUMMING_WINDOW_MS ? 'too-loud' : 'fused'
    return { arrival: a, lagMs, levelDiffDb, allowanceDb, outcome }
  })
  const base = { windowMs, loudestDb, first, bestMainDb, steps }
  const echo = steps.find((s) => s.outcome === 'echo')
  if (echo) return { ...base, verdict: 'echo', reason: `A strong arrival comes ${echo.lagMs.toFixed(1)} ms after the first, past the ${windowMs} ms echo window.` }
  if (mains.length === 0) {
    const allDelay = audible.every((a) => a.role === 'delay')
    return { ...base, verdict: allDelay ? 'pulled' : 'stage', reason: allDelay ? 'Only delay speakers reach this point.' : 'No main speaker reaches this point.' }
  }
  if (first.role !== 'main') return { ...base, verdict: 'pulled', reason: 'A delay speaker is the first strong arrival, so the sound seems to come from it.' }
  const loud = steps.find((s) => s.outcome === 'too-loud')
  if (loud) {
    return { ...base, verdict: 'pulled', reason: `A delay speaker is ${loud.levelDiffDb.toFixed(1)} dB louder than the mains at a ${loud.lagMs.toFixed(1)} ms lag, but the most allowed there is ${Number.isFinite(loud.allowanceDb) ? loud.allowanceDb.toFixed(1) : '0.0'} dB.` }
  }
  return { ...base, verdict: 'stage', reason: 'A main arrives first and every later strong arrival is inside the window and within its level allowance.' }
}

export interface LateReflection {
  arrival: Arrival
  /** After the first strong direct sound, ms. */
  lagMs: number
  /** Relative to the loudest direct sound, dB. */
  levelDiffDb: number
}

/**
 * Reflections likely to be heard as a separate echo: within `significanceDb`
 * of the loudest direct sound and more than the echo window after the first
 * strong direct sound (the same tests precedenceSteps applies to direct
 * sound). Loudest first.
 */
export function lateReflections(arrivals: readonly Arrival[], settings: SimSettings): LateReflection[] {
  const direct = arrivals.filter((a) => a.order === 0 && Number.isFinite(a.levelDb))
  if (direct.length === 0) return []
  const loudest = Math.max(...direct.map((a) => a.levelDb))
  const first = Math.min(...direct.filter((a) => a.levelDb >= loudest - settings.significanceDb).map((a) => a.timeMs))
  const W = echoWindowMs(settings)
  return arrivals
    .filter((a) => a.order > 0 && a.levelDb >= loudest - settings.significanceDb && a.timeMs - first > W)
    .map((a) => ({ arrival: a, lagMs: a.timeMs - first, levelDiffDb: a.levelDb - loudest }))
    .sort((a, b) => b.levelDiffDb - a.levelDiffDb)
}

export interface PerSpeakerResult {
  speakerId: string
  directDb: number
  reflectionsDb: number
  diffuseDb: number
  totalDb: number
  arrivalMs: number
}

export interface PointResult {
  point: Point3
  arrivals: Arrival[]
  perSpeaker: PerSpeakerResult[]
  directDb: number
  reflectionsDb: number
  diffuseDb: number
  totalDb: number
  /** Direct to everything else, dB. Higher is clearer. */
  directToReverberantDb: number
  localisation: Localisation
}

/** Full breakdown at one point. */
export function analysePoint(prepared: readonly PreparedSpeaker[], point: Point3, settings: SimSettings): PointResult {
  const arrivals = arrivalsAt(prepared, point, settings)
  const perSpeaker = prepared.map((p) => {
    const mine = arrivals.filter((a) => a.speakerId === p.speaker.id)
    const direct = mine.find((a) => a.order === 0)
    const directDb = direct?.levelDb ?? -Infinity
    const reflectionsDb = combineLevels(mine.filter((a) => a.order > 0).map((a) => a.levelDb))
    return {
      speakerId: p.speaker.id,
      directDb,
      reflectionsDb,
      diffuseDb: p.diffuseDb,
      totalDb: combineLevels([directDb, reflectionsDb, p.diffuseDb]),
      arrivalMs: direct?.timeMs ?? NaN,
    }
  })
  const directDb = combineLevels(perSpeaker.map((s) => s.directDb))
  const reflectionsDb = combineLevels(perSpeaker.map((s) => s.reflectionsDb))
  const diffuseDb = combineLevels(perSpeaker.map((s) => s.diffuseDb))
  const totalDb = combineLevels([directDb, reflectionsDb, diffuseDb])
  const rest = combineLevels([reflectionsDb, diffuseDb])
  return {
    point,
    arrivals,
    perSpeaker,
    directDb,
    reflectionsDb,
    diffuseDb,
    totalDb,
    directToReverberantDb: Number.isFinite(rest) ? directDb - rest : Infinity,
    localisation: localise(arrivals.filter((a) => a.order === 0), settings),
  }
}

export interface GridOptions {
  /** Cell size in metres. */
  resolutionM: number
  /** Listening plane height in metres. */
  heightM: number
}

export const LOCALISATION_CODES: readonly Localisation[] = ['stage', 'pulled', 'echo', 'silent']

export interface GridResult {
  cols: number
  rows: number
  resolutionM: number
  heightM: number
  /** Row-major, row 0 at y = 0. Cell centre at ((i + 0.5)·res, (j + 0.5)·res). */
  totalDb: Float32Array
  directDb: Float32Array
  reflectionsDb: Float32Array
  directToReverberantDb: Float32Array
  /** Index into LOCALISATION_CODES. */
  localisation: Uint8Array
}

/** Simulate a grid of points across the listening plane. */
export function simulateGrid(
  room: Room,
  speakers: readonly SimSpeaker[],
  settings: SimSettings,
  options: GridOptions,
): GridResult {
  const res = Math.max(0.05, options.resolutionM)
  const cols = Math.max(1, Math.ceil(room.widthM / res))
  const rows = Math.max(1, Math.ceil(room.lengthM / res))
  const n = cols * rows
  const result: GridResult = {
    cols,
    rows,
    resolutionM: res,
    heightM: options.heightM,
    totalDb: new Float32Array(n),
    directDb: new Float32Array(n),
    reflectionsDb: new Float32Array(n),
    directToReverberantDb: new Float32Array(n),
    localisation: new Uint8Array(n),
  }
  const prepared = prepareSpeakers(room, speakers, settings)
  const z = clamp(options.heightM, 0, room.heightM)
  const direct: Arrival[] = prepared.map((p) => ({
    speakerId: p.speaker.id, role: p.speaker.role, order: 0, timeMs: 0, levelDb: -Infinity, pathM: 0,
  }))
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const point = { x: Math.min((i + 0.5) * res, room.widthM), y: Math.min((j + 0.5) * res, room.lengthM), z }
      const r = quickLevels(prepared, point, settings, direct)
      const k = j * cols + i
      result.totalDb[k] = r.totalDb
      result.directDb[k] = r.directDb
      result.reflectionsDb[k] = r.reflectionsDb
      result.directToReverberantDb[k] = r.directToReverberantDb
      result.localisation[k] = LOCALISATION_CODES.indexOf(localise(direct, settings))
    }
  }
  return result
}

const toEnergy = (db: number) => (Number.isFinite(db) ? 10 ** (db / 10) : 0)
const toDb = (e: number) => (e > 0 ? 10 * Math.log10(e) : -Infinity)

/**
 * The same sums as analysePoint without building the arrival list, for the
 * map. Fills `direct` (one entry per speaker, reused) for localise().
 */
export function quickLevels(
  prepared: readonly PreparedSpeaker[],
  point: Point3,
  settings: SimSettings,
  direct: Arrival[],
): { totalDb: number; directDb: number; reflectionsDb: number; directToReverberantDb: number } {
  let eDirect = 0
  let eRefl = 0
  let eDiffuse = 0
  const airK = 10 * Math.LOG10E * settings.airAbsorptionPerM
  for (let n = 0; n < prepared.length; n++) {
    const p = prepared[n]
    const s = p.speaker
    eDiffuse += toEnergy(p.diffuseDb)
    for (const image of p.images) {
      const dx = point.x - image.position.x
      const dy = point.y - image.position.y
      const dz = point.z - image.position.z
      const pathM = Math.hypot(dx, dy, dz)
      const att = attenuationAlong(
        p,
        image.mirrored.x ? -dx : dx,
        image.mirrored.y ? -dy : dy,
        image.mirrored.z ? -dz : dz,
      )
      const levelDb = splAtDistance(s.sensitivityDb, s.powerW, pathM) + att - airK * pathM
      if (image.order === 0) {
        eDirect += toEnergy(levelDb)
        const a = direct[n]
        a.levelDb = levelDb
        a.pathM = pathM
        a.timeMs = s.delayMs + travelTimeMs(pathM, settings.temperatureC)
      } else {
        eRefl += toEnergy(levelDb) * image.energyFactor
      }
    }
  }
  const rest = eRefl + eDiffuse
  return {
    totalDb: toDb(eDirect + rest),
    directDb: toDb(eDirect),
    reflectionsDb: toDb(eRefl),
    directToReverberantDb: rest > 0 ? toDb(eDirect) - toDb(rest) : Infinity,
  }
}

/** Statistics of finite values in a grid layer, for the legend and uniformity. */
export function gridStats(values: Float32Array): { min: number; max: number; mean: number; spread: number } {
  let min = Infinity
  let max = -Infinity
  let sum = 0
  let count = 0
  for (const v of values) {
    if (!Number.isFinite(v)) continue
    min = Math.min(min, v)
    max = Math.max(max, v)
    sum += v
    count++
  }
  return { min, max, mean: count ? sum / count : NaN, spread: count ? max - min : NaN }
}

export interface SectionOptions {
  /** 'x': the plane x = atM, running along the room. 'y': the plane y = atM, across it. */
  axis: 'x' | 'y'
  atM: number
  resolutionM: number
}

export interface SectionResult {
  axis: 'x' | 'y'
  atM: number
  /** Cells along the plane (y for axis 'x', x for axis 'y'). */
  cols: number
  /** Cells up the plane, row 0 at the floor. */
  rows: number
  resolutionM: number
  totalDb: Float32Array
  directDb: Float32Array
  reflectionsDb: Float32Array
  directToReverberantDb: Float32Array
  localisation: Uint8Array
}

/** Simulate a vertical slice through the room, to see vertical coverage. */
export function simulateSection(
  room: Room,
  speakers: readonly SimSpeaker[],
  settings: SimSettings,
  options: SectionOptions,
): SectionResult {
  const res = Math.max(0.05, options.resolutionM)
  const along = options.axis === 'x' ? room.lengthM : room.widthM
  const at = clamp(options.atM, 0, options.axis === 'x' ? room.widthM : room.lengthM)
  const cols = Math.max(1, Math.ceil(along / res))
  const rows = Math.max(1, Math.ceil(room.heightM / res))
  const n = cols * rows
  const out: SectionResult = {
    axis: options.axis, atM: at, cols, rows, resolutionM: res,
    totalDb: new Float32Array(n), directDb: new Float32Array(n), reflectionsDb: new Float32Array(n),
    directToReverberantDb: new Float32Array(n), localisation: new Uint8Array(n),
  }
  const prepared = prepareSpeakers(room, speakers, settings)
  const direct: Arrival[] = prepared.map((p) => ({
    speakerId: p.speaker.id, role: p.speaker.role, order: 0, timeMs: 0, levelDb: -Infinity, pathM: 0,
  }))
  for (let j = 0; j < rows; j++) {
    const z = Math.min((j + 0.5) * res, room.heightM)
    for (let i = 0; i < cols; i++) {
      const u = Math.min((i + 0.5) * res, along)
      const point = options.axis === 'x' ? { x: at, y: u, z } : { x: u, y: at, z }
      const r = quickLevels(prepared, point, settings, direct)
      const k = j * cols + i
      out.totalDb[k] = r.totalDb
      out.directDb[k] = r.directDb
      out.reflectionsDb[k] = r.reflectionsDb
      out.directToReverberantDb[k] = r.directToReverberantDb
      out.localisation[k] = LOCALISATION_CODES.indexOf(localise(direct, settings))
    }
  }
  return out
}
