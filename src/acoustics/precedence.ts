/**
 * The precedence (Haas) effect as numbers. Times in ms, levels in dB.
 * See CLAUDE.md "Precedence and echo" and "Auto delay offset".
 *
 * Two things decide whether a later arrival (the lag) fuses with an earlier
 * one (the lead) and leaves the image at the lead:
 *
 * 1. Time. Past the echo window the lag is heard as a second sound. The
 *    window depends on the programme: about 30 ms for speech, about 10 ms
 *    for clicks, claps and drums (transients).
 * 2. Level. Inside the window the lag may be louder than the lead and still
 *    not win, but only by so much. This "allowance" is 0 dB at 0 ms (the
 *    two just sum), rises in a straight line to `maxDb` at a third of the
 *    window, and stays there to the end of the window. This is a simple
 *    straight-line version of Haas's (1951) speech curve, scaled to the
 *    window. It is an approximation; the constants are project settings.
 */

export type Programme = 'speech' | 'transient'

export interface PrecedenceSettings {
  /** Echo window for speech, ms. */
  precedenceWindowMs: number
  /** Echo window for transients (clicks, claps, drums), ms. */
  transientWindowMs: number
  /** Which window applies. */
  programme: Programme
  /** Largest level by which a lag can beat the lead and still fuse, dB. Also the "significant" range. */
  significanceDb: number
}

export const PROGRAMME_LABELS: Record<Programme, string> = {
  speech: 'Speech (30 ms window)',
  transient: 'Music with sharp hits (10 ms window)',
}

/** The echo window that applies to this programme. */
export function echoWindowMs(s: PrecedenceSettings): number {
  return s.programme === 'speech' ? s.precedenceWindowMs : s.transientWindowMs
}

/** The lag at which the full allowance is reached: a third of the window. */
export function plateauStartMs(windowMs: number): number {
  return windowMs / 3
}

/**
 * How much louder (dB) a lag arriving `lagMs` after the lead can be and still
 * leave the image at the lead. −Infinity for a lag that is not later, or
 * that is past the window (then it is an echo, not a question of level).
 */
export function haasAllowanceDb(lagMs: number, windowMs: number, maxDb: number): number {
  if (lagMs <= 0 || lagMs > windowMs) return -Infinity
  const knee = plateauStartMs(windowMs)
  return lagMs >= knee ? maxDb : (maxDb * lagMs) / knee
}

/**
 * The smallest lag at which a lag `levelDiffDb` louder than the lead is
 * allowed. Undefined if no lag inside the window allows it (too loud).
 * A lag that is quieter than the lead needs no time at all (0).
 */
export function lagNeededMs(levelDiffDb: number, windowMs: number, maxDb: number): number | undefined {
  if (levelDiffDb <= 0) return 0
  if (levelDiffDb > maxDb) return undefined
  return (levelDiffDb / maxDb) * plateauStartMs(windowMs)
}

export type PairVerdict = 'summing' | 'lag-first' | 'fused' | 'too-loud' | 'echo' | 'ignored'

/** Below this lag the two arrivals fuse into one image between them (summing localisation). */
export const SUMMING_WINDOW_MS = 1

/**
 * One lead/lag pair. `ignored` when the lag is more than `maxDb` quieter than
 * the lead (it does not count).
 */
export function pairVerdict(lagMs: number, levelDiffDb: number, windowMs: number, maxDb: number): PairVerdict {
  if (levelDiffDb < -maxDb) return 'ignored'
  if (lagMs > windowMs) return 'echo'
  if (Math.abs(lagMs) <= SUMMING_WINDOW_MS) return 'summing'
  if (lagMs < 0) return 'lag-first'
  return levelDiffDb > haasAllowanceDb(lagMs, windowMs, maxDb) ? 'too-loud' : 'fused'
}
