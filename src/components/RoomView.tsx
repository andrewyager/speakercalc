import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { normaliseAzimuth } from '../acoustics/directivity'
import type { Point } from '../acoustics/geometry'
import { LOCALISATION_CODES, type GridResult } from '../acoustics/simulate'
import type { SpeakerStatus } from '../model/project'
import type { Project } from '../model/types'
import { LOCALISATION_COLOURS, LOCALISATION_LABELS, sequential } from './colour'
import { fmtDb } from './format'

export type MapLayer = 'total' | 'direct' | 'reflections' | 'drr' | 'localisation' | 'none'

export type Selection = { kind: 'speaker' | 'listener'; id: string } | null

interface Props {
  project: Project
  statuses: Record<string, SpeakerStatus>
  grid: GridResult | null
  layer: MapLayer
  range: { min: number; max: number }
  selection: Selection
  probe: Point | null
  onSelect: (s: Selection) => void
  onMove: (kind: 'speaker' | 'listener', id: string, p: Point) => void
  onRotate: (id: string, azimuthDeg: number) => void
  onProbe: (p: Point | null) => void
}

function layerValues(grid: GridResult, layer: MapLayer): Float32Array | null {
  switch (layer) {
    case 'total': return grid.totalDb
    case 'direct': return grid.directDb
    case 'reflections': return grid.reflectionsDb
    case 'drr': return grid.directToReverberantDb
    default: return null
  }
}

/** Paint the grid to a data URL. Row 0 of the grid is y = 0, which is the bottom of the picture. */
function paint(grid: GridResult, layer: MapLayer, range: { min: number; max: number }): string | null {
  if (layer === 'none' || typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = grid.cols
  canvas.height = grid.rows
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(grid.cols, grid.rows)
  const values = layerValues(grid, layer)
  const span = range.max - range.min || 1
  for (let j = 0; j < grid.rows; j++) {
    for (let i = 0; i < grid.cols; i++) {
      const k = j * grid.cols + i
      const o = ((grid.rows - 1 - j) * grid.cols + i) * 4
      let c: [number, number, number]
      let a = 255
      if (values) {
        const v = values[k]
        if (!Number.isFinite(v)) {
          c = [0, 0, 0]
          a = v > 0 ? 255 : 0
          if (v > 0) c = sequential(1)
        } else c = sequential((v - range.min) / span)
      } else {
        c = LOCALISATION_COLOURS[LOCALISATION_CODES[grid.localisation[k]]]
      }
      img.data[o] = c[0]
      img.data[o + 1] = c[1]
      img.data[o + 2] = c[2]
      img.data[o + 3] = a
    }
  }
  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL()
}

export function RoomView({ project, statuses, grid, layer, range, selection, probe, onSelect, onMove, onRotate, onProbe }: Props) {
  const { widthM: W, lengthM: L } = project.room
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ kind: 'speaker' | 'listener'; id: string; mode: 'move' | 'rotate' } | null>(null)
  const [hover, setHover] = useState<Point | null>(null)
  const margin = Math.max(W, L) * 0.08
  const Y = (y: number) => L - y
  const label = Math.max(W, L) / 55

  const href = useMemo(() => (grid ? paint(grid, layer, range) : null), [grid, layer, range])

  useEffect(() => {
    if (!drag) return
    const up = () => setDrag(null)
    window.addEventListener('pointerup', up)
    return () => window.removeEventListener('pointerup', up)
  }, [drag])

  function toRoom(e: PointerEvent): Point | null {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return null
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    return { x: pt.x, y: L - pt.y }
  }

  const clampIn = (p: Point): Point => ({
    x: Math.round(Math.min(W, Math.max(0, p.x)) * 10) / 10,
    y: Math.round(Math.min(L, Math.max(0, p.y)) * 10) / 10,
  })

  const hoverValue = (() => {
    if (!hover || !grid) return null
    const i = Math.floor(hover.x / grid.resolutionM)
    const j = Math.floor(hover.y / grid.resolutionM)
    if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return null
    const k = j * grid.cols + i
    if (layer === 'localisation') return LOCALISATION_LABELS[LOCALISATION_CODES[grid.localisation[k]]]
    const values = layerValues(grid, layer === 'none' ? 'total' : layer)
    return values ? fmtDb(values[k]) : null
  })()

  const minor = Math.max(W, L) > 60 ? 5 : 1
  const major = minor * 5
  const gridLines: React.ReactNode[] = []
  for (let x = minor; x < W; x += minor) {
    gridLines.push(<line key={`x${x}`} x1={x} x2={x} y1={0} y2={L} className={x % major === 0 ? 'grid-major' : 'grid-minor'} />)
  }
  for (let y = minor; y < L; y += minor) {
    gridLines.push(<line key={`y${y}`} y1={Y(y)} y2={Y(y)} x1={0} x2={W} className={y % major === 0 ? 'grid-major' : 'grid-minor'} />)
  }

  return (
    <div className="room-wrap">
      <svg
        ref={svgRef}
        className="room"
        viewBox={`${-margin} ${-margin} ${W + 2 * margin} ${L + 2 * margin}`}
        role="img"
        aria-label={`Room plan, ${W} by ${L} metres`}
        onPointerMove={(e) => {
          const p = toRoom(e)
          if (!p) return
          setHover(p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= L ? p : null)
          if (drag?.mode === 'rotate') {
            const s = project.speakers.find((x) => x.id === drag.id)
            if (s && (p.x !== s.x || p.y !== s.y)) {
              const snap = e.shiftKey ? 15 : 1
              const az = (Math.atan2(p.x - s.x, p.y - s.y) * 180) / Math.PI
              onRotate(drag.id, normaliseAzimuth(Math.round(az / snap) * snap))
            }
          } else if (drag) onMove(drag.kind, drag.id, clampIn(p))
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id="room-clip"><rect x={0} y={0} width={W} height={L} /></clipPath>
        </defs>
        <rect
          x={0} y={0} width={W} height={L} className="room-floor"
          onPointerDown={(e) => {
            const p = toRoom(e)
            if (p) {
              onProbe(clampIn(p))
              onSelect(null)
            }
          }}
        />
        {href && grid && (
          <image
            href={href}
            x={0}
            y={L - grid.rows * grid.resolutionM}
            width={grid.cols * grid.resolutionM}
            height={grid.rows * grid.resolutionM}
            preserveAspectRatio="none"
            clipPath="url(#room-clip)"
            className="heat"
            pointerEvents="none"
          />
        )}
        <g pointerEvents="none">{gridLines}</g>
        <rect x={0} y={0} width={W} height={L} className="room-outline" pointerEvents="none" />
        <rect x={0} y={L} width={W} height={margin * 0.35} className="stage" pointerEvents="none" />
        <text x={W / 2} y={L + margin * 0.25} fontSize={label} className="stage-label" textAnchor="middle" pointerEvents="none">
          STAGE (front, y = 0)
        </text>
        <text x={W / 2} y={-margin * 0.3} fontSize={label} textAnchor="middle" className="dim">{W} m</text>
        <text x={-margin * 0.3} y={L / 2} fontSize={label} textAnchor="middle" className="dim"
          transform={`rotate(-90 ${-margin * 0.3} ${L / 2})`}>{L} m</text>

        {project.speakers.map((s) => {
          const st = statuses[s.id]
          const cov = st?.model?.coverageHorizontalDeg ?? 90
          const r = Math.max(W, L) * 0.12
          const a0 = ((s.azimuthDeg - Math.min(cov, 359) / 2) * Math.PI) / 180
          const a1 = ((s.azimuthDeg + Math.min(cov, 359) / 2) * Math.PI) / 180
          const cx = s.x
          const cy = Y(s.y)
          const p0 = { x: cx + r * Math.sin(a0), y: cy - r * Math.cos(a0) }
          const p1 = { x: cx + r * Math.sin(a1), y: cy - r * Math.cos(a1) }
          const large = cov > 180 ? 1 : 0
          const size = Math.max(W, L) / 60
          const selected = selection?.kind === 'speaker' && selection.id === s.id
          const warn = (st?.warnings.length ?? 0) > 0
          const ax = cx + size * 3.2 * Math.sin((s.azimuthDeg * Math.PI) / 180)
          const ay = cy - size * 3.2 * Math.cos((s.azimuthDeg * Math.PI) / 180)
          return (
            <g key={s.id} className={`speaker ${s.role} ${selected ? 'selected' : ''}`}>
              <path d={`M ${cx} ${cy} L ${p0.x} ${p0.y} A ${r} ${r} 0 ${large} 1 ${p1.x} ${p1.y} Z`} className="coverage" pointerEvents="none" />
              <line x1={cx} y1={cy} x2={ax} y2={ay} className="aim" pointerEvents="none" />
              <g
                className="handle"
                tabIndex={0}
                role="button"
                aria-label={`${s.role} speaker ${s.name}`}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  ;(e.target as Element).setPointerCapture?.(e.pointerId)
                  onSelect({ kind: 'speaker', id: s.id })
                  setDrag({ kind: 'speaker', id: s.id, mode: 'move' })
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onSelect({ kind: 'speaker', id: s.id })
                }}
              >
                {s.role === 'main' ? (
                  <rect x={cx - size} y={cy - size} width={size * 2} height={size * 2} />
                ) : (
                  <polygon points={`${cx},${cy - size * 1.2} ${cx + size * 1.1},${cy + size * 0.8} ${cx - size * 1.1},${cy + size * 0.8}`} />
                )}
              </g>
              {selected && (
                <circle
                  cx={ax} cy={ay} r={size * 0.6}
                  className="rotate-knob"
                  role="slider"
                  aria-label={`Rotate ${s.name}`}
                  aria-valuemin={-180}
                  aria-valuemax={180}
                  aria-valuenow={Math.round(s.azimuthDeg)}
                  aria-valuetext={`${Math.round(s.azimuthDeg)} degrees`}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    ;(e.target as Element).setPointerCapture?.(e.pointerId)
                    setDrag({ kind: 'speaker', id: s.id, mode: 'rotate' })
                  }}
                >
                  <title>Drag to rotate (hold Shift to snap to 15°)</title>
                </circle>
              )}
              {drag?.mode === 'rotate' && drag.id === s.id && (
                <text x={ax + size} y={ay - size} fontSize={label} className="tag" pointerEvents="none">{Math.round(s.azimuthDeg)}°</text>
              )}
              <text x={cx + size * 1.5} y={cy - size * 0.3} fontSize={label} className={`tag ${warn ? 'warn' : ''}`} pointerEvents="none">
                {s.name}
              </text>
              <text x={cx + size * 1.5} y={cy + label} fontSize={label * 0.8} className="tag sub" pointerEvents="none">
                {st?.model?.model ?? '?'} · {st?.drive === 'level' ? `${st.splOneMetreDb.toFixed(0)} dB@1m` : `${s.powerW} W`}{s.role === 'delay' ? ` · ${st?.delayMs.toFixed(1)} ms` : ''}
              </text>
            </g>
          )
        })}

        {project.listeners.map((l) => {
          const selected = selection?.kind === 'listener' && selection.id === l.id
          const r = Math.max(W, L) / 80
          return (
            <g key={l.id} className={`listener ${selected ? 'selected' : ''}`}>
              <circle
                cx={l.x} cy={Y(l.y)} r={r}
                className="handle"
                tabIndex={0}
                role="button"
                aria-label={`Listener ${l.name}`}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  ;(e.target as Element).setPointerCapture?.(e.pointerId)
                  onSelect({ kind: 'listener', id: l.id })
                  setDrag({ kind: 'listener', id: l.id, mode: 'move' })
                }}
              />
              <text x={l.x + r * 1.6} y={Y(l.y) + r * 0.5} fontSize={label} className="tag" pointerEvents="none">{l.name}</text>
            </g>
          )
        })}

        {probe && (
          <g className="probe" pointerEvents="none">
            <line x1={probe.x - label} x2={probe.x + label} y1={Y(probe.y)} y2={Y(probe.y)} />
            <line x1={probe.x} x2={probe.x} y1={Y(probe.y) - label} y2={Y(probe.y) + label} />
            <circle cx={probe.x} cy={Y(probe.y)} r={label * 0.5} />
          </g>
        )}
      </svg>
      <div className="hover-readout" aria-live="off">
        {hover ? `x ${hover.x.toFixed(1)} m, y ${hover.y.toFixed(1)} m${hoverValue ? ` · ${hoverValue}` : ''}` : 'Click the floor to probe a point. Drag to move; drag the white knob to rotate. Arrow keys nudge (Shift ×10), [ and ] rotate.'}
      </div>
    </div>
  )
}
