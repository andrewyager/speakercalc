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
