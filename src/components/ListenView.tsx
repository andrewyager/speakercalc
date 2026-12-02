import { useEffect, useRef, useState } from 'react'
import { FlaskConical, Footprints, Headphones, Play, Square, Timer, Download } from 'lucide-react'
import { arrivalDifference, precedenceZone, SUMMING_WINDOW_MS, ZONE_TEXT, type PrecedenceZone } from '../acoustics/listen'
import type { PointResult, SimSpeaker } from '../acoustics/simulate'
import type { SpeakerStatus } from '../model/project'
import { RoomListen } from './RoomListen'
import { PrecedenceDemo, type DemoParams } from '../audio/engine'
import { SIGNALS, type SignalKind } from '../audio/signals'
import type { Project, ProjectSettings } from '../model/types'
import { echoWindowMs } from '../acoustics/precedence'

interface Props {
  project: Project
  listenerResults: (PointResult | null)[]
}

const ZONE_COLOURS: Record<PrecedenceZone, string> = {
  'delay-first': 'var(--warn)',
  summing: 'var(--accent)',
  stage: 'var(--ok)',
  'too-loud': 'var(--warn)',
  echo: 'var(--danger)',
}

const SWEEP = { from: -20, to: 80, seconds: 25 }

/** The Listen tab: stand in the room (default), or the two-speaker precedence lab. */
export function ListenView(props: Props & { statuses: Record<string, SpeakerStatus>; simSpeakers: SimSpeaker[]; onSettings: (s: ProjectSettings) => void }) {
  const [mode, setMode] = useState<'room' | 'lab'>('room')
  return (
    <div className="listen-tab">
      <nav className="tabs listen-modes" aria-label="Listening mode">
        <button type="button" className={mode === 'room' ? 'active' : ''} aria-pressed={mode === 'room'} onClick={() => setMode('room')}>
          <Footprints size={15} aria-hidden="true" /> In the room
        </button>
        <button type="button" className={mode === 'lab' ? 'active' : ''} aria-pressed={mode === 'lab'} onClick={() => setMode('lab')}>
          <FlaskConical size={15} aria-hidden="true" /> Precedence lab
        </button>
      </nav>
      {mode === 'room'
        ? <RoomListen project={props.project} statuses={props.statuses} simSpeakers={props.simSpeakers} onSettings={props.onSettings} />
        : <PrecedenceLab project={props.project} listenerResults={props.listenerResults} />}
    </div>
  )
}

export function PrecedenceLab({ project, listenerResults }: Props) {
  const demo = useRef<PrecedenceDemo | null>(null)
  const [playing, setPlaying] = useState(false)
  const [signal, setSignal] = useState<SignalKind>('clicks')
  const [params, setParams] = useState<DemoParams>({
    lagMs: 15, levelDiffDb: 0, volumeDb: -12, width: 1, muteMain: false, muteDelay: false,
  })
  const [sweeping, setSweeping] = useState(false)
  const [listenerId, setListenerId] = useState(project.listeners[0]?.id ?? '')
  const delays = project.speakers.filter((s) => s.role === 'delay')
  const [delayId, setDelayId] = useState(delays[0]?.id ?? '')
  const [loaded, setLoaded] = useState<string | null>(null)
  const windowMs = echoWindowMs(project.settings)

  useEffect(() => {
    demo.current?.set(params)
  }, [params])

  useEffect(() => () => demo.current?.stop(), [])

  useEffect(() => {
    if (!sweeping) return
    const started = performance.now()
    const id = window.setInterval(() => {
      const t = (performance.now() - started) / 1000 / SWEEP.seconds
      if (t >= 1) {
        setSweeping(false)
        return
      }
      setParams((p) => ({ ...p, lagMs: Math.round((SWEEP.from + t * (SWEEP.to - SWEEP.from)) * 2) / 2 }))
    }, 50)
    return () => window.clearInterval(id)
  }, [sweeping])

  async function toggle() {
    if (playing) {
      demo.current?.stop()
      setPlaying(false)
      setSweeping(false)
      return
    }
    demo.current ??= new PrecedenceDemo()
    await demo.current.start(signal, params)
    setPlaying(true)
  }

  async function changeSignal(kind: SignalKind) {
    setSignal(kind)
    if (playing && demo.current) await demo.current.start(kind, params)
  }

  function loadFromProject() {
    const i = project.listeners.findIndex((l) => l.id === listenerId)
    const result = listenerResults[i]
    const mains = project.speakers.filter((s) => s.role === 'main').map((s) => s.id)
    const diff = result ? arrivalDifference(result, delayId, mains) : undefined
    if (!diff) {
      setLoaded('Could not compare: that listener needs sound from a main speaker and from the delay speaker.')
      return
    }
    setSweeping(false)
    setParams((p) => ({ ...p, lagMs: Math.round(diff.lagMs * 10) / 10, levelDiffDb: Math.round(diff.levelDiffDb * 10) / 10 }))
    const name = (id: string) => project.speakers.find((s) => s.id === id)?.name ?? id
    setLoaded(`At ${project.listeners[i].name}: ${name(delayId)} arrives ${diff.lagMs.toFixed(1)} ms after ${name(diff.mainId)} and is ${diff.levelDiffDb >= 0 ? '+' : ''}${diff.levelDiffDb.toFixed(1)} dB relative to it (direct sound).`)
  }

  const zone = precedenceZone(params.lagMs, params.levelDiffDb, windowMs, project.settings.significanceDb)
  const set = (patch: Partial<DemoParams>) => setParams((p) => ({ ...p, ...patch }))

  return (
    <div className="listen">
      <section className="panel listen-main">
        <h2><Headphones size={14} aria-hidden="true" /> Hear the precedence effect</h2>
        <p className="hint">
          Put on headphones. The <strong className="c-main">main speaker</strong> plays in your left ear and the{' '}
          <strong className="c-delay">delay speaker</strong> in your right. Move the delay and listen for where the sound
          seems to come from. Start quiet.
        </p>

        <div className="transport">
          <button type="button" className="primary big" onClick={() => void toggle()}>
            {playing ? <><Square size={16} aria-hidden="true" /> Stop</> : <><Play size={16} aria-hidden="true" /> Play</>}
          </button>
          <label className="field inline"><span>Sound</span>
            <select value={signal} onChange={(e) => void changeSignal(e.target.value as SignalKind)}>
              {SIGNALS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <button type="button" disabled={!playing} onClick={() => setSweeping((s) => !s)}>
            <Timer size={14} aria-hidden="true" /> {sweeping ? 'Stop sweep' : `Sweep ${SWEEP.from} → ${SWEEP.to} ms`}
          </button>
        </div>

        <div className="zone" style={{ borderColor: ZONE_COLOURS[zone] }} aria-live="polite">
          <strong style={{ color: ZONE_COLOURS[zone] }}>{ZONE_TEXT[zone].title}</strong>
          <span>{ZONE_TEXT[zone].detail}</span>
        </div>

        <Slider label="Delay speaker arrives" unit="ms after the main" min={-50} max={150} step={0.5}
          value={params.lagMs} onChange={(lagMs) => { setSweeping(false); set({ lagMs }) }} />
        <ZoneScale windowMs={windowMs} lagMs={params.lagMs} />
        <Slider label="Delay speaker level" unit="dB relative to the main" min={-20} max={20} step={0.5}
          value={params.levelDiffDb} onChange={(levelDiffDb) => set({ levelDiffDb })} />
        <div className="row2">
          <Slider label="Volume" unit="dB" min={-40} max={0} step={1} value={params.volumeDb} onChange={(volumeDb) => set({ volumeDb })} />
          <Slider label="Left/right separation" unit="%" min={0} max={100} step={5} value={Math.round(params.width * 100)}
            onChange={(w) => set({ width: w / 100 })} />
        </div>
        <div className="actions">
          <label className="check"><input type="checkbox" checked={params.muteMain} onChange={(e) => set({ muteMain: e.target.checked })} /> Mute main</label>
          <label className="check"><input type="checkbox" checked={params.muteDelay} onChange={(e) => set({ muteDelay: e.target.checked })} /> Mute delay speaker</label>
        </div>
      </section>

      <aside className="col">
        <section className="panel">
          <h2>Use a position from your room</h2>
          {project.listeners.length === 0 || delays.length === 0 ? (
            <p className="hint">Add at least one listener and one delay speaker in the planner to load real arrival times.</p>
          ) : (
            <>
              <label className="field"><span>Listener</span>
                <select value={listenerId} onChange={(e) => setListenerId(e.target.value)}>
                  {project.listeners.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>
              <label className="field"><span>Delay speaker</span>
                <select value={delayId} onChange={(e) => setDelayId(e.target.value)}>
                  {delays.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <button type="button" onClick={loadFromProject}><Download size={14} aria-hidden="true" /> Load timing and level</button>
              {loaded && <p className="hint" role="status">{loaded}</p>}
              <p className="hint">Uses the direct sound only, including each speaker&apos;s delay setting. Change the delay or offset in the planner and load again.</p>
            </>
          )}
        </section>
        <section className="panel">
          <h2>Things to try</h2>
          <ol className="tries">
            <li>Set 0 ms and 0 dB. The sound sits in the middle of your head.</li>
            <li>Move to about 5 ms. It jumps to the left (the main) even though both are equally loud.</li>
            <li>Keep 5 ms and raise the delay speaker level. How many dB before it pulls right?</li>
            <li>Go negative: the delay speaker arrives first and the sound jumps right. That is a delay speaker with too little delay.</li>
            <li>Sweep up past {windowMs} ms (the echo window for {project.settings.programme === 'speech' ? 'speech' : 'sharp sounds'}). Where does it split into two sounds? That is your echo threshold. Try it with clicks, then with your own speech file.</li>
            <li>Try clicks, then drums. The threshold moves with the kind of sound.</li>
          </ol>
        </section>
      </aside>
    </div>
  )
}

function Slider({ label, unit, min, max, step, value, onChange }: {
  label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void
}) {
  return (
    <label className="slider">
      <span className="slider-head"><span>{label}</span><strong>{value > 0 && unit.startsWith('dB rel') ? '+' : ''}{value} <small>{unit}</small></strong></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

/** A strip under the delay slider showing the zones at 0 dB level difference. */
function ZoneScale({ windowMs, lagMs }: { windowMs: number; lagMs: number }) {
  const min = -50
  const max = 150
  const pct = (v: number) => `${((v - min) / (max - min)) * 100}%`
  const band = (from: number, to: number, colour: string, text: string) => (
    <span className="band" style={{ left: pct(from), width: `calc(${pct(to)} - ${pct(from)})`, background: colour }} title={text}>
      <span>{text}</span>
    </span>
  )
  return (
    <div className="zone-scale" aria-hidden="true">
      {band(min, -SUMMING_WINDOW_MS, 'var(--warn)', 'delay first')}
      {band(-SUMMING_WINDOW_MS, SUMMING_WINDOW_MS, 'var(--accent)', '')}
      {band(SUMMING_WINDOW_MS, windowMs, 'var(--ok)', 'stage')}
      {band(windowMs, max, 'var(--danger)', 'echo')}
      <span className="marker" style={{ left: pct(Math.max(min, Math.min(max, lagMs))) }} />
    </div>
  )
}
