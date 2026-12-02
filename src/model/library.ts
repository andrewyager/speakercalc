import example from '../../data/speakers.example.json'
import { parseLibrary } from '../speakers/validate'
import type { SpeakerModel } from './types'

/** The models shipped with the app, read through the same validator as imports. */
export const BUILT_IN_LIBRARY: SpeakerModel[] = parseLibrary(example).speakers
