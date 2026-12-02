/**
 * The intermediate numbers behind a result, for the worked sheet.
 * Every value here is what the simulator uses, broken into steps someone
 * can check with a calculator. Metres, degrees, dB, ms.
 */
import { offAxisAngles, offAxisAttenuationDb } from './directivity'
import { distance3, type Point3 } from './geometry'
import { absorptionArea, roomVolume, sabineRt60, surfaceAreas, SURFACE_IDS, type Room, type SurfaceId } from './room'
import type { SimSettings, SimSpeaker } from './simulate'
import { airLossDb, MIN_DISTANCE_M, travelTimeMs } from './sound'

export interface DirectWorking {
  speakerId: string
  dx: number
  dy: number
  dz: number
  distanceM: number
  horizontalDeg: number
  verticalDeg: number
  /** Off-axis attenuation, dB (0 or negative). */
  offAxisDb: number
  /** On-axis level at 1 m as driven. */
  splOneMetreDb: number
  /** 20 log10(d), with d at least 0.1 m. */
  distanceLossDb: number
  airLossDb: number
  /** splOneMetre − distanceLoss + offAxis − airLoss. */
  levelDb: number
  travelMs: number
  delayMs: number
  arrivalMs: number
}

/** Direct sound from one speaker to a point, step by step. */
export function directWorking(s: SimSpeaker, point: Point3, settings: SimSettings): DirectWorking {
  const distanceM = distance3(s.position, point)
  const angles = offAxisAngles(s.position, s, point)
  const offAxisDb = offAxisAttenuationDb(s.directivity, angles.horizontalDeg, angles.verticalDeg)
  const splOneMetreDb = s.powerW > 0 ? s.sensitivityDb + 10 * Math.log10(s.powerW) : -Infinity
  const distanceLossDb = 20 * Math.log10(Math.max(distanceM, MIN_DISTANCE_M))
  const air = airLossDb(distanceM, settings.airAbsorptionPerM)
  const travelMs = travelTimeMs(distanceM, settings.temperatureC)
  return {
    speakerId: s.id,
    dx: point.x - s.position.x,
    dy: point.y - s.position.y,
    dz: point.z - s.position.z,
    distanceM,
    horizontalDeg: angles.horizontalDeg,
    verticalDeg: angles.verticalDeg,
    offAxisDb,
    splOneMetreDb,
    distanceLossDb,
    airLossDb: air,
    levelDb: splOneMetreDb - distanceLossDb + offAxisDb - air,
    travelMs,
    delayMs: s.delayMs,
    arrivalMs: s.delayMs + travelMs,
  }
}

export interface EnergySumWorking {
  /** 10^(L/10) for each finite level, in the order given. */
  terms: number[]
  sum: number
  totalDb: number
}

/** The energy sum written out: total = 10 log10(Σ 10^(L/10)). */
export function energySumWorking(levelsDb: readonly number[]): EnergySumWorking {
  const terms = levelsDb.filter(Number.isFinite).map((l) => 10 ** (l / 10))
  const sum = terms.reduce((a, b) => a + b, 0)
  return { terms, sum, totalDb: sum > 0 ? 10 * Math.log10(sum) : -Infinity }
}

export interface SabineWorking {
  volumeM3: number
  surfaces: { id: SurfaceId; areaM2: number; absorption: number; sabins: number }[]
  airSabins: number
  totalSabins: number
  rt60S: number
}

/** RT60 = 0.161 V / (Σ Sα + 4mV), with each surface's share. */
export function sabineWorking(room: Room, airAbsorptionPerM: number): SabineWorking {
  const areas = surfaceAreas(room)
  const surfaces = SURFACE_IDS.map((id) => ({
    id,
    areaM2: areas[id],
    absorption: room.surfaces[id].absorption,
    sabins: areas[id] * room.surfaces[id].absorption,
  }))
  const volumeM3 = roomVolume(room)
  const airSabins = 4 * airAbsorptionPerM * volumeM3
  return {
    volumeM3,
    surfaces,
    airSabins,
    totalSabins: absorptionArea(room, airAbsorptionPerM),
    rt60S: sabineRt60(room, airAbsorptionPerM),
  }
}
