import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, Crosshair, Eye, RotateCcw } from 'lucide-react'
import { aimAt, aimVector, coverageFootprint, coverageRim, normaliseAzimuth } from '../acoustics/directivity'
import type { Point3 } from '../acoustics/geometry'
import { firstOrderPaths } from '../acoustics/imageSources'
import { LOCALISATION_CODES, simulateSection, type GridResult, type SectionResult, type SimSpeaker } from '../acoustics/simulate'
import type { SpeakerStatus } from '../model/project'
import type { PlacedSpeaker, Project } from '../model/types'
import { defaultCamera, intersectPlaneZ, makeProjector, screenRay, type Camera, type Projected } from '../view3d/camera'
import { LOCALISATION_COLOURS, sequential } from './colour'
import { NumberField } from './fields'
import { layerValues } from './paintGrid'
import type { MapLayer, Selection } from './RoomView'

interface Props {
  project: Project
  statuses: Record<string, SpeakerStatus>
  simSpeakers: SimSpeaker[]
  grid: GridResult | null
  layer: MapLayer
  range: { min: number; max: number }
  selection: Selection
  /** Point the reflection paths go to (selected listener or probe). */
  focus: Point3 | null
  onSelect: (s: Selection) => void
  onSpeaker: (s: PlacedSpeaker) => void
}

/** Keep the terrain to about this many cells a side so drawing stays fast. */
const MAX_CELLS = 110
const PICK_PX = 18

type RGB = [number, number, number]
const css = (c: RGB, a = 1) => `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])} / ${a})`

export function View3D({ project, statuses, simSpeakers, grid, layer, range, selection, focus, onSelect, onSpeaker }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const { widthM: W, lengthM: L, heightM: H } = project.room
  const planeZ = grid?.heightM ?? project.settings.listeningHeightM
  const [cam, setCam] = useState<Camera>(() => defaultCamera(W, L, H))
  const [terrain, setTerrain] = useState(false)
  const [paths, setPaths] = useState(false)
  const [cones, setCones] = useState(true)
  const [footprints, setFootprints] = useState(true)
  const [section, setSection] = useState<{ on: boolean; axis: 'x' | 'y'; at: number }>({ on: true, axis: 'x', at: W / 2 })
  const [aimMode, setAimMode] = useState(false)
  const [size, setSize] = useState({ w: 800, h: 560 })
  const drag = useRef<{ x: number; y: number; cam: Camera; moved: boolean } | null>(null)

  const selectedSpeaker = selection?.kind === 'speaker' ? project.speakers.find((s) => s.id === selection.id) : undefined

  useEffect(() => setCam(defaultCamera(W, L, H)), [W, L, H])
  useEffect(() => {
    if (!selectedSpeaker) setAimMode(false)
  }, [selectedSpeaker])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      const w = Math.max(300, Math.floor(e.contentRect.width))
      setSize({ w, h: Math.round(Math.min(window.innerHeight - 220, w * 0.68)) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setCam((c) => ({ ...c, distance: Math.min(c.distance * 4, Math.max(2, c.distance * Math.exp(e.deltaY * 0.001))) }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const sectionResult = useMemo<SectionResult | null>(() => {
    if (!section.on || simSpeakers.length === 0) return null
    const along = section.axis === 'x' ? L : W
    const res = Math.max(project.settings.gridResolutionM, along / 120, H / 60, 0.2)
    return simulateSection(project.room, simSpeakers, project.settings, { axis: section.axis, atM: section.at, resolutionM: res })
  }, [section, simSpeakers, project.room, project.settings, L, W, H])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = size.w * dpr
    canvas.height = size.h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    draw(ctx, size.w, size.h)
  })

  function colourFor(values: Float32Array | null, loc: Uint8Array, k: number): RGB {
    if (!values) return LOCALISATION_COLOURS[LOCALISATION_CODES[loc[k]]]
    const v = values[k]
    const span = range.max - range.min || 1
    const t = Number.isFinite(v) ? (v - range.min) / span : v > 0 ? 1 : 0
    return sequential(t)
  }

  function draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const P = makeProjector(cam, w, h)
    ctx.fillStyle = '#08090b'
    ctx.fillRect(0, 0, w, h)
    const root = getComputedStyle(document.documentElement)
    const hex = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback
    const colMain = hex('--main', '#ff9f43')
    const colDelay = hex('--delay', '#4dd4ac')

    const line = (a: Point3, b: Point3, stroke: string, width = 1, dash: number[] = []) => {
      const p = P(a)
      const q = P(b)
      if (!p || !q) return
      ctx.strokeStyle = stroke
      ctx.lineWidth = width
      ctx.setLineDash(dash)
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(q.x, q.y)
      ctx.stroke()
      ctx.setLineDash([])
    }
    const path = (pts: (Projected | null)[]) => {
      if (pts.some((p) => !p) || pts.length < 2) return false
      ctx.beginPath()
      pts.forEach((p, i) => (i ? ctx.lineTo(p!.x, p!.y) : ctx.moveTo(p!.x, p!.y)))
      ctx.closePath()
      return true
    }
    const rect = (z: number): Point3[] => [{ x: 0, y: 0, z }, { x: W, y: 0, z }, { x: W, y: L, z }, { x: 0, y: L, z }]

    // Floor, grid and stage.
    if (path(rect(0).map(P))) { ctx.fillStyle = '#12151b'; ctx.fill() }
    for (let x = 0; x <= W; x += 5) line({ x, y: 0, z: 0 }, { x, y: L, z: 0 }, 'rgba(255,255,255,0.07)')
    for (let y = 0; y <= L; y += 5) line({ x: 0, y, z: 0 }, { x: W, y, z: 0 }, 'rgba(255,255,255,0.07)')
    if (path([{ x: 0, y: 0, z: 0 }, { x: W, y: 0, z: 0 }, { x: W, y: -1.5, z: 0 }, { x: 0, y: -1.5, z: 0 }].map(P))) {
      ctx.fillStyle = 'rgba(255,159,67,0.25)'
      ctx.fill()
    }

    // Surfaces (level map and vertical section) share one painter's sort.
    type Quad = { pts: Projected[]; depth: number; fill: string }
    const quads: Quad[] = []
    if (grid && layer !== 'none') addMap(quads, P)
    if (sectionResult) addSection(quads, P, sectionResult)
    quads.sort((a, b) => b.depth - a.depth)
    for (const q of quads) {
      if (!path(q.pts)) continue
      ctx.fillStyle = q.fill
      ctx.strokeStyle = q.fill
      ctx.lineWidth = 0.6
      ctx.fill()
      ctx.stroke()
    }
    if (sectionResult) {
      const along = sectionResult.axis === 'x' ? L : W
      const c = (u: number, z: number): Point3 => (sectionResult.axis === 'x' ? { x: sectionResult.atM, y: u, z } : { x: u, y: sectionResult.atM, z })
      if (path([c(0, 0), c(along, 0), c(along, H), c(0, H)].map(P))) {
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'
        ctx.lineWidth = 1
        ctx.stroke()
      }
    }

    // Room box.
    const corners = [...rect(0), ...rect(H)]
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) {
      line(corners[a], corners[b], 'rgba(154,163,178,0.55)', 1)
    }

    // −6 dB footprints on the listening plane, clipped to the room.
    if (footprints) {
      ctx.save()
      if (path(rect(planeZ).map(P))) ctx.clip()
      for (const s of project.speakers) {
        const m = statuses[s.id]?.model
        if (!m) continue
        const colour = s.role === 'main' ? colMain : colDelay
        const pos = { x: s.x, y: s.y, z: s.z }
        const f = coverageFootprint(pos, s, m.coverageHorizontalDeg, m.coverageVerticalDeg, planeZ, Math.max(W, L, H) * 3)
        const selected = selectedSpeaker?.id === s.id
        if (path(f.outline.map(P))) {
          ctx.fillStyle = colour + (selected ? '33' : '1a')
          ctx.fill()
          ctx.setLineDash([6, 4])
          ctx.strokeStyle = colour + (selected ? 'ff' : 'aa')
          ctx.lineWidth = selected ? 2 : 1.2
          ctx.stroke()
          ctx.setLineDash([])
        }
        if (f.aimPoint) {
          line(pos, f.aimPoint, selected ? '#ffffff' : colour + 'cc', selected ? 1.6 : 1)
          const a = P(f.aimPoint)
          if (a) {
            ctx.strokeStyle = '#fff'
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.moveTo(a.x - 6, a.y); ctx.lineTo(a.x + 6, a.y)
            ctx.moveTo(a.x, a.y - 6); ctx.lineTo(a.x, a.y + 6)
            ctx.stroke()
          }
        }
      }
      ctx.restore()
      // Listening plane outline so the footprints have a reference.
      if (path(rect(planeZ).map(P))) {
        ctx.setLineDash([2, 4])
        ctx.strokeStyle = 'rgba(63,182,255,0.35)'
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.setLineDash([])
      }
    }

    // Objects, far to near.
    type Item = { depth: number; paint: () => void }
    const items: Item[] = []
    for (const s of project.speakers) {
      const st = statuses[s.id]
      const pos = { x: s.x, y: s.y, z: s.z }
      const pp = P(pos)
      if (!pp) continue
      const colour = s.role === 'main' ? colMain : colDelay
      const selected = selectedSpeaker?.id === s.id
      items.push({
        depth: pp.depth,
        paint: () => {
          line({ ...pos, z: 0 }, pos, 'rgba(255,255,255,0.25)', 1, [3, 3])
          const reach = Math.max(W, L) * 0.16
          if (cones && st?.model) {
            const rim = coverageRim(s, st.model.coverageHorizontalDeg, st.model.coverageVerticalDeg, 32)
              .map((d) => P({ x: pos.x + d.x * reach, y: pos.y + d.y * reach, z: pos.z + d.z * reach }))
            if (rim.every(Boolean)) {
              ctx.fillStyle = colour + (selected ? '30' : '18')
              for (let k = 0; k < rim.length; k++) {
                const a = rim[k]!
                const b = rim[(k + 1) % rim.length]!
                ctx.beginPath()
                ctx.moveTo(pp.x, pp.y); ctx.lineTo(a.x, a.y); ctx.lineTo(b.x, b.y)
                ctx.closePath()
                ctx.fill()
              }
              if (path(rim)) {
                ctx.strokeStyle = colour + 'aa'
                ctx.lineWidth = 1
                ctx.stroke()
              }
              // Top and bottom edges of the vertical coverage, so tilt reads clearly.
              for (const k of [Math.round(rim.length / 4), Math.round((3 * rim.length) / 4)]) {
                const e = rim[k % rim.length]!
                ctx.strokeStyle = colour
                ctx.lineWidth = 1.4
                ctx.beginPath(); ctx.moveTo(pp.x, pp.y); ctx.lineTo(e.x, e.y); ctx.stroke()
              }
            }
          }
          const fwd = aimVector(s)
          line(pos, { x: pos.x + fwd.x * reach, y: pos.y + fwd.y * reach, z: pos.z + fwd.z * reach }, '#fff', 2)
          const size = Math.max(4, 260 / pp.depth)
          ctx.fillStyle = colour
          ctx.strokeStyle = selected ? '#fff' : '#000'
          ctx.lineWidth = selected ? 3 : 1
          ctx.beginPath()
          if (s.role === 'main') ctx.rect(pp.x - size, pp.y - size, size * 2, size * 2)
          else {
            ctx.moveTo(pp.x, pp.y - size * 1.2)
            ctx.lineTo(pp.x + size * 1.1, pp.y + size * 0.8)
            ctx.lineTo(pp.x - size * 1.1, pp.y + size * 0.8)
            ctx.closePath()
          }
          ctx.fill()
          ctx.stroke()
          label(ctx, `${s.name}  ${Math.round(s.azimuthDeg)}° / ${Math.round(s.tiltDeg)}° down`, pp.x + size + 4, pp.y - size)
        },
      })
    }
    for (const l of project.listeners) {
      const pos = { x: l.x, y: l.y, z: l.z }
      const pp = P(pos)
      if (!pp) continue
      const selected = selection?.kind === 'listener' && selection.id === l.id
      items.push({
        depth: pp.depth,
        paint: () => {
          line({ ...pos, z: 0 }, pos, '#e8ebf0', 2)
          const r = Math.max(3, 180 / pp.depth)
          ctx.fillStyle = '#f2f4f8'
          ctx.strokeStyle = selected ? '#3fb6ff' : '#000'
          ctx.lineWidth = selected ? 3 : 1
          ctx.beginPath()
          ctx.arc(pp.x, pp.y, r, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
          label(ctx, l.name, pp.x + r + 4, pp.y)
        },
      })
    }

    if (paths && focus) {
      for (const s of project.speakers) {
        const src = { x: s.x, y: s.y, z: s.z }
        const colour = s.role === 'main' ? colMain : colDelay
        for (const p of firstOrderPaths(project.room, src, focus)) {
          const a = Math.round(Math.max(0.15, Math.min(0.9, p.energyFactor)) * 255).toString(16).padStart(2, '0')
          line(src, p.point, colour + a, 1)
          line(p.point, focus, colour + a, 1)
          const hit = P(p.point)
          if (hit) {
            ctx.fillStyle = colour
            ctx.fillRect(hit.x - 2, hit.y - 2, 4, 4)
          }
        }
        line(src, focus, '#ffffff', 1.5, [6, 4])
      }
    }
    items.sort((a, b) => b.depth - a.depth).forEach((i) => i.paint())

    if (aimMode && selectedSpeaker) {
      ctx.fillStyle = 'rgba(63,182,255,0.9)'
      ctx.font = '600 13px Inter, system-ui, sans-serif'
      ctx.fillText(`Aiming ${selectedSpeaker.name}: click or drag on the floor`, 12, h - 14)
    }
  }

  function addMap(quads: { pts: Projected[]; depth: number; fill: string }[], P: ReturnType<typeof makeProjector>) {
    const g = grid!
    const values = layerValues(g, layer)
    const stride = Math.max(1, Math.ceil(Math.max(g.cols, g.rows) / MAX_CELLS))
    const cols = Math.floor((g.cols - 1) / stride) + 1
    const rows = Math.floor((g.rows - 1) / stride) + 1
    const span = range.max - range.min || 1
    const lift = H * 0.45
    const idx = (i: number, j: number) => Math.min(g.rows - 1, j * stride) * g.cols + Math.min(g.cols - 1, i * stride)
    const tOf = (k: number) => {
      const v = values ? values[k] : NaN
      return Math.min(1, Math.max(0, Number.isFinite(v) ? (v - range.min) / span : v > 0 ? 1 : 0))
    }
    const res = g.resolutionM * stride
    const world: Point3[][] = []
    const verts: (Projected | null)[][] = []
    for (let j = 0; j < rows; j++) {
      world.push([])
      verts.push([])
      for (let i = 0; i < cols; i++) {
        const z = terrain && values ? g.heightM + tOf(idx(i, j)) * lift : g.heightM
        const v = { x: Math.min(W, (i + 0.5) * res), y: Math.min(L, (j + 0.5) * res), z }
        world[j].push(v)
        verts[j].push(P(v))
      }
    }
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const pts = [verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]]
        if (pts.some((p) => !p)) continue
        let rgb: RGB = colourFor(values, g.localisation, idx(i, j))
        if (terrain && values) {
          const a = world[j][i], b = world[j][i + 1], c = world[j + 1][i]
          const ux = b.x - a.x, uz = b.z - a.z, vy = c.y - a.y, vz = c.z - a.z
          const nx = -uz * vy, ny = -ux * vz, nz = ux * vy
          const len = Math.hypot(nx, ny, nz) || 1
          const shade = 0.55 + 0.45 * Math.max(0, (nx * -0.4 + ny * -0.5 + nz * 0.77) / len)
          rgb = [rgb[0] * shade, rgb[1] * shade, rgb[2] * shade]
        }
        quads.push({ pts: pts as Projected[], depth: (pts[0]!.depth + pts[2]!.depth) / 2, fill: css(rgb, 0.9) })
      }
    }
  }

  function addSection(quads: { pts: Projected[]; depth: number; fill: string }[], P: ReturnType<typeof makeProjector>, s: SectionResult) {
    const values = layerValues(s as unknown as GridResult, layer === 'none' ? 'total' : layer)
    const along = s.axis === 'x' ? L : W
    const at = (u: number, z: number): Point3 => (s.axis === 'x' ? { x: s.atM, y: u, z } : { x: u, y: s.atM, z })
    for (let j = 0; j < s.rows; j++) {
      const z0 = j * s.resolutionM
      const z1 = Math.min(H, z0 + s.resolutionM)
      for (let i = 0; i < s.cols; i++) {
        const u0 = i * s.resolutionM
        const u1 = Math.min(along, u0 + s.resolutionM)
        const pts = [at(u0, z0), at(u1, z0), at(u1, z1), at(u0, z1)].map(P)
        if (pts.some((p) => !p)) continue
        const rgb = colourFor(values, s.localisation, j * s.cols + i)
        quads.push({ pts: pts as Projected[], depth: (pts[0]!.depth + pts[2]!.depth) / 2, fill: css(rgb, 0.82) })
      }
    }
  }

  function canvasPoint(e: React.PointerEvent) {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  function aimTo(e: React.PointerEvent) {
    if (!selectedSpeaker) return
    const p = canvasPoint(e)
    const hit = intersectPlaneZ(screenRay(cam, size.w, size.h, p.x, p.y), planeZ)
    if (!hit) return
    const target = { x: Math.min(W, Math.max(0, hit.x)), y: Math.min(L, Math.max(0, hit.y)), z: planeZ }
    const a = aimAt({ x: selectedSpeaker.x, y: selectedSpeaker.y, z: selectedSpeaker.z }, target)
    onSpeaker({ ...selectedSpeaker, azimuthDeg: Math.round(a.azimuthDeg * 2) / 2, tiltDeg: Math.round(a.tiltDeg * 2) / 2 })
  }

  function pick(e: React.PointerEvent) {
    const p = canvasPoint(e)
    const P = makeProjector(cam, size.w, size.h)
    let best: { sel: NonNullable<Selection>; d: number } | null = null
    for (const s of project.speakers) {
      const q = P({ x: s.x, y: s.y, z: s.z })
      const d = q ? Math.hypot(q.x - p.x, q.y - p.y) : Infinity
      if (d < PICK_PX && (!best || d < best.d)) best = { sel: { kind: 'speaker', id: s.id }, d }
    }
    for (const l of project.listeners) {
      const q = P({ x: l.x, y: l.y, z: l.z })
      const d = q ? Math.hypot(q.x - p.x, q.y - p.y) : Infinity
      if (d < PICK_PX && (!best || d < best.d)) best = { sel: { kind: 'listener', id: l.id }, d }
    }
    onSelect(best?.sel ?? null)
  }

  const setView = (patch: Partial<Camera>) => setCam((c) => ({ ...c, ...patch }))
  const setSpk = (patch: Partial<PlacedSpeaker>) => selectedSpeaker && onSpeaker({ ...selectedSpeaker, ...patch })

  return (
    <div className="view3d" ref={wrapRef}>
      <div className="view3d-tools">
        <label className="check"><input type="checkbox" checked={cones} onChange={(e) => setCones(e.target.checked)} /> Coverage cones</label>
        <label className="check"><input type="checkbox" checked={footprints} onChange={(e) => setFootprints(e.target.checked)} /> −6 dB footprints</label>
        <label className="check"><input type="checkbox" checked={terrain} onChange={(e) => setTerrain(e.target.checked)} /> Level as height</label>
        <label className="check"><input type="checkbox" checked={paths} onChange={(e) => setPaths(e.target.checked)} /> Reflection paths</label>
        <span className="spacer" />
        <button type="button" onClick={() => setCam(defaultCamera(W, L, H))}><RotateCcw size={14} aria-hidden="true" /> Reset</button>
        <button type="button" onClick={() => setView({ yawDeg: 0, pitchDeg: 89 })}><Eye size={14} aria-hidden="true" /> Top</button>
        <button type="button" onClick={() => setView({ yawDeg: 0, pitchDeg: 6 })}><Box size={14} aria-hidden="true" /> From stage</button>
        <button type="button" onClick={() => setView({ yawDeg: -90, pitchDeg: 4 })}><Box size={14} aria-hidden="true" /> Side</button>
      </div>
      <div className="view3d-tools">
        <label className="check"><input type="checkbox" checked={section.on} onChange={(e) => setSection({ ...section, on: e.target.checked })} /> Vertical section</label>
        {section.on && (
          <>
            <select aria-label="Section direction" value={section.axis}
              onChange={(e) => {
                const axis = e.target.value as 'x' | 'y'
                setSection({ ...section, axis, at: axis === 'x' ? Math.min(section.at, W) : Math.min(L / 2, L) })
              }}>
              <option value="x">Along the room</option>
              <option value="y">Across the room</option>
            </select>
            <label className="field inline section-pos">
              <span>{section.axis === 'x' ? 'x' : 'y'} = {section.at.toFixed(1)} m</span>
              <input type="range" min={0} max={section.axis === 'x' ? W : L} step={0.1} value={section.at}
                onChange={(e) => setSection({ ...section, at: Number(e.target.value) })} />
            </label>
            {selectedSpeaker && (
              <button type="button" className="ghost" onClick={() => setSection({ ...section, at: section.axis === 'x' ? selectedSpeaker.x : selectedSpeaker.y })}>
                Through {selectedSpeaker.name}
              </button>
            )}
          </>
        )}
      </div>

      {selectedSpeaker && (
        <div className="aim-bar">
          <strong>{selectedSpeaker.name}</strong>
          <NumberField label="Aim" unit="°" value={selectedSpeaker.azimuthDeg} min={-180} max={180} step={1}
            onChange={(v) => setSpk({ azimuthDeg: normaliseAzimuth(v) })} />
          <NumberField label="Tilt down" unit="°" value={selectedSpeaker.tiltDeg} min={-90} max={90} step={1}
            onChange={(v) => setSpk({ tiltDeg: v })} />
          <NumberField label="Height" unit="m" value={selectedSpeaker.z} min={0} max={H} step={0.1}
            onChange={(v) => setSpk({ z: v })} />
          <button type="button" className={aimMode ? 'primary' : ''} aria-pressed={aimMode} onClick={() => setAimMode((a) => !a)}>
            <Crosshair size={14} aria-hidden="true" /> {aimMode ? 'Aiming: click the floor' : 'Aim by clicking'}
          </button>
        </div>
      )}

      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h }}
        className={`canvas3d ${aimMode ? 'aiming' : ''}`}
        role="img"
        aria-label="3D view of the room. Drag to orbit, scroll to zoom, click a speaker or listener to select it."
        onPointerDown={(e) => {
          ;(e.target as Element).setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, cam, moved: false }
          if (aimMode) aimTo(e)
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x
          const dy = e.clientY - d.y
          if (Math.hypot(dx, dy) > 4) d.moved = true
          if (aimMode) {
            aimTo(e)
            return
          }
          setCam({ ...d.cam, yawDeg: d.cam.yawDeg + dx * 0.4, pitchDeg: Math.max(2, Math.min(89, d.cam.pitchDeg + dy * 0.3)) })
        }}
        onPointerUp={(e) => {
          const d = drag.current
          drag.current = null
          if (d && !d.moved && !aimMode) pick(e)
        }}
        onPointerCancel={() => (drag.current = null)}
      />
      <div className="hover-readout">
        Drag to orbit, scroll to zoom, click a speaker to select it. Footprints and the floor map are at {planeZ} m;
        dashed outline is where each speaker is 6 dB down.{layer === 'total' ? ' Tip: the “Direct sound” map shows aiming most clearly.' : ''}
      </div>
    </div>
  )
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number) {
  ctx.font = '600 12px Inter, system-ui, sans-serif'
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(0,0,0,0.85)'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = '#fff'
  ctx.fillText(text, x, y)
}
