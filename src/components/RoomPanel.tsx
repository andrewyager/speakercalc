import { RotateCcw } from 'lucide-react'
import { MATERIALS, matchPreset, presetSurfaces, ROOM_PRESETS, type RoomPreset } from '../acoustics/materials'
import { MAX_REFLECTION_ORDER } from '../acoustics/imageSources'
import { sabineRt60, SURFACE_IDS, type Room, type SurfaceId } from '../acoustics/room'
import { DEFAULT_SETTINGS, surfaceFromMaterial } from '../model/project'
import type { ProjectSettings } from '../model/types'
import { NumberField } from './fields'
import { PrecedenceControls } from './PrecedenceControls'

const WALLS: SurfaceId[] = ['front', 'back', 'left', 'right']

const SURFACE_LABELS: Record<SurfaceId, string> = {
  floor: 'Floor', ceiling: 'Ceiling', front: 'Front (stage) wall', back: 'Back wall', left: 'Left wall', right: 'Right wall',
}

interface Props {
  room: Room
  settings: ProjectSettings
  onRoom: (room: Room) => void
  onSettings: (s: ProjectSettings) => void
}

export function RoomPanel({ room, settings, onRoom, onSettings }: Props) {
  const set = <K extends keyof ProjectSettings>(key: K, value: ProjectSettings[K]) => onSettings({ ...settings, [key]: value })
  const setSurface = (id: SurfaceId, patch: Partial<Room['surfaces'][SurfaceId]>) =>
    onRoom({ ...room, surfaces: { ...room.surfaces, [id]: { ...room.surfaces[id], ...patch } } })

  const preset = matchPreset(room.surfaces)
  const rtFor = (p: RoomPreset) => sabineRt60({ ...room, surfaces: presetSurfaces(p) }, settings.airAbsorptionPerM)
  const walls = WALLS.map((id) => room.surfaces[id].materialId)
  const wallMaterial = walls.every((m) => m && m === walls[0]) ? walls[0] : undefined

  return (
    <section className="panel" aria-labelledby="room-h">
      <h2 id="room-h">Room</h2>
      <div className="row3">
        <NumberField label="Width (x)" unit="m" value={room.widthM} min={2} max={300} step={0.5} onChange={(v) => onRoom({ ...room, widthM: v })} />
        <NumberField label="Length (y)" unit="m" value={room.lengthM} min={2} max={300} step={0.5} onChange={(v) => onRoom({ ...room, lengthM: v })} />
        <NumberField label="Height (z)" unit="m" value={room.heightM} min={2} max={60} step={0.5} onChange={(v) => onRoom({ ...room, heightM: v })} />
      </div>

      <label className="field"><span>Room type</span>
        <select value={preset?.id ?? 'custom'} onChange={(e) => {
          const p = ROOM_PRESETS.find((x) => x.id === e.target.value)
          if (p) onRoom({ ...room, surfaces: presetSurfaces(p) })
        }}>
          <option value="custom" disabled>Custom surfaces</option>
          {ROOM_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>{p.name}: {p.character} (RT60 ≈ {rtFor(p).toFixed(1)} s)</option>
          ))}
        </select>
      </label>
      <p className="hint">
        Sets all six surfaces. RT60 is for this room size. Now: <strong>{sabineRt60(room, settings.airAbsorptionPerM).toFixed(2)} s</strong>
        {preset ? '' : ' (custom surfaces)'}.
      </p>
      <label className="field"><span>All four walls</span>
        <select value={wallMaterial ?? 'mixed'} onChange={(e) => {
          if (e.target.value === 'mixed') return
          const m = surfaceFromMaterial(e.target.value)
          onRoom({ ...room, surfaces: { ...room.surfaces, front: m, back: { ...m }, left: { ...m }, right: { ...m } } })
        }}>
          <option value="mixed" disabled>Mixed (set each below)</option>
          {MATERIALS.map((m) => <option key={m.id} value={m.id}>{m.name} (α {m.absorption})</option>)}
        </select>
      </label>

      <details open>
        <summary>Surfaces (absorption α, scattering s)</summary>
        <table className="surfaces">
          <thead>
            <tr><th>Surface</th><th>Material</th><th>α</th><th>s</th></tr>
          </thead>
          <tbody>
            {SURFACE_IDS.map((id) => {
              const s = room.surfaces[id]
              return (
                <tr key={id}>
                  <td>{SURFACE_LABELS[id]}</td>
                  <td>
                    <select
                      aria-label={`${SURFACE_LABELS[id]} material`}
                      value={s.materialId ?? 'custom'}
                      onChange={(e) => e.target.value !== 'custom' && setSurface(id, surfaceFromMaterial(e.target.value))}
                    >
                      <option value="custom">Custom</option>
                      {MATERIALS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </td>
                  <td>
                    <input aria-label={`${SURFACE_LABELS[id]} absorption`} type="number" min={0} max={1} step={0.01} value={s.absorption}
                      onChange={(e) => {
                        const v = Number(e.target.value)
                        if (Number.isFinite(v)) setSurface(id, { absorption: Math.min(1, Math.max(0, v)), materialId: undefined })
                      }} />
                  </td>
                  <td>
                    <input aria-label={`${SURFACE_LABELS[id]} scattering`} type="number" min={0} max={1} step={0.05} value={s.scattering}
                      onChange={(e) => {
                        const v = Number(e.target.value)
                        if (Number.isFinite(v)) setSurface(id, { scattering: Math.min(1, Math.max(0, v)), materialId: undefined })
                      }} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="hint">Typical mid-frequency (about 1 kHz) values. Pick “Open air” for an outdoor gig. Edit the numbers if you have better data.</p>
      </details>

      <details open>
        <summary>Simulation</summary>
        <div className="row2">
          <NumberField label="Air temperature" unit="°C" value={settings.temperatureC} min={-20} max={50} step={1} onChange={(v) => set('temperatureC', v)} />
          <NumberField label="Reflection order" value={settings.reflectionOrder} min={0} max={MAX_REFLECTION_ORDER} step={1}
            onChange={(v) => set('reflectionOrder', Math.round(v))} title="Number of bounces tracked as discrete reflections" />
          <NumberField label="Listening height" unit="m" value={settings.listeningHeightM} min={0} max={room.heightM} step={0.1} onChange={(v) => set('listeningHeightM', v)} />
          <NumberField label="Map resolution" unit="m" value={settings.gridResolutionM} min={0.1} max={5} step={0.1} onChange={(v) => set('gridResolutionM', v)} />
          <NumberField label="Air absorption m" unit="1/m" value={settings.airAbsorptionPerM} min={0} max={0.05} step={0.0001} onChange={(v) => set('airAbsorptionPerM', v)} />
          <NumberField label="Target level" unit="dB" value={settings.targetSplDb} min={50} max={130} step={1} onChange={(v) => set('targetSplDb', v)} />
          <NumberField label="Headroom" unit="dB" value={settings.headroomDb} min={0} max={30} step={1} onChange={(v) => set('headroomDb', v)} />
        </div>
        <h3 className="sub">Precedence and delays</h3>
        <PrecedenceControls settings={settings} onSettings={onSettings} />
        <label className="check">
          <input type="checkbox" checked={settings.diffuse} onChange={(e) => set('diffuse', e.target.checked)} />
          Include the diffuse (reverberant) field
        </label>
        <button type="button" className="ghost" onClick={() => onSettings({ ...DEFAULT_SETTINGS })}>
          <RotateCcw size={14} aria-hidden="true" /> Reset simulation settings
        </button>
      </details>
    </section>
  )
}
