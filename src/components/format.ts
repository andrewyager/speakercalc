/** Number formatting rules from CLAUDE.md. */
export const fmtDb = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} dB` : '—')
export const fmtMs = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} ms` : '—')
export const fmtM = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} m` : '—')
export const fmtW = (v: number) => (Number.isFinite(v) ? `${Math.round(v)} W` : '—')
export const fmtS = (v: number) => (Number.isFinite(v) ? `${v.toFixed(2)} s` : '—')

const SURFACE_SHORT: Record<string, string> = {
  floor: 'floor', ceiling: 'ceiling', front: 'stage wall', back: 'back wall', left: 'left wall', right: 'right wall',
}

/** Which surfaces a reflection bounced off: "back wall", "floor + back wall", "left wall ×2". */
export function bounceText(hits: Record<string, number> | undefined): string {
  if (!hits) return 'direct'
  return Object.entries(hits).filter(([, k]) => k > 0).map(([id, k]) => `${SURFACE_SHORT[id] ?? id}${k > 1 ? ` ×${k}` : ''}`).join(' + ')
}
