import { useMemo, useState } from 'react'
import { Printer } from 'lucide-react'
import { directivityQ } from '../acoustics/directivity'
import { eyringRt60, meanAbsorption, meanScattering, totalSurfaceArea, type SurfaceId } from '../acoustics/room'
import { CREST_FACTOR_DB } from '../acoustics/rating'
import { diffuseEnergyFactor, soundPowerLevelDb, type GridResult, type PointResult, type SimSpeaker } from '../acoustics/simulate'
import { speedOfSound } from '../acoustics/sound'
import { directWorking, energySumWorking, sabineWorking } from '../acoustics/working'
import { findMaterial } from '../acoustics/materials'
import type { SpeakerStatus } from '../model/project'
import type { Project } from '../model/types'
import { gradientCss } from './colour'
import { DelayMaths, n, PrecedenceMaths, sci, term } from './Maths'
import { paint } from './paintGrid'
import { QUESTIONS } from './questions'
import { echoWindowMs, PROGRAMME_LABELS } from '../acoustics/precedence'

interface Props {
  project: Project
  statuses: Record<string, SpeakerStatus>
  simSpeakers: SimSpeaker[]
  listenerResults: (PointResult | null)[]
  grid: GridResult | null
  range: { min: number; max: number }
}

const SURFACE_NAMES: Record<SurfaceId, string> = {
  floor: 'Floor', ceiling: 'Ceiling', front: 'Front (stage) wall', back: 'Back wall', left: 'Left wall', right: 'Right wall',
}


export function WorkedSheet({ project, statuses, simSpeakers, listenerResults, grid, range }: Props) {
  const [showMap, setShowMap] = useState(true)
  const [preparedBy, setPreparedBy] = useState('')
  const { room, settings } = project
  const c = speedOfSound(settings.temperatureC)
  const today = new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' })
  const sabine = sabineWorking(room, settings.airAbsorptionPerM)
  const alpha = meanAbsorption(room, settings.airAbsorptionPerM)
  const scatter = meanScattering(room)
  const S = totalSurfaceArea(room)
  const D = diffuseEnergyFactor(alpha, scatter, settings.reflectionOrder)
  const speakerNumber = (id: string) => project.speakers.findIndex((s) => s.id === id) + 1
  const nameOf = (id: string) => project.speakers.find((s) => s.id === id)?.name ?? id
  const usedModels = [...new Map(project.speakers.map((s) => [s.modelId, statuses[s.id]?.model])).values()].filter(Boolean)
  const mapHref = useMemo(() => (showMap && grid ? paint(grid, 'total', range) : null), [showMap, grid, range])

  return (
    <div className="sheet-wrap">
      <div className="sheet-controls no-print">
        <button type="button" className="primary" onClick={() => window.print()}>
          <Printer size={14} aria-hidden="true" /> Print / Save as PDF
        </button>
        <label className="check"><input type="checkbox" checked={showMap} onChange={(e) => setShowMap(e.target.checked)} /> Include level map</label>
        <span className="hint">The sheet uses the project as it is in the planner. Choose “Save as PDF” in the print dialog for a file.</span>
      </div>

      <article className="sheet">
        <header className="sheet-head">
          <div>
            <h1>{project.name || 'Speaker plan'}</h1>
            <p>Speaker plan and worked calculations</p>
          </div>
          <dl>
            <dt>Date</dt><dd>{today}</dd>
            <dt>Prepared by</dt>
            <dd><input className="inline-input" value={preparedBy} onChange={(e) => setPreparedBy(e.target.value)} placeholder="name" aria-label="Prepared by" /></dd>
            <dt>Air temperature</dt><dd>{settings.temperatureC} °C</dd>
          </dl>
        </header>

        <section>
          <h2>1. Settings</h2>
          <table className="sheet-table">
            <tbody>
              <tr><th>Room (width × length × height)</th><td>{room.widthM} × {room.lengthM} × {room.heightM} m</td></tr>
              <tr><th>Speed of sound</th><td>c = 331.3 + 0.606 × {settings.temperatureC} = <b>{n(c, 1)} m/s</b></td></tr>
              <tr><th>Target level</th><td>{settings.targetSplDb} dB, with {settings.headroomDb} dB headroom</td></tr>
              <tr><th>Delay offset</th><td>{settings.offsetMode === 'auto' ? `automatic from level (at least ${settings.minOffsetMs} ms)` : `${settings.offsetMs} ms, added to every delay`}</td></tr>
              <tr><th>Programme</th><td>{PROGRAMME_LABELS[settings.programme]}</td></tr>
              <tr><th>Listening height</th><td>{settings.listeningHeightM} m</td></tr>
              <tr><th>Reflections</th><td>Image sources to order {settings.reflectionOrder}{settings.diffuse ? ', plus diffuse field' : ', no diffuse field'}</td></tr>
              <tr><th>Air absorption</th><td>m = {settings.airAbsorptionPerM} per metre (loss = 4.343 × m × d dB)</td></tr>
            </tbody>
          </table>
        </section>

        <section className="avoid-break">
          <h2>2. Plan</h2>
          <PlanDrawing project={project} mapHref={mapHref} grid={grid} />
          <p className="caption">
            Square: main speaker. Triangle: delay speaker. Circle: listener. Numbers match the tables. Stage at the bottom (y = 0); x across, y along the room.
            {mapHref && <> Shading: total level at {settings.listeningHeightM} m, {range.min} dB (dark) to {range.max} dB (light).</>}
          </p>
          {mapHref && <div className="sheet-legend"><span>{range.min} dB</span><span className="bar" style={{ background: gradientCss() }} /><span>{range.max} dB</span></div>}
        </section>

        <section>
          <h2>3. Speakers</h2>
          <table className="sheet-table grid">
            <thead>
              <tr><th>#</th><th>Name</th><th>Role</th><th>Model</th><th>x, y, z (m)</th><th>Aim / tilt</th><th>Drive</th><th>Level at 1 m</th><th>Delay</th></tr>
            </thead>
            <tbody>
              {project.speakers.map((s, i) => {
                const st = statuses[s.id]
                const m = st?.model
                return (
                  <tr key={s.id}>
                    <td>{i + 1}</td>
                    <td>{s.name}</td>
                    <td>{s.role}</td>
                    <td>{m ? `${m.manufacturer} ${m.model}` : `missing (${s.modelId})`}</td>
                    <td>{n(s.x)}, {n(s.y)}, {n(s.z)}</td>
                    <td>{n(s.azimuthDeg, 0)}° / {n(s.tiltDeg, 0)}°</td>
                    <td>{st?.drive === 'level' ? 'set by level' : `${s.powerW} W`}</td>
                    <td>
                      {st?.drive === 'power' && m?.sensitivityDb !== undefined
                        ? <>{m.sensitivityDb} + 10 log₁₀({s.powerW}) = <b>{n(st.splOneMetreDb)} dB</b></>
                        : <b>{n(st?.splOneMetreDb ?? NaN)} dB</b>}
                      {st?.maxContinuousDb !== undefined && <> (max {n(st.maxContinuousDb)})</>}
                    </td>
                    <td>{s.role === 'delay' ? `${n(st?.delayMs ?? NaN)} ms${s.manualDelayMs !== null ? ' (manual)' : ''}` : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {project.speakers.some((s) => statuses[s.id]?.warnings.length) && (
            <ul className="sheet-warnings">
              {project.speakers.flatMap((s) => (statuses[s.id]?.warnings ?? []).map((w) => <li key={s.id + w}>{s.name}: {w}</li>))}
            </ul>
          )}
        </section>

        <section>
          <h2>4. Delay times</h2>
          <p className="formula">delay = (d<sub>main</sub> − d<sub>delay</sub>) ÷ c × 1000 + offset, never less than 0</p>
          <p>
            {settings.offsetMode === 'auto'
              ? <>Offsets are automatic: each delay speaker gets just enough extra time for the precedence effect to hold it, given how much louder than the mains it is where it is aimed ({settings.programme === 'speech' ? 'speech' : 'sharp sounds'}, echo window {echoWindowMs(settings)} ms, {settings.haasMarginDb} dB margin, at least {settings.minOffsetMs} ms).</>
              : <>Every delay speaker gets the same fixed offset of {settings.offsetMs} ms.</>}
          </p>
          {project.speakers.filter((s) => s.role === 'delay').length === 0 && <p>No delay speakers.</p>}
          {project.speakers.filter((s) => s.role === 'delay').map((s) => {
            const ref = project.listeners.find((l) => l.id === s.delayReference)
            return (
              <div key={s.id} className="work avoid-break">
                <h3>{speakerNumber(s.id)}. {s.name}</h3>
                <DelayMaths speaker={s} status={statuses[s.id]} settings={settings} nameOf={nameOf} listenerName={ref?.name} />
              </div>
            )
          })}
        </section>

        <section>
          <h2>5. Room acoustics</h2>
          <table className="sheet-table grid">
            <thead><tr><th>Surface</th><th>Material</th><th>Area (m²)</th><th>α</th><th>s</th><th>S × α (m²)</th></tr></thead>
            <tbody>
              {sabine.surfaces.map((x) => (
                <tr key={x.id}>
                  <td>{SURFACE_NAMES[x.id]}</td>
                  <td>{findMaterial(room.surfaces[x.id].materialId ?? '')?.name ?? 'Custom'}</td>
                  <td>{n(x.areaM2)}</td>
                  <td>{room.surfaces[x.id].absorption}</td>
                  <td>{room.surfaces[x.id].scattering}</td>
                  <td>{n(x.sabins)}</td>
                </tr>
              ))}
              <tr><td>Air</td><td>4 × m × V = 4 × {settings.airAbsorptionPerM} × {n(sabine.volumeM3, 0)}</td><td /><td /><td /><td>{n(sabine.airSabins)}</td></tr>
              <tr className="total"><td colSpan={5}>Total absorption A</td><td>{n(sabine.totalSabins)}</td></tr>
            </tbody>
          </table>
          <p className="mono">
            RT60 (Sabine) = 0.161 × V ÷ A = 0.161 × {n(sabine.volumeM3, 0)} ÷ {n(sabine.totalSabins)} = <b>{n(sabine.rt60S, 2)} s</b>
            <br />RT60 (Eyring, for comparison) = <b>{n(eyringRt60(room, settings.airAbsorptionPerM), 2)} s</b>
          </p>
          {settings.diffuse && (
            <div className="work">
              <h3>Diffuse field</h3>
              <p className="mono">
                Mean absorption ᾱ = A ÷ S = {n(sabine.totalSabins)} ÷ {n(S)} = {n(alpha, 3)}; mean scattering s̄ = {n(scatter, 3)}; order N = {settings.reflectionOrder}
                <br />D = (1 − ᾱ) ÷ ᾱ − Σ<sub>k=1..N</sub> ((1 − ᾱ)(1 − s̄))<sup>k</sup> = {n((1 - alpha) / alpha, 3)} − {n((1 - alpha) / alpha - D, 3)} = {n(D, 3)}
                <br />For each speaker: L<sub>w</sub> = L<sub>1m</sub> + 10 log₁₀(4π ÷ Q), then L<sub>diffuse</sub> = L<sub>w</sub> + 10 log₁₀(4D ÷ S), the same everywhere in the room.
              </p>
              <table className="sheet-table grid">
                <thead><tr><th>Speaker</th><th>L<sub>1m</sub></th><th>Q</th><th>L<sub>w</sub></th><th>L<sub>diffuse</sub></th></tr></thead>
                <tbody>
                  {simSpeakers.map((s) => {
                    const q = directivityQ(s.directivity.coverageHorizontalDeg, s.directivity.coverageVerticalDeg)
                    const l1 = s.sensitivityDb + 10 * Math.log10(s.powerW)
                    const lw = soundPowerLevelDb(l1, q)
                    const ld = D > 0 ? lw + 10 * Math.log10((4 * D) / S) : -Infinity
                    return (
                      <tr key={s.id}>
                        <td>{speakerNumber(s.id)}. {nameOf(s.id)}</td>
                        <td>{n(l1)}</td>
                        <td>{n(q, 2)}</td>
                        <td>{n(l1)} + 10 log₁₀(4π ÷ {n(q, 2)}) = {n(lw)}</td>
                        <td>{n(lw)} + 10 log₁₀(4 × {n(D, 3)} ÷ {n(S, 0)}) = <b>{n(ld)}</b></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section>
          <h2>6. Level at each listener</h2>
          <p className="formula">
            L = L<sub>1m</sub> − 20 log₁₀(d) + off-axis − air loss, then levels combine as total = 10 log₁₀(Σ 10<sup>L/10</sup>)
          </p>
          {project.listeners.length === 0 && <p>No listeners placed.</p>}
          {project.listeners.map((l, li) => {
            const r = listenerResults[li]
            const point = { x: l.x, y: l.y, z: l.z }
            const works = simSpeakers.map((s) => directWorking(s, point, settings))
            const direct = energySumWorking(works.map((w) => w.levelDb))
            const total = r ? energySumWorking([r.directDb, r.reflectionsDb, r.diffuseDb]) : null
            return (
              <div key={l.id} className="work listener-work">
                <h3>Listener {li + 1}: {l.name} at ({n(l.x)}, {n(l.y)}, {n(l.z)}) m</h3>
                {works.map((w) => {
                  const s = simSpeakers.find((x) => x.id === w.speakerId)!
                  return (
                    <p key={w.speakerId} className="mono">
                      <b>{speakerNumber(w.speakerId)}. {nameOf(w.speakerId)}</b>: d = √({n(w.dx, 2)}² + {n(w.dy, 2)}² + {n(w.dz, 2)}²) = {n(w.distanceM, 2)} m;
                      {' '}off axis {n(w.horizontalDeg, 0)}° across, {n(w.verticalDeg, 0)}° up/down → {n(w.offAxisDb)} dB
                      <br />L = {n(w.splOneMetreDb)} − 20 log₁₀({n(w.distanceM, 2)}) {term(w.offAxisDb)} − {n(w.airLossDb, 2)}
                      {' '}= {n(w.splOneMetreDb)} − {n(w.distanceLossDb)} {term(w.offAxisDb)} − {n(w.airLossDb, 2)} = <b>{n(w.levelDb)} dB</b>;
                      {' '}arrives {n(w.delayMs)} + {n(w.distanceM, 2)} ÷ {n(c, 1)} × 1000 = <b>{n(w.arrivalMs)} ms</b>
                      {s.role === 'delay' ? ' (delay speaker)' : ''}
                    </p>
                  )
                })}
                <p className="mono">
                  Direct total = 10 log₁₀({direct.terms.map(sci).join(' + ') || '0'}) = 10 log₁₀({sci(direct.sum)}) = <b>{n(direct.totalDb)} dB</b>
                </p>
                {r && total && (
                  <p className="mono">
                    Early reflections (image sources, order {settings.reflectionOrder}, {r.arrivals.filter((a) => a.order > 0).length} paths): {n(r.reflectionsDb)} dB.
                    {' '}Diffuse field: {n(r.diffuseDb)} dB.
                    <br />Total = 10 log₁₀({[r.directDb, r.reflectionsDb, r.diffuseDb].filter(Number.isFinite).map((v) => `10^(${n(v)}/10)`).join(' + ')}) = <b>{n(total.totalDb)} dB</b>
                    {' '}({r.totalDb >= settings.targetSplDb ? `${n(r.totalDb - settings.targetSplDb)} dB above` : `${n(settings.targetSplDb - r.totalDb)} dB below`} the {settings.targetSplDb} dB target).
                  </p>
                )}
                {r && <PrecedenceMaths direct={r.arrivals.filter((a) => a.order === 0)} settings={settings} nameOf={nameOf} />}
              </div>
            )
          })}
        </section>

        <section className="avoid-break">
          <h2>7. Assumptions</h2>
          <ul className="assumptions">
            <li>One broadband level, about 1 kHz. No frequency bands, phase or interference: levels add as energy (two equal levels give +3 dB, never +6 dB).</li>
            <li>The room is a rectangular box with flat surfaces. Absorption (α) and scattering (s) are typical published mid-frequency values unless changed. No balconies, columns or audience shadowing.</li>
            <li>Each speaker is a single point source. Off-axis level comes from its coverage angles (−6 dB at the edge, falling with the square of the angle, floored at the rear rejection), or from measured polar data where given. Array elements are modelled as single boxes.</li>
            <li>Reflections: mirror-image sources up to order {settings.reflectionOrder}, each bounce keeping (1 − α)(1 − s) of the energy. Energy not tracked this way forms an even diffuse field across the room.</li>
            <li>Distances under 0.1 m are taken as 0.1 m. Speed of sound c = 331.3 + 0.606 T.</li>
            <li>Speakers with no published sensitivity are set by their level at 1 m. Where only a peak max SPL is published, the continuous max is taken as peak − {CREST_FACTOR_DB} dB.</li>
            <li>Precedence: the sound seems to come from the first arrival within {settings.significanceDb} dB of the loudest. A later strong arrival more than the echo window after it ({settings.precedenceWindowMs} ms for speech, {settings.transientWindowMs} ms for sharp sounds; this sheet uses {echoWindowMs(settings)} ms) is an echo. Inside the window a delay speaker may be louder than the mains by up to {settings.significanceDb} dB once the gap reaches a third of the window, and proportionally less before that (a straight-line version of Haas's 1951 curve). These are approximations that vary from person to person and with the sound.</li>
            <li>No subwoofers, amplifier limits or power compression. This is a planning estimate: check on site with a measurement.</li>
          </ul>
        </section>

        {usedModels.length > 0 && (
          <section className="avoid-break">
            <h2>8. Speaker data used</h2>
            <table className="sheet-table grid">
              <thead><tr><th>Model</th><th>Sensitivity</th><th>Power</th><th>Max SPL</th><th>Coverage</th><th>Source</th></tr></thead>
              <tbody>
                {usedModels.map((m) => m && (
                  <tr key={m.id}>
                    <td>{m.manufacturer} {m.model}</td>
                    <td>{m.sensitivityDb !== undefined ? `${m.sensitivityDb} dB` : 'not published'}</td>
                    <td>{m.powerContinuousW !== undefined ? `${m.powerContinuousW} W` : '—'}</td>
                    <td>{m.maxSplDb !== undefined ? `${m.maxSplDb} dB` : '—'}{m.maxSplPeakDb !== undefined ? ` (peak ${m.maxSplPeakDb})` : ''}</td>
                    <td>{m.coverageHorizontalDeg}° × {m.coverageVerticalDeg}°{m.polar ? ', measured polar' : ''}</td>
                    <td className="source">{m.source ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <section className="questions">
          <h2>{usedModels.length > 0 ? 9 : 8}. Questions to discuss</h2>
          {QUESTIONS.map((g) => (
            <div key={g.title} className="avoid-break">
              <h3>{g.title}</h3>
              <ol>{g.items.map((q) => <li key={q}>{q}</li>)}</ol>
            </div>
          ))}
        </section>
        <footer className="sheet-foot">Speaker Planner · figures rounded to 0.1 dB, 0.1 ms and 0.01 m for display; sums use unrounded values.</footer>
      </article>
    </div>
  )
}

/** A static, light, print-friendly plan. Shapes differ so it reads in black and white. */
function PlanDrawing({ project, mapHref, grid }: { project: Project; mapHref: string | null; grid: GridResult | null }) {
  const { widthM: W, lengthM: L } = project.room
  const m = Math.max(W, L) * 0.08
  const Y = (y: number) => L - y
  const f = Math.max(W, L) / 50
  const ticks: number[] = []
  const step = Math.max(W, L) > 60 ? 10 : 5
  for (let v = step; v < Math.max(W, L); v += step) ticks.push(v)
  return (
    <svg className="plan" viewBox={`${-m} ${-m} ${W + 2 * m} ${L + 2 * m}`} role="img" aria-label="Room plan">
      <defs><clipPath id="sheet-clip"><rect x={0} y={0} width={W} height={L} /></clipPath></defs>
      <rect x={0} y={0} width={W} height={L} fill="#fff" />
      {mapHref && grid && (
        <image href={mapHref} x={0} y={L - grid.rows * grid.resolutionM} width={grid.cols * grid.resolutionM}
          height={grid.rows * grid.resolutionM} preserveAspectRatio="none" clipPath="url(#sheet-clip)" opacity={0.75} />
      )}
      {ticks.filter((t) => t < W).map((t) => <line key={`x${t}`} x1={t} x2={t} y1={0} y2={L} className="plan-grid" />)}
      {ticks.filter((t) => t < L).map((t) => <line key={`y${t}`} x1={0} x2={W} y1={Y(t)} y2={Y(t)} className="plan-grid" />)}
      {ticks.filter((t) => t < W).map((t) => <text key={`tx${t}`} x={t} y={L + f * 1.2} fontSize={f * 0.7} textAnchor="middle">{t}</text>)}
      {ticks.filter((t) => t < L).map((t) => <text key={`ty${t}`} x={-f * 0.4} y={Y(t) + f * 0.25} fontSize={f * 0.7} textAnchor="end">{t}</text>)}
      <rect x={0} y={0} width={W} height={L} className="plan-outline" />
      <text x={W / 2} y={L + f * 2.4} fontSize={f * 0.85} textAnchor="middle" fontWeight={700}>STAGE · width {W} m</text>
      <text x={-f * 1.8} y={L / 2} fontSize={f * 0.85} textAnchor="middle" transform={`rotate(-90 ${-f * 1.8} ${L / 2})`}>length {L} m</text>
      {project.speakers.map((s, i) => {
        const cx = s.x
        const cy = Y(s.y)
        const r = f * 0.7
        const a = (s.azimuthDeg * Math.PI) / 180
        return (
          <g key={s.id}>
            <line x1={cx} y1={cy} x2={cx + r * 3 * Math.sin(a)} y2={cy - r * 3 * Math.cos(a)} className="plan-aim" markerEnd="" />
            {s.role === 'main'
              ? <rect x={cx - r} y={cy - r} width={2 * r} height={2 * r} className="plan-main" />
              : <polygon points={`${cx},${cy - r * 1.3} ${cx + r * 1.2},${cy + r * 0.9} ${cx - r * 1.2},${cy + r * 0.9}`} className="plan-delay" />}
            <text x={cx} y={cy + r * 0.4} fontSize={r * 1.1} textAnchor="middle" className="plan-num">{i + 1}</text>
            <text x={cx + r * 1.6} y={cy - r * 0.6} fontSize={f * 0.75} className="plan-label">{s.name}</text>
          </g>
        )
      })}
      {project.listeners.map((l, i) => (
        <g key={l.id}>
          <circle cx={l.x} cy={Y(l.y)} r={f * 0.6} className="plan-listener" />
          <text x={l.x} y={Y(l.y) + f * 0.25} fontSize={f * 0.7} textAnchor="middle" className="plan-num">{i + 1}</text>
          <text x={l.x + f} y={Y(l.y) + f * 0.25} fontSize={f * 0.75} className="plan-label">{l.name}</text>
        </g>
      ))}
    </svg>
  )
}
