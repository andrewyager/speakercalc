import example from '../../data/speakers.example.json'
import real from '../../data/speakers.real.json'
import { parseLibrary } from '../speakers/validate'
import type { SpeakerModel } from './types'

/** Real models from manufacturers' published data (data/speakers.real.json). */
export const REAL_LIBRARY: SpeakerModel[] = parseLibrary(real).speakers

/** Made-up teaching models from docs/acoustics.md (data/speakers.example.json). */
export const EXAMPLE_LIBRARY: SpeakerModel[] = parseLibrary(example).speakers

/** Everything shipped with the app, read through the same validator as imports. */
export const BUILT_IN_LIBRARY: SpeakerModel[] = [...REAL_LIBRARY, ...EXAMPLE_LIBRARY]

/** Add any built-in models missing from a library (by id), keeping the user's own versions. */
export function withBuiltIns(library: readonly SpeakerModel[]): SpeakerModel[] {
  const ids = new Set(library.map((m) => m.id))
  return [...library, ...BUILT_IN_LIBRARY.filter((m) => !ids.has(m.id))]
}
