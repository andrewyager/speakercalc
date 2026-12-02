import { PROGRAMME_LABELS, type Programme } from '../acoustics/precedence'
import type { ProjectSettings } from '../model/types'
import { NumberField, SelectField } from './fields'

/** Programme, echo windows and how delay offsets are chosen. Used in the Room panel and the Listen view. */
export function PrecedenceControls({ settings, onSettings, compact = false }: {
  settings: ProjectSettings
  onSettings: (s: ProjectSettings) => void
  /** Only the controls you change while listening. */
  compact?: boolean
}) {
  const set = <K extends keyof ProjectSettings>(key: K, value: ProjectSettings[K]) => onSettings({ ...settings, [key]: value })
  return (
    <div className="row2">
      <SelectField<Programme> label="Programme" value={settings.programme}
        options={(Object.keys(PROGRAMME_LABELS) as Programme[]).map((p) => ({ value: p, label: PROGRAMME_LABELS[p] }))}
        onChange={(v) => set('programme', v)} />
      <SelectField<ProjectSettings['offsetMode']> label="Delay offset" value={settings.offsetMode}
        options={[{ value: 'auto', label: 'Automatic, from level' }, { value: 'fixed', label: 'Fixed' }]}
        onChange={(v) => set('offsetMode', v)} />
      {settings.offsetMode === 'fixed'
        ? <NumberField label="Fixed offset" unit="ms" value={settings.offsetMs} min={0} max={50} step={0.5} onChange={(v) => set('offsetMs', v)}
            title="Added to every delay so the delay speaker arrives just after the stage sound" />
        : <NumberField label="Minimum offset" unit="ms" value={settings.minOffsetMs} min={0} max={20} step={0.5} onChange={(v) => set('minOffsetMs', v)}
            title="Auto mode never uses less than this, so the main still arrives first a little off the centre line" />}
      {!compact && (
        <>
          {settings.offsetMode === 'auto' && (
            <NumberField label="Level margin" unit="dB" value={settings.haasMarginDb} min={0} max={10} step={0.5} onChange={(v) => set('haasMarginDb', v)}
              title="Auto mode plans as if the delay speaker were this much louder, to leave room for seats closer to it" />
          )}
          <NumberField label="Echo window, speech" unit="ms" value={settings.precedenceWindowMs} min={1} max={100} step={1} onChange={(v) => set('precedenceWindowMs', v)} />
          <NumberField label="Echo window, sharp sounds" unit="ms" value={settings.transientWindowMs} min={1} max={100} step={1} onChange={(v) => set('transientWindowMs', v)} />
          <NumberField label="Precedence limit" unit="dB" value={settings.significanceDb} min={1} max={30} step={1} onChange={(v) => set('significanceDb', v)}
            title="Most a later arrival may be louder and still fuse; arrivals further than this below the loudest are ignored" />
        </>
      )}
    </div>
  )
}
