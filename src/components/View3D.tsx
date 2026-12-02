import { useEffect, useRef, useState } from 'react'
import { Box, Eye, RotateCcw } from 'lucide-react'
import { aimVector } from '../acoustics/directivity'
import type { Point3 } from '../acoustics/geometry'
import { firstOrderPaths } from '../acoustics/imageSources'
import { LOCALISATION_CODES, type GridResult } from '../acoustics/simulate'
import type { SpeakerStatus } from '../model/project'
import type { Project } from '../model/types'
import { defaultCamera, makeProjector, type Camera, type Projected } from '../view3d/camera'
import { LOCALISATION_COLOURS, sequential } from './colour'
import { layerValues } from './paintGrid'
import type { MapLayer, Selection } from './RoomView'

interface Props {
  project: Project
  statuses: Record<string, SpeakerStatus>
  grid: GridResult | null
  layer: MapLayer
  range: { min: number; max: number }
  selection: Selection
  /** Point the reflection paths go to (selected listener or probe). */
  focus: Point3 | null
}

/** Keep the terrain to about this many cells a side so drawing stays fast. */
const MAX_CELLS = 110

export function View3D({ project, statuses, grid, layer, range, selection, focus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const { widthM: W, lengthM: L, heightM: H } = project.room
  const [cam, setCam] = useState<Camera>(() => defaultCamera(W, L, H))
  const [terrain, setTerrain] = useState(true)
  const [paths, setPaths] = useState(true)
  const [cones, setCones] = useState(true)
  const [size, setSize] = useState({ w: 800, h: 560 })
  const drag = useRef<{ x: number; y: number; cam: Camera } | null>(null)

  // Re-fit when the room size changes.
  useEffect(() => setCam(defaultCamera(W, L, H)), [W, L, H])

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => {
      const w = Math.max(300, Math.floor(e.contentRect.width))
      setSize({ w, h: Math.round(Math.min(window.innerHeight - 200, w * 0.7)) })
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

  function draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const project3 = makeProjector(cam, w, h)
    ctx.fillStyle = '#08090b'
    ctx.fillRect(0, 0, w, h)
    const css = getComputedStyle(document.documentElement)
    const colMain = css.getPropertyValue('--main').trim() || '#ff9f43'
    const colDelay = css.getPropertyValue('--delay').trim() || '#4dd4ac'

    const line = (a: Point3, b: Point3, stroke: string, width = 1, dash: number[] = []) => {
      const p = project3(a)
      const q = project3(b)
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
    const poly = (pts: (Projected | null)[], fill: string, stroke?: string) => {
      if (pts.some((p) => !p)) return
      ctx.beginPath()
      pts.forEach((p, i) => (i ? ctx.lineTo(p!.x, p!.y) : ctx.moveTo(p!.x, p!.y)))
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.fill()
      if (stroke) {
        ctx.strokeStyle = stroke
        ctx.stroke()
      }
    }

    // Floor and stage.
    poly([{ x: 0, y: 0, z: 0 }, { x: W, y: 0, z: 0 }, { x: W, y: L, z: 0 }, { x: 0, y: L, z: 0 }].map(project3), '#12151b')
    for (let x = 0; x <= W; x += 5) line({ x, y: 0, z: 0 }, { x, y: L, z: 0 }, 'rgba(255,255,255,0.07)')
    for (let y = 0; y <= L; y += 5) line({ x: 0, y, z: 0 }, { x: W, y, z: 0 }, 'rgba(255,255,255,0.07)')
    poly([{ x: 0, y: 0, z: 0 }, { x: W, y: 0, z: 0 }, { x: W, y: -1.5, z: 0 }, { x: 0, y: -1.5, z: 0 }].map(project3), 'rgba(255,159,67,0.25)', colMain)

    // Level map, flat or as a terrain.
    if (grid && layer !== 'none') drawMap(ctx, project3)

    // Room box.
    const corners: Point3[] = [
      { x: 0, y: 0, z: 0 }, { x: W, y: 0, z: 0 }, { x: W, y: L, z: 0 }, { x: 0, y: L, z: 0 },
      { x: 0, y: 0, z: H }, { x: W, y: 0, z: H }, { x: W, y: L, z: H }, { x: 0, y: L, z: H },
    ]
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]
    for (const [a, b] of edges) line(corners[a], corners[b], 'rgba(154,163,178,0.55)', 1)

    // Objects, far to near.
    type Item = { depth: number; paint: () => void }
    const items: Item[] = []

    for (const s of project.speakers) {
      const st = statuses[s.id]
      const pos = { x: s.x, y: s.y, z: s.z }
      const pp = project3(pos)
      if (!pp) continue
      const colour = s.role === 'main' ? colMain : colDelay
      const selected = selection?.kind === 'speaker' && selection.id === s.id
      items.push({
        depth: pp.depth,
        paint: () => {
          line({ ...pos, z: 0 }, pos, 'rgba(255,255,255,0.25)', 1, [3, 3])
          const fwd = aimVector(s)
          const reach = Math.max(W, L) * 0.15
          line(pos, { x: pos.x + fwd.x * reach * 0.5, y: pos.y + fwd.y * reach * 0.5, z: pos.z + fwd.z * reach * 0.5 }, '#fff', 2)
          if (cones && st?.model) {
            const hh = Math.min(st.model.coverageHorizontalDeg, 300) / 2
            const vv = Math.min(st.model.coverageVerticalDeg, 300) / 2
            for (const [dh, dv] of [[hh, vv], [-hh, vv], [-hh, -vv], [hh, -vv], [hh, 0], [-hh, 0], [0, vv], [0, -vv]]) {
              const d = aimVector({ azimuthDeg: s.azimuthDeg + dh, tiltDeg: s.tiltDeg - dv })
              line(pos, { x: pos.x + d.x * reach, y: pos.y + d.y * reach, z: pos.z + d.z * reach }, colour + '66', 1)
            }
          }
          const size = Math.max(4, 260 / pp.depth)
          ctx.fillStyle = colour
          ctx.strokeStyle = selected ? '#fff' : '#000'
          ctx.lineWidth = selected ? 2.5 : 1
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
          label(ctx, s.name, pp.x + size + 4, pp.y - size)
        },
      })
    }

    for (const l of project.listeners) {
      const pos = { x: l.x, y: l.y, z: l.z }
      const pp = project3(pos)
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

    // First-order reflection paths to the focus point.
    if (paths && focus) {
      for (const s of project.speakers) {
        const src = { x: s.x, y: s.y, z: s.z }
        const colour = s.role === 'main' ? colMain : colDelay
        for (const p of firstOrderPaths(project.room, src, focus)) {
          const alpha = Math.max(0.15, Math.min(0.9, p.energyFactor))
          const a = Math.round(alpha * 255).toString(16).padStart(2, '0')
          line(src, p.point, colour + a, 1)
          line(p.point, focus, colour + a, 1)
          const hit = project3(p.point)
          if (hit) {
            ctx.fillStyle = colour
            ctx.fillRect(hit.x - 2, hit.y - 2, 4, 4)
          }
        }
        line(src, focus, '#ffffff', 1.5, [6, 4])
      }
    }

    items.sort((a, b) => b.depth - a.depth).forEach((i) => i.paint())
  }

  function drawMap(ctx: CanvasRenderingContext2D, project3: ReturnType<typeof makeProjector>) {
    const g = grid!
    const values = layerValues(g, layer)
    const stride = Math.max(1, Math.ceil(Math.max(g.cols, g.rows) / MAX_CELLS))
    const cols = Math.floor((g.cols - 1) / stride) + 1
    const rows = Math.floor((g.rows - 1) / stride) + 1
    const span = range.max - range.min || 1
    const lift = H * 0.45
    const valueAt = (i: number, j: number) => {
      const k = Math.min(g.rows - 1, j * stride) * g.cols + Math.min(g.cols - 1, i * stride)
      const v = values ? values[k] : NaN
      return Number.isFinite(v) ? v : v > 0 ? range.max : range.min
    }
    const tOf = (v: number) => Math.min(1, Math.max(0, (v - range.min) / span))
    const vertex = (i: number, j: number): Point3 => {
      const res = g.resolutionM * stride
      const z = terrain && values ? g.heightM + tOf(valueAt(i, j)) * lift : g.heightM
      return { x: Math.min(W, (i + 0.5) * res), y: Math.min(L, (j + 0.5) * res), z }
    }
    type Quad = { pts: Projected[]; depth: number; colour: string }
    const quads: Quad[] = []
    const verts: (Projected | null)[][] = []
    const world: Point3[][] = []
    for (let j = 0; j < rows; j++) {
      verts.push([])
      world.push([])
      for (let i = 0; i < cols; i++) {
        const v = vertex(i, j)
        world[j].push(v)
        verts[j].push(project3(v))
      }
    }
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const pts = [verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]]
        if (pts.some((p) => !p)) continue
        let rgb: [number, number, number]
        if (values) {
          const v = (valueAt(i, j) + valueAt(i + 1, j) + valueAt(i, j + 1) + valueAt(i + 1, j + 1)) / 4
          rgb = sequential(tOf(v))
        } else {
          const k = Math.min(g.rows - 1, j * stride) * g.cols + Math.min(g.cols - 1, i * stride)
          rgb = LOCALISATION_COLOURS[LOCALISATION_CODES[g.localisation[k]]]
        }
        let shade = 1
        if (terrain && values) {
          // Lambert shading from a light up and to one side, so slopes read as shape.
          const a = world[j][i]
          const b = world[j][i + 1]
          const c = world[j + 1][i]
          const ux = b.x - a.x, uz = b.z - a.z
          const vy = c.y - a.y, vz = c.z - a.z
          const nx = -uz * vy, ny = -ux * vz, nz = ux * vy
          const len = Math.hypot(nx, ny, nz) || 1
          shade = 0.55 + 0.45 * Math.max(0, (nx * -0.4 + ny * -0.5 + nz * 0.77) / len)
        }
        const colour = `rgb(${Math.round(rgb[0] * shade)} ${Math.round(rgb[1] * shade)} ${Math.round(rgb[2] * shade)})`
        quads.push({ pts: pts as Projected[], depth: (pts[0]!.depth + pts[2]!.depth) / 2, colour })
      }
    }
    quads.sort((a, b) => b.depth - a.depth)
    ctx.globalAlpha = 0.92
    for (const q of quads) {
      ctx.beginPath()
      ctx.moveTo(q.pts[0].x, q.pts[0].y)
      for (let k = 1; k < 4; k++) ctx.lineTo(q.pts[k].x, q.pts[k].y)
      ctx.closePath()
      ctx.fillStyle = q.colour
      ctx.strokeStyle = q.colour
      ctx.lineWidth = 0.6
      ctx.fill()
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }

  const setView = (patch: Partial<Camera>) => setCam((c) => ({ ...c, ...patch }))

  return (
    <div className="view3d" ref={wrapRef}>
      <div className="view3d-tools">
        <label className="check"><input type="checkbox" checked={terrain} onChange={(e) => setTerrain(e.target.checked)} /> Level as height</label>
        <label className="check"><input type="checkbox" checked={cones} onChange={(e) => setCones(e.target.checked)} /> Coverage cones</label>
        <label className="check"><input type="checkbox" checked={paths} onChange={(e) => setPaths(e.target.checked)} /> Reflection paths{focus ? '' : ' (pick a listener or probe)'}</label>
        <span className="spacer" />
        <button type="button" onClick={() => setCam(defaultCamera(W, L, H))}><RotateCcw size={14} aria-hidden="true" /> Reset</button>
        <button type="button" onClick={() => setView({ yawDeg: 0, pitchDeg: 89 })}><Eye size={14} aria-hidden="true" /> Top</button>
        <button type="button" onClick={() => setView({ yawDeg: 0, pitchDeg: 8 })}><Box size={14} aria-hidden="true" /> From stage</button>
        <button type="button" onClick={() => setView({ yawDeg: -90, pitchDeg: 8 })}><Box size={14} aria-hidden="true" /> Side</button>
      </div>
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h }}
        className="canvas3d"
        role="img"
        aria-label="3D view of the room, speakers, listeners and level map. Drag to orbit, scroll to zoom."
        onPointerDown={(e) => {
          ;(e.target as Element).setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY, cam }
        }}
        onPointerMove={(e) => {
          const d = drag.current
          if (!d) return
          const dx = e.clientX - d.x
          const dy = e.clientY - d.y
          setCam({
            ...d.cam,
            yawDeg: d.cam.yawDeg + dx * 0.4,
            pitchDeg: Math.max(2, Math.min(89, d.cam.pitchDeg + dy * 0.3)),
          })
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />
      <div className="hover-readout">Drag to orbit, scroll to zoom. Map at {grid?.heightM ?? project.settings.listeningHeightM} m{terrain ? '; louder is higher' : ''}.</div>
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
