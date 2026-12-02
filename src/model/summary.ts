/**
 * A short record of a simulation run, stored with each server version so
 * runs can be compared without reopening them.
 */
import { eyringRt60, sabineRt60 } from '../acoustics/room'
import type { Localisation, PointResult } from '../acoustics/simulate'
import type { SpeakerStatus } from './project'
import type { Project } from './types'

export interface SimulationSummary {
  temperatureC: number
  reflectionOrder: number
  diffuse: boolean
  speakers: number
  rt60SabineS: number
  rt60EyringS: number
  listeners: { name: string; totalDb: number | null; directDb: number | null; localisation: Localisation | null }[]
  /** Loudest minus quietest listener, dB. */
  spreadDb: number | null
  delays: { name: string; delayMs: number }[]
  /** Level map range at the listening height. */
  map: { minDb: number; maxDb: number } | null
}

/** JSON has no Infinity: unknown or silent becomes null. */
const finite = (v: number | undefined) => (v !== undefined && Number.isFinite(v) ? Math.round(v * 10) / 10 : null)

export function summarise(
  project: Project,
  statuses: Record<string, SpeakerStatus>,
  listenerResults: readonly (PointResult | null)[],
  map: { min: number; max: number } | null,
): SimulationSummary {
  const listeners = project.listeners.map((l, i) => {
    const r = listenerResults[i]
    return { name: l.name, totalDb: finite(r?.totalDb), directDb: finite(r?.directDb), localisation: r?.localisation ?? null }
  })
  const totals = listeners.map((l) => l.totalDb).filter((v): v is number => v !== null)
  const air = project.settings.airAbsorptionPerM
  return {
    temperatureC: project.settings.temperatureC,
    reflectionOrder: project.settings.reflectionOrder,
    diffuse: project.settings.diffuse,
    speakers: project.speakers.length,
    rt60SabineS: Math.round(sabineRt60(project.room, air) * 100) / 100,
    rt60EyringS: Math.round(eyringRt60(project.room, air) * 100) / 100,
    listeners,
    spreadDb: totals.length ? Math.round((Math.max(...totals) - Math.min(...totals)) * 10) / 10 : null,
    delays: project.speakers
      .filter((s) => s.role === 'delay')
      .map((s) => ({ name: s.name, delayMs: Math.round((statuses[s.id]?.delayMs ?? 0) * 10) / 10 })),
    map: map && Number.isFinite(map.min) && Number.isFinite(map.max)
      ? { minDb: Math.round(map.min * 10) / 10, maxDb: Math.round(map.max * 10) / 10 }
      : null,
  }
}
