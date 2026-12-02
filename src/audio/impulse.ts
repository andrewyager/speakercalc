/**
 * Builds a stereo room impulse response for a listening position from the
 * simulator's arrivals, so a sound can be played "as heard there".
 * Pure: numbers in, two Float32Arrays out.
 *
 * - Each direct sound is a single impulse at its arrival time, with gain
 *   10^((L − refDb)/20).
 * - Each reflection has the same energy, but (with `smoothReflections`) only
 *   half arrives as an impulse; the other half is a short decaying noise
 *   tail, longer for more bounces (time constant 1.5 ms per bounce). Real
 *   surfaces, audiences and frequency-dependent absorption smear reflections
 *   like this; perfect single-sample copies sound like a row of echoes.
 *   Levels are unchanged: this only spreads each reflection in time.
 * - It is placed between the ears by direction: equal-power level panning
 *   (gL² + gR² = 1) plus the Woodworth interaural time difference.
 * - With `bands`, every arrival and the reverb are shaped per octave band
 *   (see bands.ts and filters.ts); at 1 kHz nothing changes.
 * - The diffuse field is decaying noise per speaker, starting at that
 *   speaker's direct arrival, with energy equal to its diffuse level and an
 *   exponential decay set by RT60 (−60 dB over RT60).
 */
import type { Point3 } from '../acoustics/geometry'
import { arrivalBandOffsetsDb, BAND_CENTRES, diffuseBands } from '../acoustics/bands'
import type { Room } from '../acoustics/room'
import type { Arrival } from '../acoustics/simulate'
import { sumBands } from './filters'

/** Level that plays at full scale (gain 1) before the volume control. */
export const REFERENCE_DB = 100
/** Radius of a typical head, metres. */
export const HEAD_RADIUS_M = 0.0875
const SPEED_OF_SOUND = 343
/** Silence before the first arrival, ms. */
const LEAD_MS = 5
/** Diffuse onset ramp, ms. */
const ONSET_MS = 8
/** Share of a smoothed reflection's energy kept as the impulse. */
export const REFLECTION_SPIKE_SHARE = 0.5
/** Smoothing tail time constant per bounce, ms. */
export const REFLECTION_SMEAR_MS = 1.5

export interface DiffuseSource {
  speakerId: string
  levelDb: number
  /** When this speaker's sound first reaches the listener, ms. */
  startMs: number
}

export interface ImpulseOptions {
  arrivals: readonly Arrival[]
  diffuse: readonly DiffuseSource[]
  rt60S: number
  listener: Point3
  /** Way the listener faces, same convention as speaker azimuth (0 = +y, 180 = towards the stage). */
  facingDeg: number
  sampleRate: number
  muted?: ReadonlySet<string>
  reflections?: boolean
  /**
   * Octave-band playback: each arrival is filtered by what its surfaces and
   * the air do to each band (bands.ts), and the reverb decays at each band's
   * own RT60. Leave out for one flat band at the 1 kHz values.
   */
  bands?: { room: Room; airAbsorptionPerM: number; reflectionOrder: number }
  /** Spread each reflection into a short tail (same energy). Default true. */
  smoothReflections?: boolean
  diffuseField?: boolean
  refDb?: number
  seed?: number
}

export interface ImpulseResponse {
  left: Float32Array
  right: Float32Array
  /** Time of sample 0 relative to the desk, ms (the earliest arrival less a short lead). */
  startMs: number
}

/**
 * Direction of a source relative to where the listener faces, degrees in
 * (−180, 180]. Positive is to the right, 0 straight ahead, ±180 behind.
 */
export function relativeAzimuthDeg(listener: Point3, facingDeg: number, from: Point3): number {
  const az = (Math.atan2(from.x - listener.x, from.y - listener.y) * 180) / Math.PI
  let rel = az - facingDeg
  while (rel <= -180) rel += 360
  while (rel > 180) rel -= 360
  return rel
}

/** Equal-power gains for a source at a relative azimuth. Front and back are treated alike. */
export function earGains(relDeg: number): { left: number; right: number } {
  const pan = Math.sin((relDeg * Math.PI) / 180)
  return { left: Math.sqrt((1 - pan) / 2), right: Math.sqrt((1 + pan) / 2) }
}

/** Woodworth interaural time difference, ms; positive means the right ear hears it first. */
export function interauralDelayMs(relDeg: number): number {
  let lateral = Math.abs(relDeg)
  if (lateral > 90) lateral = 180 - lateral
  const t = (lateral * Math.PI) / 180
  const itd = ((HEAD_RADIUS_M / SPEED_OF_SOUND) * (t + Math.sin(t))) * 1000
  return relDeg >= 0 ? itd : -itd
}

function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return (s / 0xffffffff) * 2 - 1
  }
}

export function buildImpulseResponse(o: ImpulseOptions): ImpulseResponse {
  const ref = o.refDb ?? REFERENCE_DB
  const muted = o.muted ?? new Set<string>()
  const sr = o.sampleRate
  const arrivals = o.arrivals.filter(
    (a) => !muted.has(a.speakerId) && Number.isFinite(a.levelDb) && (a.order === 0 || o.reflections !== false),
  )
  const diffuse = o.diffuseField === false
    ? []
    : o.diffuse.filter((d) => !muted.has(d.speakerId) && Number.isFinite(d.levelDb))
  const times = [...arrivals.map((a) => a.timeMs), ...diffuse.map((d) => d.startMs)]
  if (times.length === 0) {
    return { left: new Float32Array(Math.round(sr * 0.05)), right: new Float32Array(Math.round(sr * 0.05)), startMs: 0 }
  }

  // Octave bands (or one flat band): gain offsets per band, and RT60 per band.
  const banded = o.bands !== undefined
  const nb = banded ? BAND_CENTRES.length : 1
  const diffuseBand = o.bands ? diffuseBands(o.bands.room, o.bands.airAbsorptionPerM, o.bands.reflectionOrder) : undefined
  const rts = diffuseBand ? diffuseBand.rt60S.map((r) => Math.max(0.05, r)) : [Math.max(0.05, o.rt60S)]
  const bandGains = (a: Arrival): number[] => o.bands
    ? arrivalBandOffsetsDb(o.bands.room, o.bands.airAbsorptionPerM, a.pathM, a.order > 0 ? a.hits : undefined).map((db) => 10 ** (db / 20))
    : [1]

  const startMs = Math.min(...times) - LEAD_MS
  const tailS = diffuse.length ? Math.min(4, Math.max(...rts) * 1.1) : 0.05
  const endMs = Math.max(...times) + tailS * 1000 + 2
  const length = Math.ceil(((endMs - startMs) / 1000) * sr)
  const lefts = Array.from({ length: nb }, () => new Float32Array(length))
  const rights = Array.from({ length: nb }, () => new Float32Array(length))

  // Fractional delays are split linearly between neighbouring samples.
  const add = (buf: Float32Array, ms: number, value: number) => {
    const pos = ((ms - startMs) / 1000) * sr
    const i = Math.floor(pos)
    const f = pos - i
    if (i >= 0 && i < length) buf[i] += value * (1 - f)
    if (i + 1 >= 0 && i + 1 < length) buf[i + 1] += value * f
  }

  const smearRnd = random((o.seed ?? 1) + 101)
  for (const a of arrivals) {
    const energy = 10 ** ((a.levelDb - ref) / 10)
    const smooth = a.order > 0 && o.smoothReflections !== false
    const spike = Math.sqrt(smooth ? energy * REFLECTION_SPIKE_SHARE : energy)
    const rel = a.from ? relativeAzimuthDeg(o.listener, o.facingDeg, a.from) : 0
    const g = earGains(rel)
    const itd = interauralDelayMs(rel)
    const tL = a.timeMs + Math.max(0, itd)
    const tR = a.timeMs + Math.max(0, -itd)
    const gains = bandGains(a)
    // The same tail noise in every band, so equal band gains add back to it exactly.
    let tail: Float32Array | null = null
    if (smooth) {
      // Tail A e^(−t/τ) × uniform noise: Σ a² ≈ A²/3 · sr·τ/2, set equal to the rest of the energy.
      const tauS = (REFLECTION_SMEAR_MS * a.order) / 1000
      const amp = Math.sqrt((6 * energy * (1 - REFLECTION_SPIKE_SHARE)) / (sr * tauS))
      tail = new Float32Array(Math.ceil(5 * tauS * sr))
      for (let k = 0; k < tail.length; k++) tail[k] = amp * Math.exp(-(k + 1) / (tauS * sr)) * smearRnd()
    }
    for (let b = 0; b < nb; b++) {
      const gb = gains[b]
      if (!(gb > 0)) continue
      add(lefts[b], tL, spike * g.left * gb)
      add(rights[b], tR, spike * g.right * gb)
      if (tail) {
        for (let k = 0; k < tail.length; k++) {
          add(lefts[b], tL + ((k + 1) / sr) * 1000, tail[k] * g.left * gb)
          add(rights[b], tR + ((k + 1) / sr) * 1000, tail[k] * g.right * gb)
        }
      }
    }
  }

  // Diffuse: amplitude A e^(−6.91 t / RT). Σ a² ≈ A² · sr · RT / 13.8 must equal the energy, split half per ear.
  // Each band uses its own RT60 and level, with the same noise in every band.
  diffuse.forEach((d, di) => {
    const energy = 10 ** ((d.levelDb - ref) / 10)
    const first = Math.max(0, Math.round(((d.startMs - startMs) / 1000) * sr))
    const onset = (ONSET_MS / 1000) * sr
    const nl = random((o.seed ?? 1) + 2 * di)
    const nr = random((o.seed ?? 1) + 2 * di + 1)
    const noiseL = new Float32Array(length - first)
    const noiseR = new Float32Array(length - first)
    for (let i = 0; i < noiseL.length; i++) { noiseL[i] = nl(); noiseR[i] = nr() }
    for (let b = 0; b < nb; b++) {
      const rt = rts[b]
      const e = energy * (diffuseBand ? 10 ** (diffuseBand.offsetsDb[b] / 10) : 1)
      if (!(e > 0)) continue
      // Uniform noise in [−1, 1] has mean square 1/3, hence the factor of 3.
      const amp = Math.sqrt((3 * e / 2) * 13.8155 / (sr * rt))
      const decay = 6.9078 / rt
      for (let i = 0; i < noiseL.length; i++) {
        const env = amp * Math.exp((-decay * i) / sr) * Math.min(1, i / onset)
        lefts[b][first + i] += env * noiseL[i]
        rights[b][first + i] += env * noiseR[i]
      }
    }
  })

  if (!banded) return { left: lefts[0], right: rights[0], startMs }
  return { left: sumBands(lefts, sr), right: sumBands(rights, sr), startMs }
}

/** Sum of squares of a signal: its energy. */
export function energyOf(...bufs: Float32Array[]): number {
  let e = 0
  for (const b of bufs) for (const v of b) e += v * v
  return e
}
