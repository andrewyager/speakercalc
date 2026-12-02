/**
 * Delay times for delay speakers. Metres, °C, ms. See CLAUDE.md "Delay time".
 */
import { distance3, type Point3 } from './geometry'
import { delayTimeMs, travelTimeMs } from './sound'

export interface PositionedSpeaker {
  id: string
  position: Point3
}

export interface DelayResult {
  /** The main speaker the delay is aligned to (nearest to the reference point). */
  mainId: string
  mainDistanceM: number
  delayDistanceM: number
  /** Path difference converted to time, before the offset. */
  pathDifferenceMs: number
  offsetMs: number
  /** Final delay, never negative. */
  delayMs: number
  /** True when the sum came out negative and was clamped to 0. */
  clamped: boolean
}

/** The main speaker nearest to a point, or undefined if there are none. */
export function nearestSpeaker<T extends PositionedSpeaker>(speakers: readonly T[], point: Point3): T | undefined {
  let best: T | undefined
  let bestD = Infinity
  for (const s of speakers) {
    const d = distance3(s.position, point)
    if (d < bestD) {
      bestD = d
      best = s
    }
  }
  return best
}

/**
 * Delay for one delay speaker aligned at a reference point (a listener, or
 * the delay speaker's own position). Undefined when there is no main speaker.
 */
export function alignDelay(
  mains: readonly PositionedSpeaker[],
  delaySpeaker: Point3,
  reference: Point3,
  temperatureC: number,
  offsetMs: number,
): DelayResult | undefined {
  const main = nearestSpeaker(mains, reference)
  if (!main) return undefined
  const mainDistanceM = distance3(main.position, reference)
  const delayDistanceM = distance3(delaySpeaker, reference)
  const pathDifferenceMs = travelTimeMs(mainDistanceM - delayDistanceM, temperatureC)
  const delayMs = delayTimeMs(mainDistanceM, delayDistanceM, temperatureC, offsetMs)
  return {
    mainId: main.id,
    mainDistanceM,
    delayDistanceM,
    pathDifferenceMs,
    offsetMs,
    delayMs,
    clamped: pathDifferenceMs + offsetMs < 0,
  }
}

/**
 * Where an automatic delay is checked: a chosen listener, or else where the
 * delay speaker's axis meets the listening plane (clamped into the room). A
 * speaker aimed at or above the horizon is checked 10 m ahead, at listening
 * height. Plan size in metres.
 */
export function delayCheckPoint(
  position: Point3,
  aimDirection: Point3,
  widthM: number,
  lengthM: number,
  listeningHeightM: number,
): Point3 {
  const dz = listeningHeightM - position.z
  let x: number
  let y: number
  if (aimDirection.z < 0 && dz < 0) {
    const t = dz / aimDirection.z
    x = position.x + aimDirection.x * t
    y = position.y + aimDirection.y * t
  } else {
    const h = Math.hypot(aimDirection.x, aimDirection.y) || 1
    x = position.x + (aimDirection.x / h) * CHECK_AHEAD_M
    y = position.y + (aimDirection.y / h) * CHECK_AHEAD_M
  }
  return { x: Math.min(widthM, Math.max(0, x)), y: Math.min(lengthM, Math.max(0, y)), z: listeningHeightM }
}

/** How far ahead a level-aimed delay speaker is checked, m. */
export const CHECK_AHEAD_M = 10

export interface AutoDelayInput {
  mains: readonly PositionedSpeaker[]
  delaySpeaker: Point3
  /** Time-alignment reference (CLAUDE.md "Delay time"). */
  reference: Point3
  /** Where the level difference is measured and the gap is set. */
  checkPoint: Point3
  /** Direct level of the loudest main at the check point, dB (the same lead the precedence verdict uses). */
  mainsLevelDb: number
  /** Direct level of this delay speaker at the check point, dB. */
  delayLevelDb: number
  temperatureC: number
  windowMs: number
  /** Most the lag may be louder by (the Haas allowance plateau), dB. */
  maxDb: number
  /** Extra level allowance kept in hand, dB. */
  marginDb: number
  /** Smallest offset used, ms. */
  minOffsetMs: number
}

export interface AutoDelayWorking {
  /** Alignment with no offset (path difference only). */
  alignment: DelayResult
  checkPoint: Point3
  /** Main that arrives first at the check point. */
  checkMainId: string
  checkMainDistanceM: number
  checkDelayDistanceM: number
  /** Gap at the check point that alignment alone leaves (offset 0, before clamping), ms. Never much below 0. */
  residualMs: number
  mainsLevelDb: number
  delayLevelDb: number
  /** delay − mains, dB (positive = delay speaker louder). */
  levelDiffDb: number
  /** levelDiff + margin: the allowance the gap must give. */
  neededAllowanceDb: number
  windowMs: number
  maxDb: number
  /** Gap needed at the check point, ms (capped at the start of the plateau). */
  neededGapMs: number
  /** How far the delay speaker is over what precedence can hold, dB (0 if fine). */
  tooLoudByDb: number
  /** neededGap − residual, at least minOffset. */
  offsetMs: number
  /** Final delay setting, never negative. */
  delayMs: number
  /** What the check point actually gets with that delay, ms. */
  gapAtCheckMs: number
}

/**
 * Automatic delay: align by path difference at the reference (as
 * alignDelay), then choose the offset from the level difference at the
 * check point so the gap there is just long enough for the precedence effect
 * to hold a delay speaker that much louder (see precedence.ts). A louder
 * delay speaker needs a longer gap, up to a third of the echo window.
 */
export function autoDelay(o: AutoDelayInput): AutoDelayWorking | undefined {
  const alignment = alignDelay(o.mains, o.delaySpeaker, o.reference, o.temperatureC, 0)
  const checkMain = nearestSpeaker(o.mains, o.checkPoint)
  if (!alignment || !checkMain) return undefined
  const checkMainDistanceM = distance3(checkMain.position, o.checkPoint)
  const checkDelayDistanceM = distance3(o.delaySpeaker, o.checkPoint)
  const residualMs = alignment.pathDifferenceMs
    + travelTimeMs(checkDelayDistanceM - checkMainDistanceM, o.temperatureC)
  const levelDiffDb = o.delayLevelDb - o.mainsLevelDb
  const neededAllowanceDb = levelDiffDb + o.marginDb
  const plateau = o.windowMs / 3
  const neededGapMs = neededAllowanceDb <= 0 ? 0 : Math.min(plateau, (neededAllowanceDb / o.maxDb) * plateau)
  const tooLoudByDb = Math.max(0, levelDiffDb - o.maxDb)
  const offsetMs = Math.max(o.minOffsetMs, neededGapMs - residualMs)
  const delayMs = Math.max(0, alignment.pathDifferenceMs + offsetMs)
  return {
    alignment,
    checkPoint: o.checkPoint,
    checkMainId: checkMain.id,
    checkMainDistanceM,
    checkDelayDistanceM,
    residualMs,
    mainsLevelDb: o.mainsLevelDb,
    delayLevelDb: o.delayLevelDb,
    levelDiffDb,
    neededAllowanceDb,
    windowMs: o.windowMs,
    maxDb: o.maxDb,
    neededGapMs,
    tooLoudByDb,
    offsetMs,
    delayMs,
    gapAtCheckMs: delayMs + travelTimeMs(checkDelayDistanceM - checkMainDistanceM, o.temperatureC),
  }
}
