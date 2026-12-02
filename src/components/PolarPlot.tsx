import { offAxisAttenuationDb, type DirectivitySpec } from '../acoustics/directivity'

/**
 * Polar plot of a speaker's horizontal (solid) and vertical (dashed) response.
 * 0° points up. Rings every 6 dB down to −30 dB.
 */
export function PolarPlot({ spec, size = 260 }: { spec: DirectivitySpec; size?: number }) {
  const r0 = size / 2 - 18
  const c = size / 2
  const range = 30
  const radius = (db: number) => r0 * Math.max(0, 1 + Math.max(db, -range) / range)
  const curve = (plane: 'h' | 'v') => {
    const pts: string[] = []
    for (let a = -180; a <= 180; a += 2) {
      const off = Math.abs(a)
      // Behind the box (past 90° in the vertical plane) the sound is also 180° off horizontally.
      const db = plane === 'h'
        ? offAxisAttenuationDb(spec, off, 0)
        : off <= 90 ? offAxisAttenuationDb(spec, 0, off) : offAxisAttenuationDb(spec, 180, 180 - off)
      const r = radius(db)
      const rad = (a * Math.PI) / 180
      pts.push(`${(c + r * Math.sin(rad)).toFixed(1)},${(c - r * Math.cos(rad)).toFixed(1)}`)
    }
    return pts.join(' ')
  }
  return (
    <svg className="polar" viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img"
      aria-label="Polar plot: horizontal response solid, vertical response dashed">
      {[0, 6, 12, 18, 24].map((d) => (
        <g key={d}>
          <circle cx={c} cy={c} r={radius(-d)} className="polar-ring" />
          <text x={c + 3} y={c - radius(-d) + 10} className="polar-label">{d === 0 ? '0 dB' : `−${d}`}</text>
        </g>
      ))}
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
        const rad = (a * Math.PI) / 180
        return (
          <g key={a}>
            <line x1={c} y1={c} x2={c + r0 * Math.sin(rad)} y2={c - r0 * Math.cos(rad)} className="polar-ring" />
            <text x={c + (r0 + 10) * Math.sin(rad)} y={c - (r0 + 10) * Math.cos(rad) + 3} textAnchor="middle" className="polar-label">
              {a > 180 ? a - 360 : a}°
            </text>
          </g>
        )
      })}
      <polyline points={curve('v')} className="polar-v" />
      <polyline points={curve('h')} className="polar-h" />
    </svg>
  )
}
