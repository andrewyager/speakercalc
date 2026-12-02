/** Number formatting rules from CLAUDE.md. */
export const fmtDb = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} dB` : '—')
export const fmtMs = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} ms` : '—')
export const fmtM = (v: number) => (Number.isFinite(v) ? `${v.toFixed(1)} m` : '—')
export const fmtW = (v: number) => (Number.isFinite(v) ? `${Math.round(v)} W` : '—')
export const fmtS = (v: number) => (Number.isFinite(v) ? `${v.toFixed(2)} s` : '—')
