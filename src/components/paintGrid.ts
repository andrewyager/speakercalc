/** Turning a simulated grid into a picture. Browser only (uses a canvas). */
import { LOCALISATION_CODES, type GridResult } from '../acoustics/simulate'
import { LOCALISATION_COLOURS, sequential } from './colour'
import type { MapLayer } from './RoomView'

export function layerValues(grid: GridResult, layer: MapLayer): Float32Array | null {
  switch (layer) {
    case 'total': return grid.totalDb
    case 'direct': return grid.directDb
    case 'reflections': return grid.reflectionsDb
    case 'drr': return grid.directToReverberantDb
    default: return null
  }
}

/** Paint the grid to a data URL. Row 0 of the grid is y = 0, which is the bottom of the picture. */
export function paint(grid: GridResult, layer: MapLayer, range: { min: number; max: number }): string | null {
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

