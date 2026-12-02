import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Box, Cloud, Download, Map as MapIcon, FilePlus, Headphones, LayoutGrid, Plus, Printer, Speaker, Thermometer, Upload, User } from 'lucide-react'
import { normaliseAzimuth } from './acoustics/directivity'
import type { Point } from './acoustics/geometry'
import { analysePoint, gridStats, prepareSpeakers, simulateGrid } from './acoustics/simulate'
import { BUILT_IN_LIBRARY, withBuiltIns } from './model/library'
import { defaultProject, newId, readProject, speakerStatuses, toSimSpeakers } from './model/project'
import { downloadJson, load, save } from './model/storage'
import type { Listener, PlacedSpeaker, Project, SpeakerModel } from './model/types'
import { parseLibrary } from './speakers/validate'
import { gradientCss, LOCALISATION_COLOURS, LOCALISATION_LABELS, rgb } from './components/colour'
import { NumberField } from './components/fields'
import { ListenersPanel } from './components/ListenersPanel'
import { ListenView } from './components/ListenView'
import { WorkedSheet } from './components/WorkedSheet'
import { View3D } from './components/View3D'
import { ServerPanel } from './components/ServerPanel'
import type { RemoteLink } from './model/remote'
import { summarise } from './model/summary'
import { ResultsPanel } from './components/ResultsPanel'
import { RoomPanel } from './components/RoomPanel'
import { RoomView, type MapLayer, type Selection } from './components/RoomView'
import { SelectionPanel } from './components/SelectionPanel'
import { SpeakerLibraryEditor } from './components/SpeakerLibraryEditor'

const PROJECT_KEY = 'speakerPlanner.project'
const LIBRARY_KEY = 'speakerPlanner.library'
const REMOTE_KEY = 'speakerPlanner.remote'

const LAYERS: { value: MapLayer; label: string }[] = [
  { value: 'total', label: 'Total level' },
  { value: 'direct', label: 'Direct sound' },
  { value: 'reflections', label: 'Early reflections' },
  { value: 'drr', label: 'Direct to reverberant' },
  { value: 'localisation', label: 'Where the sound seems to come from' },
  { value: 'none', label: 'No map' },
]

function initialProject(): Project {
  const saved = load<unknown>(PROJECT_KEY)
  if (saved) {
    try {
      return readProject(saved)
    } catch {
      // Fall through to a fresh project.
    }
  }
  return defaultProject()
}

function initialLibrary(): SpeakerModel[] {
  const saved = load<unknown>(LIBRARY_KEY)
  if (saved) {
    const parsed = parseLibrary(saved)
    if (!parsed.fatal && parsed.speakers.length) return withBuiltIns(parsed.speakers)
  }
  return BUILT_IN_LIBRARY
}

export default function App() {
  const [tab, setTab] = useState<'planner' | 'library' | 'listen' | 'sheet'>('planner')
  const [project, setProject] = useState<Project>(initialProject)
  const [library, setLibrary] = useState<SpeakerModel[]>(initialLibrary)
  const [selection, setSelection] = useState<Selection>(null)
  const [probe, setProbe] = useState<Point | null>(null)
  const [layer, setLayer] = useState<MapLayer>('total')
  const [viewMode, setViewMode] = useState<'plan' | '3d'>('plan')
  const [autoRange, setAutoRange] = useState(true)
  const [manualRange, setManualRange] = useState({ min: 70, max: 110 })
  const [error, setError] = useState<string | null>(null)
  const [serverOpen, setServerOpen] = useState(false)
  const [link, setLink] = useState<RemoteLink | null>(() => load<RemoteLink>(REMOTE_KEY) ?? null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => save(PROJECT_KEY, project), [project])
  useEffect(() => save(LIBRARY_KEY, { speakers: library }), [library])
  useEffect(() => save(REMOTE_KEY, link), [link])

  const statuses = useMemo(() => speakerStatuses(project, library), [project, library])
  const simSpeakers = useMemo(() => toSimSpeakers(project, statuses), [project, statuses])

  // The map is the slow part, so it follows a deferred copy and lags a frame behind while dragging.
  const deferred = useDeferredValue({ project, simSpeakers })
  const grid = useMemo(() => {
    const p = deferred.project
    if (deferred.simSpeakers.length === 0) return null
    return simulateGrid(p.room, deferred.simSpeakers, p.settings, {
      resolutionM: p.settings.gridResolutionM,
      heightM: p.settings.listeningHeightM,
    })
  }, [deferred])

  const stats = useMemo(() => {
    if (!grid) return null
    const values = layer === 'direct' ? grid.directDb : layer === 'reflections' ? grid.reflectionsDb : layer === 'drr' ? grid.directToReverberantDb : grid.totalDb
    return gridStats(values)
  }, [grid, layer])

  const range = useMemo(() => {
    if (layer === 'drr') return { min: -10, max: 20 }
    if (!autoRange || !stats || !Number.isFinite(stats.max)) return manualRange
    const max = Math.ceil(stats.max)
    return { min: Math.max(Math.floor(stats.min), max - 30), max }
  }, [layer, autoRange, stats, manualRange])

  const selectedListener = selection?.kind === 'listener' ? project.listeners.find((l) => l.id === selection.id) : undefined
  const target = selectedListener
    ? { point: { x: selectedListener.x, y: selectedListener.y, z: selectedListener.z }, label: selectedListener.name }
    : probe
      ? { point: { ...probe, z: project.settings.listeningHeightM }, label: 'the probe point' }
      : project.listeners[0]
        ? { point: { x: project.listeners[0].x, y: project.listeners[0].y, z: project.listeners[0].z }, label: project.listeners[0].name }
        : null

  const prepared = useMemo(
    () => prepareSpeakers(project.room, simSpeakers, project.settings),
    [project.room, project.settings, simSpeakers],
  )

  const result = useMemo(() => {
    if (!target || simSpeakers.length === 0) return null
    return analysePoint(prepared, target.point, project.settings)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prepared, target?.point.x, target?.point.y, target?.point.z])

  const listenerResults = useMemo(
    () => project.listeners.map((l) => (simSpeakers.length ? analysePoint(prepared, { x: l.x, y: l.y, z: l.z }, project.settings) : null)),
    [project.listeners, prepared, project.settings, simSpeakers.length],
  )

  // Keyboard: arrows nudge the selection 0.1 m (Shift 1 m); [ and ] rotate a speaker 5° (Shift 15°); Delete removes.
  useEffect(() => {
    if (tab !== 'planner' || !selection) return
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement
      if (el.closest('input, select, textarea')) return
      const step = e.shiftKey ? 1 : 0.1
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
      const sel = selection!
      if (moves[e.key]) {
        e.preventDefault()
        const [dx, dy] = moves[e.key]
        setProject((p) => {
          const clampX = (v: number) => Math.round(Math.min(p.room.widthM, Math.max(0, v)) * 10) / 10
          const clampY = (v: number) => Math.round(Math.min(p.room.lengthM, Math.max(0, v)) * 10) / 10
          return sel.kind === 'speaker'
            ? { ...p, speakers: p.speakers.map((s) => (s.id === sel.id ? { ...s, x: clampX(s.x + dx), y: clampY(s.y + dy) } : s)) }
            : { ...p, listeners: p.listeners.map((l) => (l.id === sel.id ? { ...l, x: clampX(l.x + dx), y: clampY(l.y + dy) } : l)) }
        })
      } else if ((e.key === '[' || e.key === ']' || e.key === '{' || e.key === '}') && sel.kind === 'speaker') {
        e.preventDefault()
        const delta = (e.key === '[' || e.key === '{' ? -1 : 1) * (e.shiftKey ? 15 : 5)
        rotate(sel.id, (az) => az + delta)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        remove(sel)
      } else if (e.key === 'Escape') {
        setSelection(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const usage = useMemo(() => {
    const u: Record<string, number> = {}
    for (const s of project.speakers) u[s.modelId] = (u[s.modelId] ?? 0) + 1
    return u
  }, [project.speakers])

  const update = (patch: Partial<Project>) => setProject((p) => ({ ...p, ...patch }))

  function addSpeaker(role: 'main' | 'delay') {
    const { widthM: W, lengthM: L, heightM: H } = project.room
    const count = project.speakers.filter((s) => s.role === role).length + 1
    const modelId = library.find((m) => m.id === (role === 'main' ? 'martin-audio-x12' : 'martin-audio-cdd12'))?.id ?? library[0]?.id ?? ''
    const s: PlacedSpeaker = {
      id: newId(role),
      name: role === 'main' ? `Main ${count}` : `Delay ${count}`,
      modelId,
      role,
      powerW: role === 'main' ? 250 : 120,
      levelDb: null,
      x: W / 2,
      y: role === 'main' ? 1 : Math.round(L * 0.55),
      z: Math.min(H, role === 'main' ? 5 : 4),
      azimuthDeg: 0,
      tiltDeg: 8,
      delayReference: 'self',
      manualDelayMs: null,
    }
    update({ speakers: [...project.speakers, s] })
    setSelection({ kind: 'speaker', id: s.id })
  }

  function addListener() {
    const l: Listener = {
      id: newId('listener'),
      name: `Listener ${project.listeners.length + 1}`,
      x: probe?.x ?? project.room.widthM / 2,
      y: probe?.y ?? project.room.lengthM * 0.75,
      z: project.settings.listeningHeightM,
    }
    update({ listeners: [...project.listeners, l] })
    setSelection({ kind: 'listener', id: l.id })
  }

  function move(kind: 'speaker' | 'listener', id: string, p: Point) {
    setProject((pr) =>
      kind === 'speaker'
        ? { ...pr, speakers: pr.speakers.map((s) => (s.id === id ? { ...s, x: p.x, y: p.y } : s)) }
        : { ...pr, listeners: pr.listeners.map((l) => (l.id === id ? { ...l, x: p.x, y: p.y } : l)) },
    )
  }

  function rotate(id: string, to: (current: number) => number) {
    setProject((p) => ({
      ...p,
      speakers: p.speakers.map((s) => (s.id === id ? { ...s, azimuthDeg: normaliseAzimuth(to(s.azimuthDeg)) } : s)),
    }))
  }

  function remove(sel: NonNullable<Selection>) {
    if (sel.kind === 'speaker') update({ speakers: project.speakers.filter((s) => s.id !== sel.id) })
    else update({ listeners: project.listeners.filter((l) => l.id !== sel.id) })
    setSelection(null)
  }

  function duplicate(sel: NonNullable<Selection>) {
    const offset = (v: number, max: number) => Math.min(max, v + 2)
    if (sel.kind === 'speaker') {
      const s = project.speakers.find((x) => x.id === sel.id)
      if (!s) return
      const copy = { ...s, id: newId(s.role), name: `${s.name} copy`, x: offset(s.x, project.room.widthM) }
      update({ speakers: [...project.speakers, copy] })
      setSelection({ kind: 'speaker', id: copy.id })
    } else {
      const l = project.listeners.find((x) => x.id === sel.id)
      if (!l) return
      const copy = { ...l, id: newId('listener'), name: `${l.name} copy`, x: offset(l.x, project.room.widthM) }
      update({ listeners: [...project.listeners, copy] })
      setSelection({ kind: 'listener', id: copy.id })
    }
  }

  async function importProject(file: File) {
    try {
      setProject(readProject(JSON.parse(await file.text())))
      setLink(null)
      setSelection(null)
      setProbe(null)
      setError(null)
    } catch (e) {
      setError(`Could not open that project: ${(e as Error).message}`)
    }
  }

  return (
    <div className="app">
      <header className="toolbar">
        <h1><Speaker size={22} aria-hidden="true" /> Speaker Planner</h1>
        <nav className="tabs" aria-label="Views">
          <button type="button" className={tab === 'planner' && viewMode === 'plan' ? 'active' : ''} onClick={() => { setTab('planner'); setViewMode('plan') }}>
            <LayoutGrid size={16} aria-hidden="true" /> Planner
          </button>
          <button type="button" className={tab === 'planner' && viewMode === '3d' ? 'active' : ''} onClick={() => { setTab('planner'); setViewMode('3d') }}>
            <Box size={16} aria-hidden="true" /> 3D view
          </button>
          <button type="button" className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}>
            <AudioLines size={16} aria-hidden="true" /> Speaker profiles
          </button>
          <button type="button" className={tab === 'listen' ? 'active' : ''} onClick={() => setTab('listen')}>
            <Headphones size={16} aria-hidden="true" /> Listen
          </button>
          <button type="button" className={tab === 'sheet' ? 'active' : ''} onClick={() => setTab('sheet')}>
            <Printer size={16} aria-hidden="true" /> Worked sheet
          </button>
        </nav>
        {tab === 'planner' && (
          <div className="tools">
            <input className="project-name" aria-label="Project name" value={project.name} onChange={(e) => update({ name: e.target.value })} />
            <button type="button" onClick={() => addSpeaker('main')}><Plus size={14} aria-hidden="true" /> Main</button>
            <button type="button" onClick={() => addSpeaker('delay')}><Plus size={14} aria-hidden="true" /> Delay</button>
            <button type="button" onClick={addListener}><User size={14} aria-hidden="true" /> Listener</button>
            <span className="temp"><Thermometer size={14} aria-hidden="true" />
              <NumberField label="Air" unit="°C" value={project.settings.temperatureC} min={-20} max={50} step={1}
                onChange={(v) => update({ settings: { ...project.settings, temperatureC: v } })} />
            </span>
            <button type="button" onClick={() => downloadJson(`${project.name || 'project'}.json`, project)}><Download size={14} aria-hidden="true" /> Save</button>
            <button type="button" onClick={() => fileRef.current?.click()}><Upload size={14} aria-hidden="true" /> Open</button>
            <button type="button" className="ghost" onClick={() => { setProject(defaultProject()); setSelection(null); setProbe(null); setLink(null) }}>
              <FilePlus size={14} aria-hidden="true" /> New
            </button>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden
              onChange={(e) => { const f = e.target.files?.[0]; if (f) void importProject(f); e.target.value = '' }} />
          </div>
        )}
        <button type="button" className="server-button" onClick={() => setServerOpen(true)} title="Save and open projects on the server">
          <Cloud size={14} aria-hidden="true" /> Server{link ? ` · v${link.version}` : ''}
        </button>
      </header>
      {serverOpen && (
        <ServerPanel
          project={project}
          library={library}
          link={link}
          summary={() => {
            const st = grid ? gridStats(grid.totalDb) : null
            return summarise(project, statuses, listenerResults, st ? { min: st.min, max: st.max } : null)
          }}
          onOpen={(p, l) => { setProject(p); setLink(l); setSelection(null); setProbe(null) }}
          onLink={setLink}
          onLibrary={setLibrary}
          onClose={() => setServerOpen(false)}
        />
      )}
      {error && <p className="error banner" role="alert">{error} <button type="button" className="ghost" onClick={() => setError(null)}>Dismiss</button></p>}

      {tab === 'library' ? (
        <SpeakerLibraryEditor library={library} onChange={setLibrary} usage={usage} />
      ) : tab === 'listen' ? (
        <ListenView project={project} listenerResults={listenerResults} statuses={statuses} simSpeakers={simSpeakers} onSettings={(settings) => update({ settings })} />
      ) : tab === 'sheet' ? (
        <WorkedSheet project={project} statuses={statuses} simSpeakers={simSpeakers} listenerResults={listenerResults} grid={grid} range={range} />
      ) : (
        <div className="planner">
          <div className="col left">
            <RoomPanel room={project.room} settings={project.settings} onRoom={(room) => update({ room })} onSettings={(settings) => update({ settings })} />
            <SelectionPanel
              project={project}
              library={library}
              statuses={statuses}
              selection={selection}
              onSpeaker={(s) => update({ speakers: project.speakers.map((x) => (x.id === s.id ? s : x)) })}
              onListener={(l) => update({ listeners: project.listeners.map((x) => (x.id === l.id ? l : x)) })}
              onDelete={remove}
              onDuplicate={duplicate}
            />
          </div>
          <div className="col centre">
            <div className="map-controls">
              <div className="tabs small" role="group" aria-label="View">
                <button type="button" className={viewMode === 'plan' ? 'active' : ''} aria-pressed={viewMode === 'plan'} onClick={() => setViewMode('plan')}>
                  <MapIcon size={14} aria-hidden="true" /> Plan
                </button>
                <button type="button" className={viewMode === '3d' ? 'active' : ''} aria-pressed={viewMode === '3d'} onClick={() => setViewMode('3d')}>
                  <Box size={14} aria-hidden="true" /> 3D
                </button>
              </div>
              <label className="field inline"><span>Map</span>
                <select value={layer} onChange={(e) => setLayer(e.target.value as MapLayer)}>
                  {LAYERS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
                </select>
              </label>
              {layer !== 'localisation' && layer !== 'none' && layer !== 'drr' && (
                <>
                  <label className="check"><input type="checkbox" checked={autoRange} onChange={(e) => setAutoRange(e.target.checked)} /> Auto range (30 dB)</label>
                  {!autoRange && (
                    <>
                      <NumberField label="From" unit="dB" value={manualRange.min} step={1} onChange={(v) => setManualRange((r) => ({ ...r, min: v }))} />
                      <NumberField label="To" unit="dB" value={manualRange.max} step={1} onChange={(v) => setManualRange((r) => ({ ...r, max: v }))} />
                    </>
                  )}
                </>
              )}
              {stats && layer !== 'localisation' && layer !== 'none' && Number.isFinite(stats.max) && (
                <span className="stats">min {stats.min.toFixed(1)} · max {stats.max.toFixed(1)} · spread {stats.spread.toFixed(1)} dB</span>
              )}
            </div>
            {layer === 'localisation' ? (
              <div className="legend cats">
                {(['stage', 'pulled', 'echo'] as const).map((k) => (
                  <span key={k}><span className="swatch" style={{ background: rgb(LOCALISATION_COLOURS[k]) }} aria-hidden="true" />{LOCALISATION_LABELS[k]}</span>
                ))}
              </div>
            ) : layer !== 'none' && (
              <div className="legend">
                <span>{range.min} dB</span>
                <span className="bar" style={{ background: gradientCss() }} aria-hidden="true" />
                <span>{range.max} dB</span>
              </div>
            )}
            {viewMode === '3d' ? (
              <View3D
                project={project} statuses={statuses} simSpeakers={simSpeakers} grid={grid} layer={layer} range={range}
                selection={selection} focus={target?.point ?? null} onSelect={setSelection}
                onSpeaker={(sp) => update({ speakers: project.speakers.map((x) => (x.id === sp.id ? sp : x)) })}
              />
            ) : (
            <RoomView
              project={project}
              statuses={statuses}
              grid={grid}
              layer={layer}
              range={range}
              selection={selection}
              probe={probe}
              onSelect={setSelection}
              onMove={move}
              onRotate={(id, az) => rotate(id, () => az)}
              onProbe={setProbe}
            />
            )}
            <p className="hint legend-shapes">
              Square: main speaker · triangle: delay speaker · circle: listener · cross: probe.
              Map drawn at {project.settings.listeningHeightM} m, {project.settings.gridResolutionM} m cells,
              reflections to order {project.settings.reflectionOrder}{project.settings.diffuse ? ' plus diffuse field' : ''}.
            </p>
          </div>
          <div className="col right">
            <ListenersPanel
              listeners={project.listeners}
              results={listenerResults}
              targetSplDb={project.settings.targetSplDb}
              selectedId={selectedListener?.id ?? null}
              onSelect={(id) => setSelection({ kind: 'listener', id })}
            />
            <ResultsPanel project={project} statuses={statuses} result={result} pointLabel={target?.label ?? 'a point'} simSpeakers={simSpeakers} />
          </div>
        </div>
      )}
    </div>
  )
}
