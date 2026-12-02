import { distance3 } from '../acoustics/geometry'
import { eyringRt60, meanAbsorption, roomVolume, sabineRt60 } from '../acoustics/room'
import type { PointResult, SimSpeaker } from '../acoustics/simulate'
import { echoWindowMs } from '../acoustics/precedence'
import { DelayMaths, PointMaths } from './Maths'
import { requiredOneMetreDb } from '../acoustics/rating'
import { powerForTargetSpl, speedOfSound } from '../acoustics/sound'
import type { SpeakerStatus } from '../model/project'
import type { Project } from '../model/types'
import { LOCALISATION_COLOURS, LOCALISATION_LABELS, rgb } from './colour'
import { fmtDb, fmtM, fmtMs, fmtS, fmtW } from './format'

interface Props {
  project: Project
  statuses: Record<string, SpeakerStatus>
  result: PointResult | null
  pointLabel: string
  simSpeakers?: readonly SimSpeaker[]
}

export function ResultsPanel({ project, statuses, result, pointLabel, simSpeakers }: Props) {
  const { settings, room } = project
  const nameOf = (id: string) => project.speakers.find((s) => s.id === id)?.name ?? id
  const c = speedOfSound(settings.temperatureC)
  const delays = project.speakers.filter((s) => s.role === 'delay')

  return (
    <>
      <section className="panel">
        <h2>At {pointLabel}</h2>
        {!result ? (
          <p className="hint">Click the floor or select a listener to see what arrives there.</p>
        ) : (
          <>
            <p className="coords">
              x {result.point.x.toFixed(1)} m, y {result.point.y.toFixed(1)} m, ear height {result.point.z.toFixed(1)} m
            </p>
            <dl className="big-numbers">
              <div><dt>Total</dt><dd>{fmtDb(result.totalDb)}</dd></div>
              <div><dt>Direct</dt><dd>{fmtDb(result.directDb)}</dd></div>
              <div><dt>Reflections</dt><dd>{fmtDb(result.reflectionsDb)}</dd></div>
              <div><dt>Diffuse</dt><dd>{fmtDb(result.diffuseDb)}</dd></div>
              <div><dt>Direct / rest</dt><dd>{Number.isFinite(result.directToReverberantDb) ? `${result.directToReverberantDb.toFixed(1)} dB` : 'direct only'}</dd></div>
            </dl>
            <p className="verdict">
              <span className="swatch" style={{ background: rgb(LOCALISATION_COLOURS[result.localisation]) }} aria-hidden="true" />
              {LOCALISATION_LABELS[result.localisation]}
            </p>
            {Number.isFinite(result.totalDb) && result.totalDb < settings.targetSplDb && (
              <p className="hint">Below the {settings.targetSplDb} dB target by {(settings.targetSplDb - result.totalDb).toFixed(1)} dB.</p>
            )}

            <div className="table-scroll">
              <table className="data">
                <thead>
                  <tr><th>Speaker</th><th>Dist.</th><th>Direct</th><th>Refl.</th><th>Total</th><th>Arrives</th></tr>
                </thead>
                <tbody>
                  {result.perSpeaker.map((s) => {
                    const sp = project.speakers.find((x) => x.id === s.speakerId)!
                    return (
                      <tr key={s.speakerId}>
                        <td>{sp.name}</td>
                        <td>{fmtM(distance3({ x: sp.x, y: sp.y, z: sp.z }, result.point))}</td>
                        <td>{fmtDb(s.directDb)}</td>
                        <td>{fmtDb(s.reflectionsDb)}</td>
                        <td>{fmtDb(s.totalDb)}</td>
                        <td>{fmtMs(s.arrivalMs)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <Echogram result={result} nameOf={nameOf} windowMs={echoWindowMs(settings)} />
            {simSpeakers && (
              <details className="show-maths">
                <summary>Show me the maths</summary>
                <PointMaths simSpeakers={simSpeakers} point={result.point} settings={settings} result={result} nameOf={nameOf} />
              </details>
            )}
          </>
        )}
      </section>

      <section className="panel">
        <h2>Delay times</h2>
        <p className="hint">c = 331.3 + 0.606 × {settings.temperatureC} °C = {c.toFixed(1)} m/s · {settings.offsetMode === 'auto' ? 'offsets automatic, from level' : `offset ${settings.offsetMs} ms`}</p>
        {delays.length === 0 && <p className="hint">No delay speakers yet.</p>}
        {delays.map((s) => {
          const st = statuses[s.id]
          const d = st?.delay
          const ref = s.delayReference === 'self' ? 'at the speaker' : `at ${project.listeners.find((l) => l.id === s.delayReference)?.name ?? 'the speaker'}`
          return (
            <div key={s.id} className="working">
              <h3>{s.name} <small>aligned {ref}</small></h3>
              {d ? (
                <p className="mono">
                  ({d.mainDistanceM.toFixed(2)} − {d.delayDistanceM.toFixed(2)}) ÷ {c.toFixed(1)} × 1000 + {d.offsetMs.toFixed(1)}
                  {' '}= {d.pathDifferenceMs.toFixed(1)} + {d.offsetMs.toFixed(1)} = <strong>{fmtMs(d.delayMs)}</strong>
                  <br />
                  <span className="hint">d_main to {nameOf(d.mainId)}{st.auto ? ` · offset automatic: ${st.auto.levelDiffDb >= 0 ? `${st.auto.levelDiffDb.toFixed(1)} dB louder` : `${(-st.auto.levelDiffDb).toFixed(1)} dB quieter`} than the mains where aimed` : ''}{d.clamped ? ' · clamped at 0' : ''}</span>
                  {s.manualDelayMs !== null && <><br />Manual override: <strong>{fmtMs(s.manualDelayMs)}</strong></>}
                </p>
              ) : (
                <p className="hint">Add a main speaker to align to.</p>
              )}
              {d && (
                <details className="show-maths">
                  <summary>Show me the maths</summary>
                  <DelayMaths speaker={s} status={st} settings={settings} nameOf={nameOf}
                    listenerName={project.listeners.find((l) => l.id === s.delayReference)?.name} />
                </details>
              )}
            </div>
          )
        })}
      </section>

      <section className="panel">
        <h2>Room acoustics</h2>
        <dl className="kv">
          <dt>Volume</dt><dd>{Math.round(roomVolume(room))} m³</dd>
          <dt>Mean absorption ᾱ</dt><dd>{meanAbsorption(room, settings.airAbsorptionPerM).toFixed(3)}</dd>
          <dt>RT60 (Sabine)</dt><dd>{fmtS(sabineRt60(room, settings.airAbsorptionPerM))}</dd>
          <dt>RT60 (Eyring)</dt><dd>{fmtS(eyringRt60(room, settings.airAbsorptionPerM))}</dd>
        </dl>
        {result && (
          <>
            <h3>To reach {settings.targetSplDb} dB here (+{settings.headroomDb} dB headroom), each speaker alone, direct sound only</h3>
            <table className="data">
              <tbody>
                {project.speakers.map((s) => {
                  const st = statuses[s.id]
                  const m = st?.model
                  if (!m) return null
                  const d = distance3({ x: s.x, y: s.y, z: s.z }, result.point)
                  if (st.drive === 'power') {
                    const p = powerForTargetSpl(settings.targetSplDb, m.sensitivityDb!, d, settings.headroomDb)
                    const over = m.powerContinuousW !== undefined && p > m.powerContinuousW
                    return (
                      <tr key={s.id} className={over ? 'over' : ''}>
                        <td>{s.name}</td>
                        <td>{fmtW(p)}</td>
                        <td>{m.powerContinuousW === undefined ? 'no rating published' : over ? `over ${m.powerContinuousW} W rating` : 'within rating'}</td>
                      </tr>
                    )
                  }
                  const need = requiredOneMetreDb(settings.targetSplDb, d, settings.headroomDb)
                  const max = st.maxContinuousDb
                  const over = max !== undefined && need > max
                  return (
                    <tr key={s.id} className={over ? 'over' : ''}>
                      <td>{s.name}</td>
                      <td>{fmtDb(need)} at 1 m</td>
                      <td>{max === undefined ? 'no max published' : over ? `over ${max.toFixed(1)} dB max` : 'within max'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </>
        )}
      </section>
    </>
  )
}

/** Arrivals over time at the point: bars by level, direct sound solid, reflections faint. */
function Echogram({ result, nameOf, windowMs }: { result: PointResult; nameOf: (id: string) => string; windowMs: number }) {
  const arrivals = result.arrivals.filter((a) => Number.isFinite(a.levelDb))
  if (arrivals.length === 0) return null
  const top = Math.ceil(Math.max(...arrivals.map((a) => a.levelDb)) / 5) * 5
  const bottom = top - 40
  const tMax = Math.max(50, Math.ceil(Math.max(...arrivals.map((a) => a.timeMs)) / 25) * 25 + 10)
  const W = 320
  const H = 150
  const pad = { l: 34, r: 8, t: 8, b: 26 }
  const x = (t: number) => pad.l + (t / tMax) * (W - pad.l - pad.r)
  const y = (db: number) => pad.t + ((top - Math.max(bottom, db)) / (top - bottom)) * (H - pad.t - pad.b)
  const ticks = [] as number[]
  const step = tMax > 200 ? 50 : 25
  for (let t = 0; t <= tMax; t += step) ticks.push(t)
  const first = arrivals.find((a) => a.order === 0)
  return (
    <figure className="echogram">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Arrival times and levels at this point">
        {[0, 10, 20, 30, 40].map((d) => (
          <g key={d}>
            <line x1={pad.l} x2={W - pad.r} y1={y(top - d)} y2={y(top - d)} className="eg-grid" />
            <text x={pad.l - 4} y={y(top - d) + 3} textAnchor="end" className="eg-label">{top - d}</text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={H - pad.b + 12} textAnchor="middle" className="eg-label">{t}</text>
        ))}
        <text x={(W + pad.l) / 2} y={H - 2} textAnchor="middle" className="eg-label">ms after the desk</text>
        {Number.isFinite(result.diffuseDb) && (
          <line x1={pad.l} x2={W - pad.r} y1={y(result.diffuseDb)} y2={y(result.diffuseDb)} className="eg-diffuse">
            <title>Diffuse field {fmtDb(result.diffuseDb)}</title>
          </line>
        )}
        {first && (
          <rect x={x(first.timeMs)} y={pad.t} width={x(first.timeMs + windowMs) - x(first.timeMs)} height={H - pad.t - pad.b} className="eg-window">
            <title>Precedence window</title>
          </rect>
        )}
        {[...arrivals].reverse().map((a, i) => (
          <line key={i} x1={x(a.timeMs)} x2={x(a.timeMs)} y1={y(bottom)} y2={y(a.levelDb)}
            className={`eg-bar ${a.role} ${a.order === 0 ? 'direct' : 'refl'}`}>
            <title>{`${nameOf(a.speakerId)} ${a.order === 0 ? 'direct' : `${a.order}× reflection`}: ${fmtDb(a.levelDb)} at ${fmtMs(a.timeMs)}`}</title>
          </line>
        ))}
      </svg>
      <figcaption>
        <span className="key main" /> main <span className="key delay" /> delay · tall solid = direct, thin = reflections, dashed = diffuse level, shaded = precedence window
      </figcaption>
    </figure>
  )
}
