/** Colour scales for the level map. Values in, [r, g, b] out. */
import type { Localisation } from '../acoustics/simulate'

type RGB = [number, number, number]

// Perceptually even, colour-blind safe sequential scale (viridis stops).
const STOPS: RGB[] = [
  [68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142],
  [31, 158, 137], [53, 183, 121], [109, 205, 89], [180, 222, 44], [253, 231, 37],
]

/** Colour for t in [0, 1]. */
export function sequential(t: number): RGB {
  const x = Math.min(1, Math.max(0, t)) * (STOPS.length - 1)
  const i = Math.min(STOPS.length - 2, Math.floor(x))
  const f = x - i
  const a = STOPS[i]
  const b = STOPS[i + 1]
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

export const LOCALISATION_COLOURS: Record<Localisation, RGB> = {
  stage: [46, 160, 90],
  pulled: [230, 160, 30],
  echo: [210, 50, 50],
  silent: [140, 140, 140],
}

export const LOCALISATION_LABELS: Record<Localisation, string> = {
  stage: 'Sound image at the stage',
  pulled: 'Image pulled to a delay speaker',
  echo: 'Echo risk (late, strong arrival)',
  silent: 'No sound',
}

export function rgb(c: RGB): string {
  return `rgb(${Math.round(c[0])} ${Math.round(c[1])} ${Math.round(c[2])})`
}

export function gradientCss(): string {
  return `linear-gradient(to right, ${STOPS.map((s) => rgb(s)).join(', ')})`
}
