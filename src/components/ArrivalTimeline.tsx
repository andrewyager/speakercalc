import { haasAllowanceDb, plateauStartMs } from '../acoustics/precedence'
import { lateReflections, precedenceSteps, type Arrival, type SimSettings } from '../acoustics/simulate'
import { bounceText } from './format'

/**
 * What reaches one point in the first few tens of ms after the first strong
 * sound: direct sounds as tall bars, reflections as thin ones, the echo window
 * shaded, and the Haas allowance drawn as a line above the loudest main. A
 * delay speaker bar that pokes above the line pulls the image; one past the
 * window is an echo.
 */
export function ArrivalTimeline({ arrivals, settings, nameOf }: {
  arrivals: readonly Arrival[]
  settings: SimSettings
  nameOf: (id: string) => string
}) {
  const audible = arrivals.filter((a) => Number.isFinite(a.levelDb))
  const p = precedenceSteps(audible.filter((a) => a.order === 0), settings)
  if (!p.first) return <p className="hint">Nothing reaches here.</p>
  const W = p.windowMs
  const t0 = p.first.timeMs
  const span = Math.max(40, Math.ceil((W * 2 + 10) / 10) * 10)
  const top = Math.ceil((p.loudestDb + 6) / 5) * 5
  const bottom = top - 40
  const VW = 560
  const VH = 190
  const pad = { l: 40, r: 10, t: 10, b: 30 }
  const x = (lag: number) => pad.l + ((lag + 5) / (span + 5)) * (VW - pad.l - pad.r)
  const y = (db: number) => pad.t + ((top - Math.max(bottom, Math.min(top, db))) / (top - bottom)) * (VH - pad.t - pad.b)
  const shown = audible.filter((a) => a.timeMs - t0 >= -5 && a.timeMs - t0 <= span)
  const ref = Number.isFinite(p.bestMainDb) ? p.bestMainDb : p.first.levelDb
  const M = settings.significanceDb

  // Allowance line: ref + A(t) from 0 to W.
  const curve: string[] = []
  for (let i = 0; i <= 60; i++) {
    const t = (W * i) / 60
    const a = i === 0 ? 0 : haasAllowanceDb(t, W, M)
    curve.push(`${x(t).toFixed(1)},${y(ref + a).toFixed(1)}`)
  }
  const ticks: number[] = []
  for (let t = 0; t <= span; t += span > 60 ? 20 : 10) ticks.push(t)
  const dbTicks = [top, top - 10, top - 20, top - 30, top - 40]
  const labelled = p.steps.filter((s) => s.outcome !== 'quiet' && s.lagMs <= span)
  const late = lateReflections(audible, settings).filter((r) => r.lagMs <= span).slice(0, 4)

  return (
    <figure className="timeline">
      <div className="table-wrap">
        <svg viewBox={`0 0 ${VW} ${VH}`} role="img"
          aria-label={`Arrivals after the first strong sound. Echo window ${W} ms. ${labelled.map((s) => `${nameOf(s.arrival.speakerId)} at +${s.lagMs.toFixed(1)} ms, ${s.levelDiffDb.toFixed(1)} dB`).join('; ')}`}>
          <rect x={x(0)} y={pad.t} width={x(W) - x(0)} height={VH - pad.t - pad.b} className="tl-window" />
          <text x={x(W) - 4} y={pad.t + 12} className="tl-note" textAnchor="end">echo window {W} ms</text>
          <line x1={x(plateauStartMs(W))} x2={x(plateauStartMs(W))} y1={pad.t} y2={VH - pad.b} className="tl-knee" />
          {dbTicks.map((d) => (
            <g key={d}>
              <line x1={pad.l} x2={VW - pad.r} y1={y(d)} y2={y(d)} className="tl-grid" />
              <text x={pad.l - 4} y={y(d) + 3} textAnchor="end" className="tl-axis">{d}</text>
            </g>
          ))}
          {ticks.map((t) => (
            <text key={t} x={x(t)} y={VH - pad.b + 14} textAnchor="middle" className="tl-axis">+{t}</text>
          ))}
          <text x={(VW + pad.l) / 2} y={VH - 4} textAnchor="middle" className="tl-axis">ms after the first strong sound · dB</text>
          <polyline points={curve.join(' ')} className="tl-allow" />
          <text x={x(W) - 4} y={y(ref + M) - 4} textAnchor="end" className="tl-note allow">most a delay speaker may be</text>
          {shown.filter((a) => a.order > 0).map((a, i) => (
            <line key={`r${i}`} x1={x(a.timeMs - t0)} x2={x(a.timeMs - t0)} y1={y(bottom)} y2={y(a.levelDb)}
              className={`tl-refl ${a.role}${late.some((r) => r.arrival === a) ? ' late' : ''}`} />
          ))}
          {late.map((r, i) => (
            <text key={`l${i}`} x={x(r.lagMs) + 4} y={y(r.arrival.levelDb) - 3 - i * 11} className="tl-label o-echo">
              {nameOf(r.arrival.speakerId)} off {bounceText(r.arrival.hits)} +{r.lagMs.toFixed(0)}
            </text>
          ))}
          {shown.filter((a) => a.order === 0).map((a) => (
            <line key={a.speakerId} x1={x(a.timeMs - t0)} x2={x(a.timeMs - t0)} y1={y(bottom)} y2={y(a.levelDb)} className={`tl-direct ${a.role}`} />
          ))}
          {labelled.map((s, i) => (
            <text key={s.arrival.speakerId} x={x(s.lagMs) + 4} y={y(s.arrival.levelDb) + 10 + (i % 2) * 11} className={`tl-label o-${s.outcome}`}>
              {nameOf(s.arrival.speakerId)} +{s.lagMs.toFixed(1)}
            </text>
          ))}
        </svg>
      </div>
      <figcaption className="hint">
        Tall bars: direct sound (<span className="c-main">main</span>, <span className="c-delay">delay</span>). Thin bars: reflections.
        Shaded: echo window. Dashed line: the loudest main plus the precedence allowance; a delay speaker above it pulls the sound towards itself. Red labels: reflections strong and late enough to be heard as an echo.
      </figcaption>
    </figure>
  )
}
