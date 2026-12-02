/**
 * Test signals for the listening demo, generated in code (no audio files).
 * Each returns one loop of mono samples in [−1, 1] at the given sample rate.
 * Sharp starts (clicks, bursts, drums) make the precedence effect easiest to hear.
 */

export type SignalKind = 'clicks' | 'bursts' | 'drums' | 'claps'

export const SIGNALS: { value: SignalKind; label: string }[] = [
  { value: 'clicks', label: 'Clicks (easiest to hear the jump)' },
  { value: 'bursts', label: 'Noise bursts' },
  { value: 'claps', label: 'Hand claps (single, sharp)' },
  { value: 'drums', label: 'Drum loop' },
]

/** Repeatable pseudo-random numbers so a loop sounds the same every time. */
function noise(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return (s / 0xffffffff) * 2 - 1
  }
}

export function generateSignal(kind: SignalKind, sampleRate: number): Float32Array {
  const seconds = kind === 'drums' ? 2 : 1
  const out = new Float32Array(Math.round(sampleRate * seconds))
  const rnd = noise(7)
  const at = (t: number) => Math.round(t * sampleRate)

  const click = (t: number) => {
    const i = at(t)
    for (let k = 0; k < 48 && i + k < out.length; k++) out[i + k] += 0.9 * Math.exp(-k / 6) * (k % 2 ? -1 : 1)
  }
  const burst = (t: number, ms: number, gain: number, decayMs: number) => {
    const i = at(t)
    const n = at(ms / 1000)
    for (let k = 0; k < n && i + k < out.length; k++) out[i + k] += gain * rnd() * Math.exp(-k / (sampleRate * decayMs / 1000))
  }
  const kick = (t: number) => {
    const i = at(t)
    let phase = 0
    for (let k = 0; k < at(0.25) && i + k < out.length; k++) {
      const time = k / sampleRate
      phase += (2 * Math.PI * (50 + 110 * Math.exp(-time * 30))) / sampleRate
      out[i + k] += 0.9 * Math.sin(phase) * Math.exp(-time * 12)
    }
  }

  switch (kind) {
    case 'clicks':
      click(0)
      click(0.5)
      break
    case 'bursts':
      burst(0, 25, 0.7, 8)
      burst(0.5, 25, 0.7, 8)
      break
    case 'claps':
      // One clap: a cluster of sharp spikes within 1.5 ms, then a short noisy
      // decay (about 5 ms). No second hit, so any doubling you hear is the room.
      for (const t of [0, 0.5]) {
        click(t)
        click(t + 0.0006)
        click(t + 0.0014)
        burst(t, 30, 0.5, 5)
      }
      break
    case 'drums':
      for (const t of [0, 0.75, 1, 1.5]) kick(t)
      for (const t of [0.5, 1.5]) burst(t, 150, 0.5, 40)
      for (let t = 0; t < 2; t += 0.25) burst(t + 0.125, 30, 0.18, 6)
      break
  }
  let peak = 0
  for (const v of out) peak = Math.max(peak, Math.abs(v))
  if (peak > 0.95) for (let k = 0; k < out.length; k++) out[k] *= 0.95 / peak
  return out
}
