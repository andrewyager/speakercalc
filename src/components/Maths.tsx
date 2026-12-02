/**
 * "Show me the maths": the working behind a result, written out with the
 * numbers the simulator actually used. Every number comes from
 * src/acoustics (working.ts, delays.ts, simulate.ts precedenceSteps); this
 * file only lays them out.
 */
import type { Point3 } from '../acoustics/geometry'
import { plateauStartMs } from '../acoustics/precedence'
import { lateReflections, precedenceSteps, type Arrival, type PointResult, type SimSettings, type SimSpeaker } from '../acoustics/simulate'
import { speedOfSound } from '../acoustics/sound'
import { directWorking, energySumWorking } from '../acoustics/working'
import type { SpeakerStatus } from '../model/project'
import type { PlacedSpeaker, ProjectSettings } from '../model/types'
import { LOCALISATION_LABELS } from './colour'
import { bounceText } from './format'

/** Fixed decimals, with a proper minus sign. */
export const n = (v: number, dp = 1) => (Number.isFinite(v) ? v.toFixed(dp).replace('-', '−') : '—')
/** Signed term for a sum: "+ 3.0" or "− 3.0". */
export const term = (v: number, dp = 1) => (v < 0 ? `− ${n(-v, dp)}` : `+ ${n(v, dp)}`)
/** Scientific notation for energy terms: 7.76 × 10⁹. */
export function sci(v: number): string {
  if (!(v > 0)) return '0'
  const e = Math.floor(Math.log10(v))
  const sup = String(e).replace(/-/g, '⁻').replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)])
  return `${(v / 10 ** e).toFixed(2)} × 10${sup}`
}
const pt = (p: Point3) => `(${n(p.x)}, ${n(p.y)}, ${n(p.z)})`

/** How one delay speaker's delay was worked out: automatic (from level) or fixed offset. */
export function DelayMaths({ speaker, status, settings, nameOf, listenerName }: {
  speaker: PlacedSpeaker
  status: SpeakerStatus | undefined
  settings: ProjectSettings
  nameOf: (id: string) => string
  listenerName?: string
}) {
  const d = status?.delay
  const a = status?.auto
  const c = speedOfSound(settings.temperatureC)
  if (!d) return <p>No main speaker to align to.</p>
  const at = listenerName ? `listener “${listenerName}”` : 'the delay speaker itself'
  return (
    <div className="maths">
      <p className="mono">
        <b>1. Line up the arrival times</b> at {at}.<br />
        d<sub>main</sub> (to {nameOf(d.mainId)}, the nearest main) = {n(d.mainDistanceM, 2)} m; d<sub>delay</sub> = {n(d.delayDistanceM, 2)} m<br />
        path difference = ({n(d.mainDistanceM, 2)} − {n(d.delayDistanceM, 2)}) ÷ {n(c, 1)} × 1000 = <b>{n(d.pathDifferenceMs)} ms</b>
      </p>
      {a ? (
        <>
          <p className="mono">
            <b>2. Compare levels where it is aimed.</b> Check point {pt(a.checkPoint)} m
            {listenerName ? ' (the listener)' : ' (where its centre line meets the listening height)'}.<br />
            Delay speaker {n(a.delayLevelDb)} dB; loudest main ({nameOf(a.checkMainId)}) {n(a.mainsLevelDb)} dB
            → the delay speaker is <b>{a.levelDiffDb >= 0 ? `${n(a.levelDiffDb)} dB louder` : `${n(-a.levelDiffDb)} dB quieter`}</b>.
          </p>
          <p className="mono">
            <b>3. How much gap does that need?</b> Programme: {settings.programme === 'speech' ? 'speech' : 'sharp sounds'}, so the echo window W = {n(a.windowMs)} ms.
            The precedence effect lets the later sound be up to {n(a.maxDb)} dB louder once the gap reaches W ÷ 3 = {n(plateauStartMs(a.windowMs))} ms,
            and proportionally less before that.<br />
            Needed allowance = {n(a.levelDiffDb)} + {n(settings.haasMarginDb)} margin = {n(a.neededAllowanceDb)} dB
            {a.neededAllowanceDb <= 0
              ? <> → no gap needed for level.</>
              : <> → gap = min({n(a.neededAllowanceDb)} ÷ {n(a.maxDb)} × {n(plateauStartMs(a.windowMs))}, {n(plateauStartMs(a.windowMs))}) = <b>{n(a.neededGapMs)} ms</b>.</>}
            {a.tooLoudByDb > 0 && <><br /><span className="warn-text">That is more than {n(a.maxDb)} dB: no gap can hold it. Turn it down by about {n(a.tooLoudByDb)} dB.</span></>}
          </p>
          <p className="mono">
            <b>4. Set the offset.</b> Lining up at {at} already leaves a gap of {n(a.residualMs)} ms at the check point
            (= {n(d.pathDifferenceMs)} + ({n(a.checkDelayDistanceM, 2)} − {n(a.checkMainDistanceM, 2)}) ÷ {n(c, 1)} × 1000).<br />
            offset = max({n(settings.minOffsetMs)} minimum, {n(a.neededGapMs)} − {n(a.residualMs)}) = <b>{n(a.offsetMs)} ms</b><br />
            delay = {n(d.pathDifferenceMs)} + {n(a.offsetMs)} = <b>{n(a.delayMs)} ms</b>
            {d.clamped && ' (negative, so set to 0)'}; gap at the check point = <b>{n(a.gapAtCheckMs)} ms</b>
          </p>
        </>
      ) : (
        <p className="mono">
          <b>2. Add the fixed offset.</b> delay = {n(d.pathDifferenceMs)} + {n(d.offsetMs)} = <b>{n(d.delayMs)} ms</b>
          {d.clamped && ' (negative, so set to 0)'}
        </p>
      )}
      {speaker.manualDelayMs !== null && <p className="mono">Set by hand instead: <b>{n(speaker.manualDelayMs)} ms</b>.</p>}
    </div>
  )
}

const OUTCOME_TEXT: Record<string, string> = {
  first: 'first strong arrival: the lead',
  quiet: 'too quiet to matter',
  echo: 'past the echo window: heard as an echo',
  main: 'another main: part of the stage sound',
  fused: 'fuses with the lead',
  'too-loud': 'louder than allowed: pulls the image',
}

/** The precedence decision for some direct arrivals, step by step. */
export function PrecedenceMaths({ direct, settings, nameOf }: {
  direct: readonly Arrival[]
  settings: SimSettings
  nameOf: (id: string) => string
}) {
  const p = precedenceSteps(direct, settings)
  if (p.verdict === 'silent') return <p className="mono">Nothing reaches here.</p>
  const W = p.windowMs
  const knee = plateauStartMs(W)
  const M = settings.significanceDb
  return (
    <div className="maths">
      <p className="mono">
        Echo window W = {n(W)} ms ({settings.programme === 'speech' ? 'speech' : 'sharp sounds'}). Loudest direct sound {n(p.loudestDb)} dB,
        so anything below {n(p.loudestDb - M)} dB is ignored.
        Allowance A(t) = {n(M)} × t ÷ {n(knee)} up to t = {n(knee)} ms, then {n(M)} dB until W.
      </p>
      <div className="table-wrap">
        <table className="maths-table">
          <thead><tr><th>Speaker</th><th>Arrives</th><th>Gap t</th><th>Level</th><th>vs loudest main</th><th>Allowed A(t)</th><th>So</th></tr></thead>
          <tbody>
            {p.steps.map((s) => (
              <tr key={s.arrival.speakerId} className={`o-${s.outcome}`}>
                <td>{nameOf(s.arrival.speakerId)}</td>
                <td>{n(s.arrival.timeMs)} ms</td>
                <td>{n(s.lagMs)} ms</td>
                <td>{n(s.arrival.levelDb)} dB</td>
                <td>{term(s.levelDiffDb)} dB</td>
                <td>{s.arrival.role === 'delay' && s.outcome !== 'first' && s.outcome !== 'quiet'
                  ? (Number.isFinite(s.allowanceDb) ? (s.lagMs < knee ? `${n(M)} × ${n(s.lagMs)} ÷ ${n(knee)} = ${n(s.allowanceDb)} dB` : `${n(s.allowanceDb)} dB`) : '— (past W)')
                  : ''}</td>
                <td>{OUTCOME_TEXT[s.outcome]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mono"><b>Verdict: {LOCALISATION_LABELS[p.verdict]}.</b> {p.reason}</p>
    </div>
  )
}

/** Everything at one point: each direct sound, the totals, and the precedence decision. */
export function PointMaths({ simSpeakers, point, settings, result, muted, reflections = true, diffuse = true, nameOf }: {
  simSpeakers: readonly SimSpeaker[]
  point: Point3
  settings: SimSettings
  result: PointResult
  muted?: ReadonlySet<string>
  reflections?: boolean
  diffuse?: boolean
  nameOf: (id: string) => string
}) {
  const c = speedOfSound(settings.temperatureC)
  const live = simSpeakers.filter((s) => !muted?.has(s.id))
  const works = live.map((s) => directWorking(s, point, settings))
  const direct = energySumWorking(works.map((w) => w.levelDb))
  const per = result.perSpeaker.filter((s) => !muted?.has(s.speakerId))
  const refl = energySumWorking(reflections ? per.map((s) => s.reflectionsDb) : [])
  const diff = energySumWorking(diffuse ? per.map((s) => s.diffuseDb) : [])
  const parts = [direct.totalDb, refl.totalDb, diff.totalDb]
  const total = energySumWorking(parts)
  return (
    <div className="maths">
      <h4>1. Direct sound from each speaker at {pt(point)} m</h4>
      {muted && muted.size > 0 && <p className="hint">Muted speakers are left out.</p>}
      {works.map((w) => (
        <p key={w.speakerId} className="mono">
          <b>{nameOf(w.speakerId)}</b>: d = √({n(w.dx, 2)}² + {n(w.dy, 2)}² + {n(w.dz, 2)}²) = {n(w.distanceM, 2)} m;
          {' '}off axis {n(w.horizontalDeg, 0)}° across, {n(w.verticalDeg, 0)}° up/down → {n(w.offAxisDb)} dB
          <br />L = {n(w.splOneMetreDb)} − 20 log₁₀({n(w.distanceM, 2)}) {term(w.offAxisDb)} − {n(w.airLossDb, 2)} air = <b>{n(w.levelDb)} dB</b>
          <br />arrives = {n(w.delayMs)} delay + {n(w.distanceM, 2)} ÷ {n(c, 1)} × 1000 = <b>{n(w.arrivalMs)} ms</b>
        </p>
      ))}
      <h4>2. Where it seems to come from</h4>
      <PrecedenceMaths direct={result.arrivals.filter((a) => a.order === 0 && !muted?.has(a.speakerId))} settings={settings} nameOf={nameOf} />
      <h4>3. Reflections heard as echoes</h4>
      <LateMaths arrivals={result.arrivals.filter((a) => !muted?.has(a.speakerId) && (a.order === 0 || reflections))} settings={settings} nameOf={nameOf} />
      <h4>4. How loud</h4>
      <p className="mono">
        Direct = 10 log₁₀({direct.terms.map(sci).join(' + ') || '0'}) = <b>{n(direct.totalDb)} dB</b><br />
        Reflections ({reflections ? `image sources to order ${settings.reflectionOrder}` : 'switched off'}) = <b>{n(refl.totalDb)} dB</b>;
        {' '}diffuse field{diffuse ? '' : ' (switched off)'} = <b>{n(diff.totalDb)} dB</b><br />
        Total = 10 log₁₀({parts.filter(Number.isFinite).map((v) => `10^(${n(v)}/10)`).join(' + ') || '0'}) = <b>{n(total.totalDb)} dB</b>
      </p>
    </div>
  )
}

/** Reflections strong and late enough to be heard as a separate sound, with the test written out. */
export function LateMaths({ arrivals, settings, nameOf }: { arrivals: readonly Arrival[]; settings: SimSettings; nameOf: (id: string) => string }) {
  const late = lateReflections(arrivals, settings)
  const p = precedenceSteps(arrivals.filter((a) => a.order === 0), settings)
  return (
    <div className="maths">
      <p className="mono">
        A reflection is an echo risk when it is no more than {n(settings.significanceDb)} dB below the loudest direct sound
        ({n(p.loudestDb)} dB) and arrives more than W = {n(p.windowMs)} ms after the first strong direct sound.
        {late.length === 0 && <> None here.</>}
      </p>
      {late.length > 0 && (
        <div className="table-wrap">
          <table className="maths-table">
            <thead><tr><th>Speaker</th><th>Off</th><th>Path</th><th>Gap</th><th>Level</th><th>vs loudest direct</th></tr></thead>
            <tbody>
              {late.slice(0, 8).map((r, i) => (
                <tr key={i} className="o-echo">
                  <td>{nameOf(r.arrival.speakerId)}</td>
                  <td>{bounceText(r.arrival.hits)}</td>
                  <td>{n(r.arrival.pathM, 2)} m</td>
                  <td>{n(r.lagMs)} ms</td>
                  <td>{n(r.arrival.levelDb)} dB</td>
                  <td>{term(r.levelDiffDb)} dB</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
