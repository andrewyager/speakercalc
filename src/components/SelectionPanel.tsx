import { AlertTriangle, Copy, Crosshair, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import { aimAt, normaliseAzimuth } from '../acoustics/directivity'
import type { SpeakerStatus } from '../model/project'
import type { Listener, PlacedSpeaker, Project, SpeakerModel } from '../model/types'
import { NumberField, SelectField, TextField } from './fields'
import { fmtDb, fmtMs } from './format'
import { DelayMaths } from './Maths'
import type { Selection } from './RoomView'

interface Props {
  project: Project
  library: SpeakerModel[]
  statuses: Record<string, SpeakerStatus>
  selection: Selection
  onSpeaker: (s: PlacedSpeaker) => void
  onListener: (l: Listener) => void
  onDelete: (s: NonNullable<Selection>) => void
  onDuplicate: (s: NonNullable<Selection>) => void
}

export function SelectionPanel({ project, library, statuses, selection, onSpeaker, onListener, onDelete, onDuplicate }: Props) {
  if (!selection) {
    return (
      <section className="panel">
        <h2>Selection</h2>
        <p className="hint">Select a speaker or listener in the room to edit it.</p>
      </section>
    )
  }
  const { widthM: W, lengthM: L, heightM: H } = project.room

  if (selection.kind === 'listener') {
    const l = project.listeners.find((x) => x.id === selection.id)
    if (!l) return null
    const set = (patch: Partial<Listener>) => onListener({ ...l, ...patch })
    return (
      <section className="panel">
        <h2>Listener</h2>
        <TextField label="Name" value={l.name} onChange={(name) => set({ name })} />
        <div className="row3">
          <NumberField label="x" unit="m" value={l.x} min={0} max={W} onChange={(x) => set({ x })} />
          <NumberField label="y" unit="m" value={l.y} min={0} max={L} onChange={(y) => set({ y })} />
          <NumberField label="Ear height" unit="m" value={l.z} min={0} max={H} onChange={(z) => set({ z })} />
        </div>
        <Actions selection={selection} onDelete={onDelete} onDuplicate={onDuplicate} />
      </section>
    )
  }

  const s = project.speakers.find((x) => x.id === selection.id)
  if (!s) return null
  const st = statuses[s.id]
  const set = (patch: Partial<PlacedSpeaker>) => onSpeaker({ ...s, ...patch })
  return (
    <section className="panel">
      <h2>{s.role === 'main' ? 'Main speaker' : 'Delay speaker'}</h2>
      <TextField label="Name" value={s.name} onChange={(name) => set({ name })} />
      <SelectField
        label="Model"
        value={s.modelId}
        options={[
          ...library.map((m) => ({ value: m.id, label: `${m.manufacturer} ${m.model}` })),
          ...(library.some((m) => m.id === s.modelId) ? [] : [{ value: s.modelId, label: `Missing: ${s.modelId}` }]),
        ]}
        onChange={(modelId) => set({ modelId })}
      />
      <div className="row2">
        <SelectField label="Role" value={s.role} options={[{ value: 'main', label: 'Main' }, { value: 'delay', label: 'Delay' }]}
          onChange={(role) => set({ role })} />
        {st?.drive === 'level' ? (
          <NumberField label="Level at 1 m" unit="dB" value={Math.round(st.splOneMetreDb * 10) / 10} min={40} max={170} step={1}
            onChange={(levelDb) => set({ levelDb })}
            title="This model publishes no sensitivity, so set the on-axis level it makes at 1 m" />
        ) : (
          <NumberField label="Power" unit="W" value={s.powerW} min={0} max={50000} step={10} onChange={(powerW) => set({ powerW })} />
        )}
      </div>
      <div className="row3">
        <NumberField label="x" unit="m" value={s.x} min={0} max={W} onChange={(x) => set({ x })} />
        <NumberField label="y" unit="m" value={s.y} min={0} max={L} onChange={(y) => set({ y })} />
        <NumberField label="Height" unit="m" value={s.z} min={0} max={H} onChange={(z) => set({ z })} />
      </div>
      <div className="row2">
        <NumberField label="Aim (azimuth)" unit="°" value={s.azimuthDeg} min={-180} max={180} step={5} onChange={(azimuthDeg) => set({ azimuthDeg })}
          title="0° points down the room, positive turns to the right (+x)" />
        <NumberField label="Tilt down" unit="°" value={s.tiltDeg} min={-90} max={90} step={1} onChange={(tiltDeg) => set({ tiltDeg })} />
      </div>
      <div className="aim-row">
        <button type="button" aria-label="Rotate 15° left" title="Rotate 15° left" onClick={() => set({ azimuthDeg: normaliseAzimuth(s.azimuthDeg - 15) })}>
          <RotateCcw size={14} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Rotate 15° right" title="Rotate 15° right" onClick={() => set({ azimuthDeg: normaliseAzimuth(s.azimuthDeg + 15) })}>
          <RotateCw size={14} aria-hidden="true" />
        </button>
        {project.listeners.length > 0 && (
          <label className="field">
            <span><Crosshair size={11} aria-hidden="true" /> Aim at</span>
            <select
              value=""
              onChange={(e) => {
                const l = project.listeners.find((x) => x.id === e.target.value)
                if (!l) return
                const a = aimAt({ x: s.x, y: s.y, z: s.z }, { x: l.x, y: l.y, z: l.z })
                set({ azimuthDeg: Math.round(a.azimuthDeg * 2) / 2, tiltDeg: Math.round(a.tiltDeg * 2) / 2 })
              }}
            >
              <option value="">Choose a listener…</option>
              {project.listeners.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </label>
        )}
      </div>
      {st?.model && (
        <p className="hint">
          {fmtDb(st.splOneMetreDb)} at 1 m on axis
          {st.maxContinuousDb !== undefined ? `, continuous max ${st.maxContinuousDb.toFixed(1)} dB` : ', no max published'}
          {st.model.maxSplDb === undefined && st.model.maxSplPeakDb !== undefined ? ' (peak − 6 dB)' : ''}.
          {st.drive === 'level' && ' No sensitivity is published, so this speaker is set by its 1 m level.'}
          {st.model.powered && ' Powered speaker.'}
        </p>
      )}

      {s.role === 'delay' && (
        <div className="delay-box">
          <SelectField
            label="Align delay at"
            value={s.delayReference}
            options={[{ value: 'self', label: 'The delay speaker itself' }, ...project.listeners.map((l) => ({ value: l.id, label: `Listener: ${l.name}` }))]}
            onChange={(delayReference) => set({ delayReference })}
          />
          <p>
            Calculated: <strong>{fmtMs(st?.delay?.delayMs ?? NaN)}</strong>
            {st?.delay && <> (path {fmtMs(st.delay.pathDifferenceMs)} + offset {fmtMs(st.delay.offsetMs)}{st.auto ? ', automatic' : ''})</>}
            {s.manualDelayMs !== null && <> · using manual <strong>{fmtMs(s.manualDelayMs)}</strong></>}
          </p>
          {st?.auto && (
            <p className="hint">
              Where it is aimed it is {st.auto.levelDiffDb >= 0 ? `${fmtDb(st.auto.levelDiffDb)} louder` : `${fmtDb(-st.auto.levelDiffDb)} quieter`} than the mains,
              so it arrives {fmtMs(st.auto.gapAtCheckMs)} after them there.
            </p>
          )}
          <details className="show-maths">
            <summary>Show me the maths</summary>
            <DelayMaths speaker={s} status={st} settings={project.settings}
              nameOf={(id) => project.speakers.find((x) => x.id === id)?.name ?? id}
              listenerName={project.listeners.find((l) => l.id === s.delayReference)?.name} />
          </details>
          <label className="check">
            <input type="checkbox" checked={s.manualDelayMs !== null}
              onChange={(e) => set({ manualDelayMs: e.target.checked ? Math.round((st?.delay?.delayMs ?? 0) * 10) / 10 : null })} />
            Set delay by hand
          </label>
          {s.manualDelayMs !== null && (
            <NumberField label="Manual delay" unit="ms" value={s.manualDelayMs} min={0} max={1000} step={0.1} onChange={(v) => set({ manualDelayMs: v })} />
          )}
        </div>
      )}

      {st?.warnings.length ? (
        <ul className="warnings">
          {st.warnings.map((w) => <li key={w}><AlertTriangle size={14} aria-hidden="true" /> {w}</li>)}
        </ul>
      ) : null}
      <Actions selection={selection} onDelete={onDelete} onDuplicate={onDuplicate} />
    </section>
  )
}

function Actions({ selection, onDelete, onDuplicate }: {
  selection: NonNullable<Selection>
  onDelete: (s: NonNullable<Selection>) => void
  onDuplicate: (s: NonNullable<Selection>) => void
}) {
  return (
    <div className="actions">
      <button type="button" onClick={() => onDuplicate(selection)}><Copy size={14} aria-hidden="true" /> Duplicate</button>
      <button type="button" className="danger" onClick={() => onDelete(selection)}><Trash2 size={14} aria-hidden="true" /> Remove</button>
    </div>
  )
}
