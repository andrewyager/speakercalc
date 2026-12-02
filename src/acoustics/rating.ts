/**
 * Reading a speaker's ratings. dB SPL at 1 m on axis, watts.
 * See CLAUDE.md "Speaker data" for why there are two ways to drive a speaker.
 */
import { splAtOneMetre } from './sound'

/** Peak minus continuous max SPL when only the peak is published. Programme crest factor, dB. */
export const CREST_FACTOR_DB = 6

/** How far below the continuous max a level-driven speaker starts when placed, dB. */
export const DEFAULT_LEVEL_BELOW_MAX_DB = 6

/** Level used when a model gives no max SPL at all (should not happen after validation). */
const FALLBACK_LEVEL_DB = 100

export interface Rating {
  sensitivityDb?: number
  powerContinuousW?: number
  maxSplDb?: number
  maxSplPeakDb?: number
}

/**
 * 'power' when a sensitivity is published: you set watts and
 * SPL = sensitivity + 10 log10(P). Otherwise 'level': you set the level at 1 m.
 */
export function driveMode(r: Rating): 'power' | 'level' {
  return r.sensitivityDb !== undefined ? 'power' : 'level'
}

/**
 * Highest continuous level at 1 m, in this order: published continuous max;
 * published peak minus the crest factor; sensitivity plus rated power.
 * Undefined if none of those is known.
 */
export function maxContinuousSplDb(r: Rating): number | undefined {
  if (r.maxSplDb !== undefined) return r.maxSplDb
  if (r.maxSplPeakDb !== undefined) return r.maxSplPeakDb - CREST_FACTOR_DB
  if (r.sensitivityDb !== undefined && r.powerContinuousW !== undefined) {
    return splAtOneMetre(r.sensitivityDb, r.powerContinuousW)
  }
  return undefined
}

/** Starting 1 m level for a level-driven speaker: continuous max less 6 dB. */
export function defaultLevelDb(r: Rating): number {
  return (maxContinuousSplDb(r) ?? FALLBACK_LEVEL_DB + DEFAULT_LEVEL_BELOW_MAX_DB) - DEFAULT_LEVEL_BELOW_MAX_DB
}

/** On-axis level at 1 m for a placed speaker, whichever way it is driven. */
export function onAxisLevelDb(r: Rating, powerW: number, levelDb: number | null): number {
  if (driveMode(r) === 'power') return splAtOneMetre(r.sensitivityDb!, powerW)
  return levelDb ?? defaultLevelDb(r)
}

/** 1 m level a speaker must make to give a target at a distance, plus headroom. */
export function requiredOneMetreDb(targetSplDb: number, distanceM: number, headroomDb = 0): number {
  return targetSplDb + headroomDb + 20 * Math.log10(Math.max(distanceM, 0.1))
}
