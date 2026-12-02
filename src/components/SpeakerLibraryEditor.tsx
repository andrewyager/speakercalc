import { useMemo, useRef, useState } from 'react'
import { AlertTriangle, Copy, Download, Plus, RotateCcw, Save, Trash2, Upload, Wand2 } from 'lucide-react'
import { directivityIndexDb, directivityQ, type PolarData, type PolarPoint } from '../acoustics/directivity'
import { driveMode, maxContinuousSplDb } from '../acoustics/rating'
import { splAtOneMetre } from '../acoustics/sound'
import { BUILT_IN_LIBRARY } from '../model/library'
import { downloadJson } from '../model/storage'
import type { SpeakerModel } from '../model/types'
import { LIMITS, parseLibrary, polarFromCoverage, validateSpeaker, type SpeakerProblem } from '../speakers/validate'
import { PolarPlot } from './PolarPlot'

interface Props {
  library: SpeakerModel[]
  onChange: (library: SpeakerModel[]) => void
  /** How many placed speakers use each model id. */
  usage: Record<string, number>
}

type NumberKey = keyof typeof LIMITS

interface Draft {
  /** Id of the model being edited, or null for a new one. */
  editingId: string | null
  manufacturer: string
  model: string
  description: string
  powered: boolean
  source: string
  notes: string
  numbers: Record<NumberKey, string>
  usePolar: boolean
  polar: PolarData
}

const NUMBER_FIELDS: NumberKey[] = [
  'sensitivityDb', 'impedanceOhms', 'powerContinuousW', 'powerPeakW', 'maxSplDb', 'maxSplPeakDb',
  'coverageHorizontalDeg', 'coverageVerticalDeg', 'rearRejectionDb',
]

const REQUIRED: NumberKey[] = ['coverageHorizontalDeg', 'coverageVerticalDeg']

const HINTS: Partial<Record<NumberKey, string>> = {
  sensitivityDb: '1 W / 1 m. Leave blank if not published: you then set its level at 1 m instead of watts',
  powerContinuousW: 'Continuous (RMS / AES), not peak or program',
  maxSplDb: 'Continuous. Blank if only a peak is published',
  maxSplPeakDb: 'Peak. Used less 6 dB if there is no continuous figure',
  coverageHorizontalDeg: 'Nominal −6 dB angle',
  coverageVerticalDeg: 'Nominal −6 dB angle',
  rearRejectionDb: 'Optional. Lowest level behind the box, default −25',
}

function draftFrom(m: SpeakerModel | null): Draft {
  const n = (v: number | undefined) => (v === undefined ? '' : String(v))
  return {
    editingId: m?.id ?? null,
    manufacturer: m?.manufacturer ?? '',
    model: m?.model ?? '',
    description: m?.description ?? '',
    powered: m?.powered ?? false,
    source: m?.source ?? '',
    notes: m?.notes ?? '',
    numbers: m
      ? {
          sensitivityDb: n(m.sensitivityDb),
          powerContinuousW: n(m.powerContinuousW),
          powerPeakW: n(m.powerPeakW),
          maxSplDb: n(m.maxSplDb),
          maxSplPeakDb: n(m.maxSplPeakDb),
          impedanceOhms: n(m.impedanceOhms),
          coverageHorizontalDeg: n(m.coverageHorizontalDeg),
          coverageVerticalDeg: n(m.coverageVerticalDeg),
          rearRejectionDb: n(m.rearRejectionDb),
        }
      : {
          sensitivityDb: '95', powerContinuousW: '200', powerPeakW: '', maxSplDb: '', maxSplPeakDb: '',
          impedanceOhms: '8', coverageHorizontalDeg: '90', coverageVerticalDeg: '60', rearRejectionDb: '',
        },
    usePolar: !!m?.polar,
    polar: m?.polar ?? { horizontal: [], vertical: [] },
  }
}

function rawFrom(d: Draft): Record<string, unknown> {
  return {
    manufacturer: d.manufacturer,
    model: d.model,
    description: d.description || undefined,
    powered: d.powered,
    source: d.source,
    notes: d.notes,
    ...d.numbers,
    ...(d.usePolar ? { polar: d.polar } : {}),
  }
}

export function SpeakerLibraryEditor({ library, onChange, usage }: Props) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(library[0] ?? null))
  const [importReport, setImportReport] = useState<{ added: number; problems: SpeakerProblem[]; fatal?: string } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const check = useMemo(() => validateSpeaker(rawFrom(draft)), [draft])
  const preview: SpeakerModel | undefined = check.speaker
  const nums = Object.fromEntries(NUMBER_FIELDS.map((k) => [k, Number(draft.numbers[k])])) as Record<NumberKey, number>
  const q = directivityQ(nums.coverageHorizontalDeg || 90, nums.coverageVerticalDeg || 60)
  const blank = (k: NumberKey) => draft.numbers[k].trim() === ''
  const rating = {
    sensitivityDb: blank('sensitivityDb') ? undefined : nums.sensitivityDb,
    powerContinuousW: blank('powerContinuousW') ? undefined : nums.powerContinuousW,
    maxSplDb: blank('maxSplDb') ? undefined : nums.maxSplDb,
    maxSplPeakDb: blank('maxSplPeakDb') ? undefined : nums.maxSplPeakDb,
  }
  const maxAt1m = rating.sensitivityDb !== undefined && rating.powerContinuousW !== undefined
    ? splAtOneMetre(rating.sensitivityDb, rating.powerContinuousW) : NaN
  const maxCont = maxContinuousSplDb(rating)

  function save() {
    if (!check.speaker) return
    let speaker = check.speaker
    if (draft.editingId) {
      speaker = { ...speaker, id: draft.editingId }
      onChange(library.map((m) => (m.id === draft.editingId ? speaker : m)))
    } else {
      let id = speaker.id
      for (let n = 2; library.some((m) => m.id === id); n++) id = `${speaker.id}-${n}`
      speaker = { ...speaker, id }
      onChange([...library, speaker])
    }
    setDraft(draftFrom(speaker))
    setMessage(`Saved ${speaker.manufacturer} ${speaker.model}.`)
  }

  function remove(id: string) {
    if (usage[id]) {
      setMessage(`Cannot remove it: ${usage[id]} placed speaker(s) use this model. Change them first.`)
      return
    }
    const next = library.filter((m) => m.id !== id)
    onChange(next)
    setDraft(draftFrom(next[0] ?? null))
    setMessage('Removed.')
  }

  async function importFile(file: File) {
    const result = parseLibrary(await file.text())
    if (result.fatal) {
      setImportReport({ added: 0, problems: [], fatal: result.fatal })
      return
    }
    const merged = [...library]
    for (const s of result.speakers) {
      const i = merged.findIndex((m) => m.id === s.id)
      if (i >= 0) merged[i] = s
      else merged.push(s)
    }
    onChange(merged)
    setImportReport({ added: result.speakers.length, problems: result.problems })
  }

  const setNumber = (k: NumberKey, v: string) => setDraft({ ...draft, numbers: { ...draft.numbers, [k]: v } })
  const setPolar = (plane: keyof PolarData, rows: PolarPoint[]) => setDraft({ ...draft, polar: { ...draft.polar, [plane]: rows } })

  return (
    <div className="library">
      <aside className="panel library-list">
        <h2>Speaker profiles</h2>
        <div className="actions">
          <button type="button" onClick={() => { setDraft(draftFrom(null)); setMessage(null) }}><Plus size={14} aria-hidden="true" /> New</button>
          <button type="button" onClick={() => fileRef.current?.click()}><Upload size={14} aria-hidden="true" /> Import</button>
          <button type="button" onClick={() => downloadJson('speakers.json', { speakers: library })}><Download size={14} aria-hidden="true" /> Export</button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); e.target.value = '' }} />
        <ul className="model-list">
          {library.map((m) => (
            <li key={m.id}>
              <button type="button" className={draft.editingId === m.id ? 'active' : ''} onClick={() => { setDraft(draftFrom(m)); setMessage(null) }}>
                <strong>{m.manufacturer} {m.model}</strong>
                <span>
                  {m.sensitivityDb !== undefined ? `${m.sensitivityDb} dB/1 W` : 'no sensitivity'}
                  {m.powerContinuousW !== undefined ? ` · ${m.powerContinuousW} W` : ''}
                  {` · ${m.coverageHorizontalDeg}×${m.coverageVerticalDeg}°`}
                  {m.powered ? ' · powered' : ''}{m.polar ? ' · polar' : ''}
                </span>
                {usage[m.id] ? <span className="badge">{usage[m.id]} placed</span> : null}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="ghost" onClick={() => {
          const merged = [...library]
          for (const b of BUILT_IN_LIBRARY) if (!merged.some((m) => m.id === b.id)) merged.push(b)
          onChange(merged)
        }}>
          <RotateCcw size={14} aria-hidden="true" /> Restore built-in examples
        </button>
        {importReport && (
          <div className={`report ${importReport.fatal || importReport.problems.length ? 'bad' : 'good'}`} role="status">
            {importReport.fatal ? <p>{importReport.fatal}</p> : <p>Imported {importReport.added} speaker(s).</p>}
            {importReport.problems.length > 0 && (
              <ul>{importReport.problems.map((p, i) => <li key={i}><strong>{p.where}</strong>, {p.field}: {p.message}</li>)}</ul>
            )}
          </div>
        )}
        <p className="hint">
          File format: <code>{'{ "speakers": [ { "manufacturer", "model", "sensitivityDb", ... } ] }'}</code>. Optional{' '}
          <code>polar</code> holds measured off-axis levels in dB.
        </p>
      </aside>

      <section className="panel library-form">
        <h2>{draft.editingId ? `Edit ${draft.manufacturer} ${draft.model}` : 'New speaker profile'}</h2>
        <div className="row2">
          <label className="field"><span>Manufacturer</span>
            <input value={draft.manufacturer} onChange={(e) => setDraft({ ...draft, manufacturer: e.target.value })} /></label>
          <label className="field"><span>Model</span>
            <input value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} aria-invalid={!!check.problems.model} /></label>
        </div>
        {check.problems.model && <p className="error">{check.problems.model}</p>}
        <label className="field"><span>Description</span>
          <input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
        <label className="check">
          <input type="checkbox" checked={draft.powered} onChange={(e) => setDraft({ ...draft, powered: e.target.checked })} />
          Powered (amplifier built in)
        </label>
        <p className="hint">Only the coverage angles are required. Leave a figure blank if the manufacturer does not publish it; blank means unknown, not zero.</p>

        <div className="row2">
          {NUMBER_FIELDS.map((k) => (
            <div key={k}>
              <label className="field"><span>{LIMITS[k].label}{REQUIRED.includes(k) ? ' *' : ''}</span>
                <span className="input-unit">
                  <input type="number" value={draft.numbers[k]} onChange={(e) => setNumber(k, e.target.value)}
                    aria-invalid={!!check.problems[k]} min={LIMITS[k].min} max={LIMITS[k].max} />
                  <span className="unit">{LIMITS[k].unit}</span>
                </span>
              </label>
              {check.problems[k] ? <p className="error">{check.problems[k]}</p> : HINTS[k] && <p className="hint">{HINTS[k]}</p>}
            </div>
          ))}
        </div>

        <div className="derived">
          <span>Q {q.toFixed(1)} (DI {directivityIndexDb(q).toFixed(1)} dB)</span>
          <span>Driven by: {driveMode(rating) === 'power' ? 'watts (has a sensitivity)' : 'level at 1 m (no sensitivity)'}</span>
          <span>Continuous max used: {maxCont !== undefined ? `${maxCont.toFixed(1)} dB` : '—'}{rating.maxSplDb === undefined && rating.maxSplPeakDb !== undefined ? ' (peak − 6)' : ''}</span>
          {Number.isFinite(maxAt1m) && <span>Sensitivity at rated power: {maxAt1m.toFixed(1)} dB at 1 m</span>}
          {Number.isFinite(maxAt1m) && rating.maxSplDb !== undefined && (
            <span>Published max is {Math.abs(rating.maxSplDb - maxAt1m).toFixed(1)} dB {rating.maxSplDb >= maxAt1m ? 'above' : 'below'} that</span>
          )}
        </div>

        <div className="row2">
          <label className="field"><span>Source (link to spec sheet)</span>
            <input value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })} placeholder="https://" /></label>
          <label className="field"><span>Notes</span>
            <input value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} /></label>
        </div>
        {/^https?:\/\//.test(draft.source) && (
          <p className="hint">Source: <a href={draft.source} target="_blank" rel="noreferrer">{draft.source}</a></p>
        )}
        {draft.notes && <p className="hint notes">{draft.notes}</p>}

        <fieldset className="polar-edit">
          <legend>Off-axis response</legend>
          <label className="check">
            <input type="checkbox" checked={draft.usePolar} onChange={(e) => setDraft({ ...draft, usePolar: e.target.checked })} />
            Use measured polar data instead of the coverage angles
          </label>
          {draft.usePolar && (
            <>
              <button type="button" className="ghost" onClick={() => setDraft({
                ...draft,
                polar: polarFromCoverage({
                  coverageHorizontalDeg: nums.coverageHorizontalDeg || 90,
                  coverageVerticalDeg: nums.coverageVerticalDeg || 60,
                  rearRejectionDb: draft.numbers.rearRejectionDb === '' ? undefined : nums.rearRejectionDb,
                }),
              })}>
                <Wand2 size={14} aria-hidden="true" /> Fill from coverage angles, then edit
              </button>
              <div className="row2">
                <PolarTable title="Horizontal" rows={draft.polar.horizontal} onChange={(r) => setPolar('horizontal', r)} />
                <PolarTable title="Vertical" rows={draft.polar.vertical} onChange={(r) => setPolar('vertical', r)} />
              </div>
              {check.problems.polar && <p className="error">{check.problems.polar}</p>}
            </>
          )}
        </fieldset>

        <div className="plot-row">
          <PolarPlot spec={preview ?? {
            coverageHorizontalDeg: nums.coverageHorizontalDeg || 90,
            coverageVerticalDeg: nums.coverageVerticalDeg || 60,
          }} />
          <p className="hint">Solid: horizontal. Dashed: vertical. This is exactly what the simulator uses.</p>
        </div>

        <div className="actions">
          <button type="button" className="primary" disabled={!check.speaker} onClick={save}>
            <Save size={14} aria-hidden="true" /> {draft.editingId ? 'Save changes' : 'Add to library'}
          </button>
          {draft.editingId && (
            <>
              <button type="button" onClick={() => setDraft({ ...draft, editingId: null, model: `${draft.model} copy` })}>
                <Copy size={14} aria-hidden="true" /> Save as new
              </button>
              <button type="button" className="danger" onClick={() => remove(draft.editingId!)}>
                <Trash2 size={14} aria-hidden="true" /> Remove
              </button>
            </>
          )}
        </div>
        {!check.speaker && <p className="error"><AlertTriangle size={14} aria-hidden="true" /> Fix the fields marked above to save.</p>}
        {message && <p className="hint" role="status">{message}</p>}
      </section>
    </div>
  )
}

function PolarTable({ title, rows, onChange }: { title: string; rows: PolarPoint[]; onChange: (rows: PolarPoint[]) => void }) {
  const update = (i: number, patch: Partial<PolarPoint>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <div>
      <h3>{title}</h3>
      <table className="data polar-table">
        <thead><tr><th>Angle °</th><th>dB</th><th /></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td><input type="number" aria-label={`${title} angle ${i + 1}`} value={r.angleDeg} min={0} max={180}
                onChange={(e) => update(i, { angleDeg: Number(e.target.value) })} /></td>
              <td><input type="number" aria-label={`${title} level ${i + 1}`} value={r.db} step={0.5}
                onChange={(e) => update(i, { db: Number(e.target.value) })} /></td>
              <td><button type="button" className="icon" aria-label={`Remove ${title} row ${i + 1}`}
                onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 size={14} /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="ghost" onClick={() => {
        const last = rows[rows.length - 1]
        onChange([...rows, { angleDeg: Math.min(180, (last?.angleDeg ?? -15) + 15), db: last?.db ?? 0 }])
      }}><Plus size={14} aria-hidden="true" /> Add point</button>
    </div>
  )
}
