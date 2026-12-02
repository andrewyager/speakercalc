/**
 * The core sound formulas from docs/acoustics.md. Units: metres, watts,
 * dB SPL, milliseconds, °C. See CLAUDE.md "The acoustics rules".
 */

/** Distances below this are treated as this, so levels stay finite. */
export const MIN_DISTANCE_M = 0.1

/** Speed of sound in m/s at a temperature in °C: c = 331.3 + 0.606 T. */
export function speedOfSound(temperatureC: number): number {
  return 331.3 + 0.606 * temperatureC
}

/** On-axis level at 1 m for a power in watts. 0 W or less is −Infinity (silent). */
export function splAtOneMetre(sensitivityDb: number, powerW: number): number {
  if (!(powerW > 0)) return -Infinity
  return sensitivityDb + 10 * Math.log10(powerW)
}

/**
 * Level in dB SPL at a distance from one speaker, on axis, open air:
 * SPL = sensitivity + 10 log10(P) − 20 log10(d).
 */
export function splAtDistance(sensitivityDb: number, powerW: number, distanceM: number): number {
  const d = Math.max(distanceM, MIN_DISTANCE_M)
  return splAtOneMetre(sensitivityDb, powerW) - 20 * Math.log10(d)
}

/** Energy sum of levels in dB. −Infinity entries are ignored; none at all is −Infinity. */
export function combineLevels(levelsDb: readonly number[]): number {
  let energy = 0
  for (const level of levelsDb) {
    if (Number.isFinite(level)) energy += 10 ** (level / 10)
  }
  return energy > 0 ? 10 * Math.log10(energy) : -Infinity
}

/** Time in ms for sound to travel a distance at a temperature. */
export function travelTimeMs(distanceM: number, temperatureC: number): number {
  return (distanceM / speedOfSound(temperatureC)) * 1000
}

/**
 * Delay for a delay speaker, in ms, never negative:
 * (d_main − d_delay) / c × 1000 + offset.
 */
export function delayTimeMs(
  mainDistanceM: number,
  delayDistanceM: number,
  temperatureC: number,
  offsetMs: number,
): number {
  const ms = travelTimeMs(mainDistanceM - delayDistanceM, temperatureC) + offsetMs
  return Math.max(0, ms)
}

/** Power ratio as a level change in dB: 10 log10(newP / oldP). */
export function levelChangeForPower(fromW: number, toW: number): number {
  return 10 * Math.log10(toW / fromW)
}

/** Power needed to raise the level by some dB from a starting power. */
export function powerForLevelIncrease(startPowerW: number, increaseDb: number): number {
  return startPowerW * 10 ** (increaseDb / 10)
}

/**
 * Amplifier power in watts for a target SPL at a distance, plus headroom:
 * P = 10^((target + headroom − sensitivity + 20 log10(d)) / 10).
 */
export function powerForTargetSpl(
  targetSplDb: number,
  sensitivityDb: number,
  distanceM: number,
  headroomDb = 0,
): number {
  const d = Math.max(distanceM, MIN_DISTANCE_M)
  return 10 ** ((targetSplDb + headroomDb - sensitivityDb + 20 * Math.log10(d)) / 10)
}

/** Level drop in dB from air absorption over a path. m is the intensity coefficient in 1/m. */
export function airLossDb(distanceM: number, airAbsorptionPerM: number): number {
  return 10 * Math.LOG10E * airAbsorptionPerM * distanceM
}
