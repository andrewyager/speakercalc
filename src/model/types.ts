/** Data shapes for the app. Units as in CLAUDE.md. */
import type { PolarData } from '../acoustics/directivity'
import type { Room } from '../acoustics/room'
import type { SimSettings, SpeakerRole } from '../acoustics/simulate'

/**
 * A speaker model in the library: what the spec sheet says. Optional numbers
 * are ones a manufacturer may not publish; missing means unknown, not zero.
 */
export interface SpeakerModel {
  id: string
  manufacturer: string
  model: string
  description?: string
  /** Amplifier built in. */
  powered?: boolean
  /** dB SPL at 1 W / 1 m. Without it the speaker is driven by its 1 m level. */
  sensitivityDb?: number
  powerContinuousW?: number
  powerPeakW?: number
  /** Continuous max SPL at 1 m. */
  maxSplDb?: number
  /** Peak max SPL at 1 m. */
  maxSplPeakDb?: number
  impedanceOhms?: number
  coverageHorizontalDeg: number
  coverageVerticalDeg: number
  /** Lowest level relative to on axis, dB (negative). Default −25. */
  rearRejectionDb?: number
  /** Measured off-axis response, dB relative to on axis. */
  polar?: PolarData
  /** Where the figures came from. */
  source?: string
  notes?: string
}

/** A speaker placed in the room. */
export interface PlacedSpeaker {
  id: string
  name: string
  modelId: string
  role: SpeakerRole
  /** Amplifier power, for models with a sensitivity. */
  powerW: number
  /** On-axis level at 1 m, for models without a sensitivity. null = default. */
  levelDb: number | null
  x: number
  y: number
  z: number
  azimuthDeg: number
  tiltDeg: number
  /** Where a delay speaker is time-aligned: 'self' or a listener id. */
  delayReference: string
  /** Overrides the calculated delay when set. */
  manualDelayMs: number | null
}

export interface Listener {
  id: string
  name: string
  x: number
  y: number
  /** Ear height. */
  z: number
}

export interface ProjectSettings extends SimSettings {
  /**
   * 'auto': each delay speaker's offset is chosen from its level against the
   * mains at its check point (delays.ts autoDelay). 'fixed': offsetMs for all.
   */
  offsetMode: 'auto' | 'fixed'
  /** Precedence offset added to every delay speaker in fixed mode. */
  offsetMs: number
  /** Smallest offset auto mode uses, ms. */
  minOffsetMs: number
  /** Level allowance auto mode keeps in hand, dB. */
  haasMarginDb: number
  /** Headroom added when working out amplifier power. */
  headroomDb: number
  /** Level the system is designed to deliver. */
  targetSplDb: number
  gridResolutionM: number
  /** Height of the listening plane the map is drawn at. */
  listeningHeightM: number
}

export interface Project {
  version: 1
  name: string
  room: Room
  speakers: PlacedSpeaker[]
  listeners: Listener[]
  settings: ProjectSettings
}
