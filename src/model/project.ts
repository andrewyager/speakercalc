/** Project defaults and the step from what the user placed to what the simulator needs. */
import { alignDelay, autoDelay, delayCheckPoint, type AutoDelayWorking, type DelayResult } from '../acoustics/delays'
import { aimVector } from '../acoustics/directivity'
import type { Point3 } from '../acoustics/geometry'
import { echoWindowMs } from '../acoustics/precedence'
import { directWorking } from '../acoustics/working'
import { findMaterial } from '../acoustics/materials'
import { SURFACE_IDS, type Room, type Surface, type SurfaceId } from '../acoustics/room'
import { DEFAULT_SIM_SETTINGS, type SimSpeaker } from '../acoustics/simulate'
import { driveMode, maxContinuousSplDb, onAxisLevelDb } from '../acoustics/rating'
import type { Listener, PlacedSpeaker, Project, ProjectSettings, SpeakerModel } from './types'

export function surfaceFromMaterial(id: string): Surface {
  const m = findMaterial(id)
  return m ? { absorption: m.absorption, scattering: m.scattering, materialId: m.id } : { absorption: 0.1, scattering: 0.1 }
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  ...DEFAULT_SIM_SETTINGS,
  offsetMode: 'auto',
  offsetMs: 15,
  minOffsetMs: 2,
  haasMarginDb: 3,
  headroomDb: 10,
  targetSplDb: 95,
  gridResolutionM: 0.5,
  listeningHeightM: 1.6,
}

const DEFAULT_MATERIALS: Record<SurfaceId, string> = {
  floor: 'audience-standing',
  ceiling: 'plasterboard',
  front: 'curtain',
  back: 'brick',
  left: 'plasterboard',
  right: 'plasterboard',
}

export function defaultRoom(): Room {
  const surfaces = Object.fromEntries(SURFACE_IDS.map((id) => [id, surfaceFromMaterial(DEFAULT_MATERIALS[id])]))
  return { widthM: 24, lengthM: 40, heightM: 9, surfaces: surfaces as Record<SurfaceId, Surface> }
}

let counter = 0
export function newId(prefix: string): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter}`
}

export function defaultProject(): Project {
  return {
    version: 1,
    name: 'New event',
    room: defaultRoom(),
    speakers: [
      { id: 'main-l', name: 'Main L', modelId: 'martin-audio-x12', role: 'main', powerW: 250, levelDb: null, x: 4, y: 1, z: 5, azimuthDeg: 10, tiltDeg: 8, delayReference: 'self', manualDelayMs: null },
      { id: 'main-r', name: 'Main R', modelId: 'martin-audio-x12', role: 'main', powerW: 250, levelDb: null, x: 20, y: 1, z: 5, azimuthDeg: -10, tiltDeg: 8, delayReference: 'self', manualDelayMs: null },
      { id: 'delay-1', name: 'Delay 1', modelId: 'martin-audio-cdd12', role: 'delay', powerW: 120, levelDb: null, x: 12, y: 22, z: 4.5, azimuthDeg: 0, tiltDeg: 12, delayReference: 'self', manualDelayMs: null },
    ],
    listeners: [{ id: 'listener-1', name: 'Back of room', x: 12, y: 34, z: 1.6 }],
    settings: { ...DEFAULT_SETTINGS },
  }
}

export interface SpeakerStatus {
  model?: SpeakerModel
  delay?: DelayResult
  /** The working behind an automatic offset (offset mode "auto"). */
  auto?: AutoDelayWorking
  /** Delay actually used: manual if set, otherwise calculated, 0 for mains. */
  delayMs: number
  /** 'power' (set watts) or 'level' (set the 1 m level), from the model. */
  drive: 'power' | 'level'
  /** On-axis level at 1 m as driven. */
  splOneMetreDb: number
  /** Continuous max at 1 m, if it can be worked out. */
  maxContinuousDb?: number
  warnings: string[]
}

/** Work out delays and warnings for every placed speaker. */
export function speakerStatuses(project: Project, library: readonly SpeakerModel[]): Record<string, SpeakerStatus> {
  const mains = project.speakers
    .filter((s) => s.role === 'main')
    .map((s) => ({ id: s.id, position: { x: s.x, y: s.y, z: s.z } }))
  const out: Record<string, SpeakerStatus> = {}
  for (const s of project.speakers) {
    const model = library.find((m) => m.id === s.modelId)
    const warnings: string[] = []
    const drive = model ? driveMode(model) : 'power'
    const splOneMetreDb = model ? onAxisLevelDb(model, s.powerW, s.levelDb) : -Infinity
    const maxContinuousDb = model ? maxContinuousSplDb(model) : undefined
    if (!model) warnings.push(`Model "${s.modelId}" is not in the speaker library.`)
    else {
      if (drive === 'power' && model.powerContinuousW !== undefined && s.powerW > model.powerContinuousW) {
        warnings.push(`${s.powerW} W is more than the ${model.powerContinuousW} W continuous rating.`)
      }
      if (maxContinuousDb !== undefined && splOneMetreDb > maxContinuousDb + 0.05) {
        warnings.push(`${splOneMetreDb.toFixed(1)} dB at 1 m is above the ${maxContinuousDb.toFixed(1)} dB continuous maximum${model.maxSplDb === undefined && model.maxSplPeakDb !== undefined ? ' (peak less 6 dB crest factor)' : ''}.`)
      }
      if (model.maxSplPeakDb !== undefined && splOneMetreDb > model.maxSplPeakDb) {
        warnings.push(`${splOneMetreDb.toFixed(1)} dB at 1 m is above even the ${model.maxSplPeakDb} dB peak rating.`)
      }
    }
    out[s.id] = { model, delayMs: 0, drive, splOneMetreDb, maxContinuousDb, warnings }
  }

  // Delays come second: the automatic offset needs every speaker's level.
  const settings = project.settings
  const levelAt = (id: string, point: Point3): number => {
    const sim = simSpeakerFor(project.speakers.find((p) => p.id === id)!, out[id])
    return sim ? directWorking(sim, point, settings).levelDb : -Infinity
  }
  for (const s of project.speakers) {
    if (s.role !== 'delay') continue
    const st = out[s.id]
    const listener = project.listeners.find((l) => l.id === s.delayReference)
    const self = { x: s.x, y: s.y, z: s.z }
    const reference = listener ? { x: listener.x, y: listener.y, z: listener.z } : self
    if (s.delayReference !== 'self' && !listener) st.warnings.push('Its reference listener was removed; aligned at the speaker instead.')
    if (settings.offsetMode === 'auto') {
      const checkPoint = listener
        ? reference
        : delayCheckPoint(self, aimVector(s), project.room.widthM, project.room.lengthM, settings.listeningHeightM)
      const auto = autoDelay({
        mains,
        delaySpeaker: self,
        reference,
        checkPoint,
        mainsLevelDb: Math.max(...mains.map((m) => levelAt(m.id, checkPoint))),
        delayLevelDb: levelAt(s.id, checkPoint),
        temperatureC: settings.temperatureC,
        windowMs: echoWindowMs(settings),
        maxDb: settings.significanceDb,
        marginDb: settings.haasMarginDb,
        minOffsetMs: settings.minOffsetMs,
      })
      if (auto) {
        st.auto = auto
        st.delay = { ...auto.alignment, offsetMs: auto.offsetMs, delayMs: auto.delayMs, clamped: auto.alignment.pathDifferenceMs + auto.offsetMs < 0 }
        if (auto.tooLoudByDb > 0) {
          st.warnings.push(`At its check point it is ${auto.levelDiffDb.toFixed(1)} dB louder than the mains; precedence holds at most ${settings.significanceDb} dB. Turn it down about ${auto.tooLoudByDb.toFixed(1)} dB or the sound will seem to come from it.`)
        }
      }
    } else {
      st.delay = alignDelay(mains, self, reference, settings.temperatureC, settings.offsetMs)
    }
    if (!st.delay) st.warnings.push('No main speaker to align to.')
    else if (st.delay.clamped) st.warnings.push('This speaker is further from the reference than the main, so the delay is clamped to 0 ms.')
    st.delayMs = s.manualDelayMs ?? st.delay?.delayMs ?? 0
  }
  return out
}

/** One placed speaker in the form the simulator takes, or undefined without a model. */
function simSpeakerFor(s: PlacedSpeaker, st: SpeakerStatus | undefined): SimSpeaker | undefined {
  if (!st?.model) return undefined
  return {
    id: s.id,
    role: s.role,
    position: { x: s.x, y: s.y, z: s.z },
    azimuthDeg: s.azimuthDeg,
    tiltDeg: s.tiltDeg,
    // Both drive modes come down to an on-axis 1 m level, given to the
    // simulator as a 1 W sensitivity.
    sensitivityDb: st.splOneMetreDb,
    powerW: 1,
    directivity: st.model,
    delayMs: st.delayMs,
  }
}

/** The speakers in the form the simulator takes. Speakers without a model are left out. */
export function toSimSpeakers(project: Project, statuses: Record<string, SpeakerStatus>): SimSpeaker[] {
  return project.speakers.flatMap((s) => simSpeakerFor(s, statuses[s.id]) ?? [])
}

const SPEAKER_FALLBACK: Partial<PlacedSpeaker> = { delayReference: 'self', manualDelayMs: null, azimuthDeg: 0, tiltDeg: 0, levelDb: null }

/** Read a saved project, filling anything missing from the defaults. Throws a readable error if hopeless. */
export function readProject(input: unknown): Project {
  if (typeof input !== 'object' || input === null) throw new Error('A project file must be a JSON object.')
  const p = input as Partial<Project>
  if (!p.room || !Array.isArray(p.speakers)) throw new Error('This does not look like a Speaker Planner project (no room or speakers).')
  const base = defaultProject()
  const room: Room = {
    widthM: Number(p.room.widthM) || base.room.widthM,
    lengthM: Number(p.room.lengthM) || base.room.lengthM,
    heightM: Number(p.room.heightM) || base.room.heightM,
    surfaces: { ...base.room.surfaces, ...p.room.surfaces },
  }
  return {
    version: 1,
    name: typeof p.name === 'string' ? p.name : base.name,
    room,
    speakers: p.speakers.map((s: Partial<PlacedSpeaker>) => ({ ...SPEAKER_FALLBACK, ...s }) as PlacedSpeaker),
    listeners: Array.isArray(p.listeners) ? (p.listeners as Listener[]) : [],
    settings: { ...DEFAULT_SETTINGS, ...p.settings },
  }
}
