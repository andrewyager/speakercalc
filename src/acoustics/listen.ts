/**
 * The precedence effect, for the "Hear it" demo. Times in ms, levels in dB.
 * Zones follow CLAUDE.md "Precedence and echo".
 */
import { pairVerdict, SUMMING_WINDOW_MS } from './precedence'
import type { PointResult } from './simulate'

export { SUMMING_WINDOW_MS }

export type PrecedenceZone = 'delay-first' | 'summing' | 'stage' | 'too-loud' | 'echo'

/**
 * Where a listener hears the sound when the delay speaker arrives `lagMs`
 * after the main (negative = before) and `levelDiffDb` louder (negative =
 * quieter). "Too loud" uses the Haas allowance at that lag (precedence.ts).
 */
export function precedenceZone(lagMs: number, levelDiffDb: number, windowMs: number, significanceDb = 10): PrecedenceZone {
  const v = pairVerdict(lagMs, levelDiffDb, windowMs, significanceDb)
  switch (v) {
    case 'ignored': return lagMs < -SUMMING_WINDOW_MS ? 'delay-first' : 'stage'
    case 'echo': return 'echo'
    case 'summing': return 'summing'
    case 'lag-first': return 'delay-first'
    case 'too-loud': return 'too-loud'
    case 'fused': return 'stage'
  }
}

export const ZONE_TEXT: Record<PrecedenceZone, { title: string; detail: string }> = {
  'delay-first': {
    title: 'Image pulled to the delay speaker',
    detail: 'The delay speaker reaches you first, so the sound seems to come from it (the right ear), not the stage.',
  },
  summing: {
    title: 'Phantom image between the two',
    detail: 'The two arrive within about 1 ms, so they fuse into one sound placed between them.',
  },
  stage: {
    title: 'Image at the stage (precedence effect)',
    detail: 'The main arrives first and the delay speaker fuses with it. You hear one sound from the main side, but louder and clearer.',
  },
  'too-loud': {
    title: 'Image pulled by level',
    detail: 'The main arrives first, but the delay speaker is louder than the precedence effect allows at this gap, so it wins. Turn it down, or give it a little more delay (up to a third of the echo window).',
  },
  echo: {
    title: 'Echo',
    detail: 'The delay speaker arrives too late to fuse. You hear the sound twice.',
  },
}

/**
 * Lag and level difference between the earliest main direct arrival and a
 * delay speaker's direct arrival at a point. Undefined if either is missing.
 */
export function arrivalDifference(result: PointResult, delaySpeakerId: string, mainIds: readonly string[]):
  { lagMs: number; levelDiffDb: number; mainId: string } | undefined {
  const mains = result.perSpeaker.filter((s) => mainIds.includes(s.speakerId) && Number.isFinite(s.directDb))
  const delay = result.perSpeaker.find((s) => s.speakerId === delaySpeakerId)
  if (mains.length === 0 || !delay || !Number.isFinite(delay.directDb)) return undefined
  const first = mains.reduce((a, b) => (b.arrivalMs < a.arrivalMs ? b : a))
  return { lagMs: delay.arrivalMs - first.arrivalMs, levelDiffDb: delay.directDb - first.directDb, mainId: first.speakerId }
}

/** dB to a linear gain. */
export function dbToGain(db: number): number {
  return 10 ** (db / 20)
}
