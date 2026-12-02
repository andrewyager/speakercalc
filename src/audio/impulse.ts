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
 * - The diffuse field is decaying noise per speaker, starting at that
 *   speaker's direct arrival, with energy equal to its diffuse level and an
 *   exponential decay set by RT60 (−60 dB over RT60).
 */
import type { Point3 } from '../acoustics/geometry'
import type { Arrival } from '../acoustics/simulate'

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
  const startMs = Math.min(...times) - LEAD_MS
  const rt = Math.max(0.05, o.rt60S)
  const tailS = diffuse.length ? Math.min(4, rt * 1.1) : 0.05
  const endMs = Math.max(...times) + tailS * 1000 + 2
  const length = Math.ceil(((endMs - startMs) / 1000) * sr)
  const left = new Float32Array(length)
  const right = new Float32Array(length)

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
    add(left, tL, spike * g.left)
    add(right, tR, spike * g.right)
    if (smooth) {
      // Tail A e^(−t/τ) × uniform noise: Σ a² ≈ A²/3 · sr·τ/2, set equal to the rest of the energy.
      const tauS = (REFLECTION_SMEAR_MS * a.order) / 1000
      const amp = Math.sqrt((6 * energy * (1 - REFLECTION_SPIKE_SHARE)) / (sr * tauS))
      const n = Math.ceil(5 * tauS * sr)
      for (let k = 1; k <= n; k++) {
        const env = amp * Math.exp(-k / (tauS * sr))
        add(left, tL + (k / sr) * 1000, env * g.left * smearRnd())
        add(right, tR + (k / sr) * 1000, env * g.right * smearRnd())
      }
    }
  }

  // Diffuse: amplitude A e^(−6.91 t / RT). Σ a² ≈ A² · sr · RT / 13.8 must equal the energy, split half per ear.
  const rnd = random(o.seed ?? 1)
  const decay = 6.9078 / rt
  for (const d of diffuse) {
    const energy = 10 ** ((d.levelDb - ref) / 10)
    // Uniform noise in [−1, 1] has mean square 1/3, hence the factor of 3.
    const amp = Math.sqrt((3 * energy / 2) * 13.8155 / (sr * rt))
    const first = Math.max(0, Math.round(((d.startMs - startMs) / 1000) * sr))
    const onset = (ONSET_MS / 1000) * sr
    for (let i = first; i < length; i++) {
      const t = (i - first) / sr
      const env = amp * Math.exp(-decay * t) * Math.min(1, (i - first) / onset)
      left[i] += env * rnd()
      right[i] += env * rnd()
    }
  }
  return { left, right, startMs }
}

/** Sum of squares of a signal: its energy. */
export function energyOf(...bufs: Float32Array[]): number {
  let e = 0
  for (const b of bufs) for (const v of b) e += v * v
  return e
}
