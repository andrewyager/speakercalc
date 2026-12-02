import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Headphones, Play, Sigma, Square, Upload, Volume2, VolumeX } from 'lucide-react'
import type { Point } from '../acoustics/geometry'
import { eyringRt60, sabineRt60 } from '../acoustics/room'
import { analysePoint, lateReflections, localise, prepareSpeakers, type SimSpeaker } from '../acoustics/simulate'
import { combineLevels } from '../acoustics/sound'
import { buildImpulseResponse, REFERENCE_DB } from '../audio/impulse'
import { RoomPlayer } from '../audio/roomEngine'
import { SIGNALS, type SignalKind } from '../audio/signals'
import type { SpeakerStatus } from '../model/project'
import type { Project, ProjectSettings } from '../model/types'
import { ArrivalTimeline } from './ArrivalTimeline'
import { DelayMaths, PointMaths } from './Maths'
import { PrecedenceControls } from './PrecedenceControls'
import { QUESTIONS } from './questions'
import { LOCALISATION_COLOURS, LOCALISATION_LABELS, rgb } from './colour'
import { bounceText, fmtDb, fmtMs } from './format'

interface Props {
  project: Project
  statuses: Record<string, SpeakerStatus>
  simSpeakers: SimSpeaker[]
  onSettings: (s: ProjectSettings) => void
}

export function RoomListen({ project, statuses, simSpeakers, onSettings }: Props) {
  const { room, settings } = project
  const { widthM: W, lengthM: L } = room
  const player = useRef<RoomPlayer | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const first = project.listeners[0]
  const [you, setYou] = useState<Point>(first ? { x: first.x, y: first.y } : { x: W / 2, y: L * 0.75 })
  const [earHeight, setEarHeight] = useState(first?.z ?? settings.listeningHeightM)
  const [facing, setFacing] = useState(180)
  const [muted, setMuted] = useState<Set<string>>(new Set())
  const [reflections, setReflections] = useState(true)
  const [diffuse, setDiffuse] = useState(true)
  const [smooth, setSmooth] = useState(true)
  const [toneBands, setToneBands] = useState(true)
  const [showMaths, setShowMaths] = useState(false)
  const [sound, setSound] = useState<SignalKind | 'file'>('claps')
  const [file, setFile] = useState<{ name: string; buffer: AudioBuffer } | null>(null)
  const [volume, setVolume] = useState(-12)
  const [playing, setPlaying] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const point = useMemo(() => ({ x: you.x, y: you.y, z: earHeight }), [you, earHeight])
  const prepared = useMemo(() => prepareSpeakers(room, simSpeakers, settings), [room, simSpeakers, settings])
  const result = useMemo(() => (simSpeakers.length ? analysePoint(prepared, point, settings) : null), [prepared, point, settings, simSpeakers.length])
  const rt60 = useMemo(() => {
    const e = eyringRt60(room, settings.airAbsorptionPerM)
    return e > 0 ? e : sabineRt60(room, settings.airAbsorptionPerM)
  }, [room, settings.airAbsorptionPerM])

  // What you actually hear, with muted speakers and switched-off parts removed.
  const heard = useMemo(() => {
    if (!result) return null
    const live = result.perSpeaker.filter((s) => !muted.has(s.speakerId))
    const directDb = combineLevels(live.map((s) => s.directDb))
    const reflDb = reflections ? combineLevels(live.map((s) => s.reflectionsDb)) : -Infinity
    const diffDb = diffuse ? combineLevels(live.map((s) => s.diffuseDb)) : -Infinity
    const directArrivals = result.arrivals.filter((a) => a.order === 0 && !muted.has(a.speakerId))
    return {
      totalDb: combineLevels([directDb, reflDb, diffDb]),
      directDb,
      localisation: localise(directArrivals, settings),
      first: directArrivals.filter((a) => Number.isFinite(a.levelDb)).sort((a, b) => a.timeMs - b.timeMs)[0],
    }
  }, [result, muted, reflections, diffuse, settings])

  // Rebuild the impulse response when anything changes (a little after, while dragging).
  useEffect(() => {
    const p = player.current
    if (!p?.sampleRate || !result) return
    const id = window.setTimeout(() => {
      const ir = buildImpulseResponse({
        arrivals: result.arrivals,
        diffuse: result.perSpeaker.map((s) => ({ speakerId: s.speakerId, levelDb: s.diffuseDb, startMs: s.arrivalMs })),
        rt60S: rt60,
        listener: point,
        facingDeg: facing,
        sampleRate: p.sampleRate!,
        muted,
        reflections,
        smoothReflections: smooth,
        // Octave bands take a few hundred ms: use the flat version while dragging, then refine on release.
        bands: toneBands && !dragging ? { room, airAbsorptionPerM: settings.airAbsorptionPerM, reflectionOrder: settings.reflectionOrder } : undefined,
        diffuseField: diffuse,
      })
      p.setImpulse(ir.left, ir.right)
    }, dragging ? 120 : 30)
    return () => window.clearTimeout(id)
  }, [result, rt60, point, facing, muted, reflections, smooth, toneBands, room, settings.airAbsorptionPerM, settings.reflectionOrder, diffuse, playing, dragging])

  useEffect(() => player.current?.setVolume(volume), [volume, playing])
  useEffect(() => () => player.current?.close(), [])

  async function toggle() {
    setError(null)
    if (playing) {
      player.current?.stop()
      setPlaying(false)
      return
    }
    try {
      player.current ??= new RoomPlayer()
      await player.current.ready()
      player.current.setVolume(volume)
      const src = sound === 'file' ? file?.buffer : sound
      if (!src) {
        setError('Choose an audio file first.')
        return
      }
      await player.current.play(src)
      setPlaying(true)
    } catch (e) {
      setError(`Audio could not start: ${(e as Error).message}`)
    }
  }

  async function loadFile(f: File) {
    setError(null)
    try {
      player.current ??= new RoomPlayer()
      const buffer = await player.current.decode(await f.arrayBuffer())
      setFile({ name: f.name, buffer })
      setSound('file')
      if (playing) await player.current.play(buffer)
    } catch {
      setError(`Could not read “${f.name}” as audio. Try a WAV or MP3 file.`)
    }
  }

  async function changeSound(kind: SignalKind | 'file') {
    setSound(kind)
    if (!playing || !player.current) return
    if (kind === 'file') {
      if (file) await player.current.play(file.buffer)
    } else await player.current.play(kind)
  }

  const toggleMute = (id: string) =>
    setMuted((m) => {
      const next = new Set(m)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // Plan geometry (screen y runs opposite to room y).
  const margin = Math.max(W, L) * 0.06
  const Y = (y: number) => L - y
  const unit = Math.max(W, L) / 50
  function toRoom(e: PointerEvent): Point | null {
    const ctm = svgRef.current?.getScreenCTM()
    if (!ctm) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: Math.round(Math.min(W, Math.max(0, p.x)) * 10) / 10, y: Math.round(Math.min(L, Math.max(0, L - p.y)) * 10) / 10 }
  }
  const facingRad = (facing * Math.PI) / 180
  const nameOf = (id: string) => project.speakers.find((s) => s.id === id)?.name ?? id
  const echoes = result && reflections
    ? lateReflections(result.arrivals.filter((a) => !muted.has(a.speakerId)), settings)
    : []
  const delaySpeakers = project.speakers.filter((s) => s.role === 'delay')

  return (
    <div className="listen">
      <section className="panel listen-main">
        <h2><Headphones size={14} aria-hidden="true" /> Stand in the room and listen</h2>
        <p className="hint">
          Put on headphones. Drag yourself (the white head) anywhere in the room, or click the floor. Click a speaker to mute it.
          You hear every speaker&apos;s direct sound and reflections at the right time, level and side, plus the room&apos;s reverb.
        </p>
        <div className="transport">
          <button type="button" className="primary big" onClick={() => void toggle()}>
            {playing ? <><Square size={16} aria-hidden="true" /> Stop</> : <><Play size={16} aria-hidden="true" /> Play</>}
          </button>
          <label className="field inline"><span>Sound</span>
            <select value={sound} onChange={(e) => void changeSound(e.target.value as SignalKind | 'file')}>
              {SIGNALS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              <option value="file" disabled={!file}>{file ? `File: ${file.name}` : 'Your own file (load one)'}</option>
            </select>
          </label>
          <button type="button" onClick={() => fileRef.current?.click()}><Upload size={14} aria-hidden="true" /> Load audio file</button>
          <input ref={fileRef} type="file" accept="audio/*" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadFile(f); e.target.value = '' }} />
          <label className="field inline volume"><Volume2 size={14} aria-hidden="true" />
            <input type="range" min={-50} max={0} step={1} value={volume} onChange={(e) => setVolume(Number(e.target.value))} aria-label="Volume" />
            <span>{volume} dB</span>
          </label>
        </div>
        {error && <p className="error" role="alert">{error}</p>}

        <div className="room-wrap">
          <svg
            ref={svgRef}
            className="room listen-plan"
            viewBox={`${-margin} ${-margin} ${W + 2 * margin} ${L + 2 * margin}`}
            role="application"
            aria-label="Room plan. Click or drag to choose where you stand."
            onPointerMove={(e) => {
              if (!dragging) return
              const p = toRoom(e)
              if (p) setYou(p)
            }}
            onPointerUp={() => setDragging(false)}
            onPointerLeave={() => setDragging(false)}
          >
            <rect x={0} y={0} width={W} height={L} className="room-floor"
              onPointerDown={(e) => {
                const p = toRoom(e)
                if (p) setYou(p)
                setDragging(true)
                ;(e.currentTarget.ownerSVGElement ?? e.currentTarget).setPointerCapture?.(e.pointerId)
              }} />
            <rect x={0} y={0} width={W} height={L} className="room-outline" pointerEvents="none" />
            <rect x={0} y={L} width={W} height={margin * 0.4} className="stage" pointerEvents="none" />
            {result && project.speakers.filter((s) => !muted.has(s.id)).map((s) => (
              <line key={s.id} x1={s.x} y1={Y(s.y)} x2={you.x} y2={Y(you.y)} className={`ray ${s.role}`} pointerEvents="none" />
            ))}
            {project.speakers.map((s) => {
              const off = muted.has(s.id)
              const r = unit * 0.9
              const cx = s.x
              const cy = Y(s.y)
              return (
                <g key={s.id} className={`speaker ${s.role} ${off ? 'muted' : ''}`}
                  role="button" tabIndex={0} aria-pressed={off} aria-label={`${off ? 'Unmute' : 'Mute'} ${s.name}`}
                  onPointerDown={(e) => { e.stopPropagation(); toggleMute(s.id) }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') toggleMute(s.id) }}>
                  {s.role === 'main'
                    ? <rect x={cx - r} y={cy - r} width={2 * r} height={2 * r} className="handle" />
                    : <polygon points={`${cx},${cy - r * 1.2} ${cx + r * 1.1},${cy + r * 0.8} ${cx - r * 1.1},${cy + r * 0.8}`} className="handle" />}
                  {off && (
                    <g className="mute-x" pointerEvents="none">
                      <line x1={cx - r * 0.7} y1={cy - r * 0.7} x2={cx + r * 0.7} y2={cy + r * 0.7} />
                      <line x1={cx - r * 0.7} y1={cy + r * 0.7} x2={cx + r * 0.7} y2={cy - r * 0.7} />
                    </g>
                  )}
                  <text x={cx + r * 1.5} y={cy} fontSize={unit} className="tag" pointerEvents="none">{s.name}{off ? ' (muted)' : ''}</text>
                </g>
              )
            })}
            {project.listeners.map((l) => (
              <circle key={l.id} cx={l.x} cy={Y(l.y)} r={unit * 0.4} className="listener-ghost" pointerEvents="none" />
            ))}
            <g className="you" pointerEvents="none">
              <circle cx={you.x} cy={Y(you.y)} r={unit * 1.1} />
              <line x1={you.x} y1={Y(you.y)} x2={you.x + unit * 2.4 * Math.sin(facingRad)} y2={Y(you.y) - unit * 2.4 * Math.cos(facingRad)} />
              <text x={you.x + unit * 1.6} y={Y(you.y) + unit * 2} fontSize={unit} className="tag">You</text>
            </g>
          </svg>
        </div>

        <div className="row3 listen-pos">
          <label className="field"><span>Jump to listener</span>
            <select value="" onChange={(e) => {
              const l = project.listeners.find((x) => x.id === e.target.value)
              if (l) { setYou({ x: l.x, y: l.y }); setEarHeight(l.z) }
            }}>
              <option value="">Choose…</option>
              {project.listeners.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Ear height ({earHeight.toFixed(1)} m)</span>
            <input type="range" min={0.5} max={Math.min(room.heightM, 3)} step={0.1} value={earHeight} onChange={(e) => setEarHeight(Number(e.target.value))} />
          </label>
          <label className="field"><span>Facing ({facing === 180 ? 'the stage' : `${facing}°`})</span>
            <input type="range" min={0} max={360} step={5} value={facing} onChange={(e) => setFacing(Number(e.target.value))} />
          </label>
        </div>
        <div className="actions">
          <label className="check"><input type="checkbox" checked={reflections} onChange={(e) => setReflections(e.target.checked)} /> Early reflections</label>
          <label className="check" title="Spread each reflection over a few ms, as real surfaces and audiences do. Same energy."><input type="checkbox" checked={smooth} disabled={!reflections} onChange={(e) => setSmooth(e.target.checked)} /> Smooth reflections</label>
          <label className="check" title="Seven octave bands: soft surfaces and the air take the treble out of reflections, and the reverb dies away at each band's own rate. The planner's numbers stay at 1 kHz."><input type="checkbox" checked={toneBands} onChange={(e) => setToneBands(e.target.checked)} /> Real-room tone (octave bands)</label>
          <label className="check"><input type="checkbox" checked={diffuse} onChange={(e) => setDiffuse(e.target.checked)} /> Reverb (diffuse field, RT60 {rt60.toFixed(2)} s)</label>
          <button type="button" className="ghost" onClick={() => setMuted(new Set())}>Unmute all</button>
        </div>

        <h3 className="sub">Delay timing</h3>
        <PrecedenceControls settings={settings} onSettings={onSettings} compact />
        {delaySpeakers.length > 0 && (
          <p className="hint">
            {delaySpeakers.map((s) => {
              const st = statuses[s.id]
              return `${s.name}: ${fmtMs(st?.delayMs ?? NaN)}${s.manualDelayMs !== null ? ' (set by hand)' : st?.delay ? ` (offset ${fmtMs(st.delay.offsetMs)})` : ''}`
            }).join(' · ')}
            . Changes here change the project, and you hear them straight away.
          </p>
        )}

        {result && (
          <>
            <h3 className="sub">What arrives, and when</h3>
            <ArrivalTimeline settings={settings} nameOf={nameOf}
              arrivals={result.arrivals.filter((a) => !muted.has(a.speakerId) && (a.order === 0 || reflections))} />
            <button type="button" aria-expanded={showMaths} onClick={() => setShowMaths((v) => !v)}>
              <Sigma size={14} aria-hidden="true" /> {showMaths ? 'Hide the maths' : 'Show me the maths'}
            </button>
            {showMaths && (
              <div className="maths-box">
                <PointMaths simSpeakers={simSpeakers} point={point} settings={settings} result={result}
                  muted={muted} reflections={reflections} diffuse={diffuse} nameOf={nameOf} />
                {delaySpeakers.filter((s) => !muted.has(s.id)).map((s) => (
                  <div key={s.id}>
                    <h4>How {s.name}&apos;s delay was set</h4>
                    <DelayMaths speaker={s} status={statuses[s.id]} settings={settings} nameOf={nameOf}
                      listenerName={project.listeners.find((l) => l.id === s.delayReference)?.name} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      <aside className="col">
        <section className="panel">
          <h2>What you hear here</h2>
          {!heard || !result ? <p className="hint">Add speakers in the planner.</p> : (
            <>
              <dl className="big-numbers">
                <div><dt>Level</dt><dd>{fmtDb(heard.totalDb)}</dd></div>
                <div><dt>Direct</dt><dd>{fmtDb(heard.directDb)}</dd></div>
              </dl>
              <p className="verdict">
                <span className="swatch" style={{ background: rgb(LOCALISATION_COLOURS[heard.localisation]) }} aria-hidden="true" />
                {LOCALISATION_LABELS[heard.localisation]}
              </p>
              {heard.first && <p className="hint">First to reach you: {project.speakers.find((s) => s.id === heard.first.speakerId)?.name}.</p>}
              {echoes.length > 0 && (
                <>
                  <p className="verdict"><span className="swatch" style={{ background: 'var(--danger)' }} aria-hidden="true" /> Echo from reflections</p>
                  <ul className="echo-list">
                    {echoes.slice(0, 4).map((r, i) => (
                      <li key={i}>{nameOf(r.arrival.speakerId)} off the {bounceText(r.arrival.hits)}: {fmtMs(r.lagMs)} late, {fmtDb(-r.levelDiffDb)} down</li>
                    ))}
                  </ul>
                </>
              )}
              <table className="data">
                <thead><tr><th>Speaker</th><th>Direct</th><th>Arrives</th><th>On</th></tr></thead>
                <tbody>
                  {result.perSpeaker.map((s) => {
                    const sp = project.speakers.find((x) => x.id === s.speakerId)!
                    const off = muted.has(s.speakerId)
                    return (
                      <tr key={s.speakerId} className={off ? 'muted-row' : ''}>
                        <td>{sp.name}</td>
                        <td>{fmtDb(s.directDb)}</td>
                        <td>{fmtMs(s.arrivalMs)}</td>
                        <td>
                          <button type="button" className="icon" aria-pressed={!off} aria-label={`${off ? 'Unmute' : 'Mute'} ${sp.name}`} onClick={() => toggleMute(s.speakerId)}>
                            {off ? <VolumeX size={16} /> : <Volume2 size={16} />}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="hint">
                Playback keeps real level differences: {REFERENCE_DB} dB in the room is full scale before the volume control, so walking closer to a speaker gets louder. A limiter stops clipping.
              </p>
            </>
          )}
        </section>
        <section className="panel">
          <h2>Things to try</h2>
          <ol className="tries">
            <li>Stand near a delay speaker and mute it, then unmute it. Hear how much it adds, and whether the voice still seems to come from the stage.</li>
            <li>Use clicks and switch the delay offset to Fixed, 15 ms. Then try Automatic. Which sounds like one sound from the stage?</li>
            <li>In the planner, set that delay speaker&apos;s manual delay to 0 ms. Come back: the sound now jumps to the delay speaker, then echoes from the stage.</li>
            <li>Turn reverb and reflections off and on to hear how much of the sound is the room.</li>
            <li>Try a voice recording with “Load audio file”. Speech shows echoes and muddiness best.</li>
          </ol>
        </section>
        <section className="panel">
          <h2>Questions to discuss</h2>
          {QUESTIONS.map((g, i) => (
            <details key={g.title} open={i === 2}>
              <summary>{g.title}</summary>
              <ol className="tries">{g.items.map((q) => <li key={q}>{q}</li>)}</ol>
            </details>
          ))}
        </section>
      </aside>
    </div>
  )
}
