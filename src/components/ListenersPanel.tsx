import { gridStats, type PointResult } from '../acoustics/simulate'
import type { Listener } from '../model/types'
import { LOCALISATION_COLOURS, LOCALISATION_LABELS, rgb } from './colour'
import { fmtDb } from './format'

interface Props {
  listeners: Listener[]
  results: (PointResult | null)[]
  targetSplDb: number
  selectedId: string | null
  onSelect: (id: string) => void
}

/** Every listener side by side, so you can see how even the coverage is. */
export function ListenersPanel({ listeners, results, targetSplDb, selectedId, onSelect }: Props) {
  if (listeners.length === 0) {
    return (
      <section className="panel">
        <h2>Listeners</h2>
        <p className="hint">Add listeners to compare positions. A new listener goes at the probe point if there is one.</p>
      </section>
    )
  }
  const totals = new Float32Array(results.map((r) => r?.totalDb ?? NaN))
  const stats = gridStats(totals)
  const atStage = results.filter((r) => r?.localisation === 'stage').length
  return (
    <section className="panel">
      <h2>Listeners ({listeners.length})</h2>
      {Number.isFinite(stats.max) && (
        <p className="summary-line">
          <span>Spread <strong>{stats.spread.toFixed(1)} dB</strong></span>
          <span>Quietest <strong>{stats.min.toFixed(1)}</strong></span>
          <span>Loudest <strong>{stats.max.toFixed(1)}</strong></span>
          <span>Image at stage <strong>{atStage}/{listeners.length}</strong></span>
        </p>
      )}
      <div className="table-scroll">
        <table className="data">
          <thead>
            <tr><th>Listener</th><th>Total</th><th>Direct</th><th>vs target</th><th>D/R</th><th aria-label="Localisation" /></tr>
          </thead>
          <tbody>
            {listeners.map((l, i) => {
              const r = results[i]
              const delta = r ? r.totalDb - targetSplDb : NaN
              return (
                <tr
                  key={l.id}
                  className={`clickable ${selectedId === l.id ? 'active' : ''}`}
                  onClick={() => onSelect(l.id)}
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter') onSelect(l.id) }}
                >
                  <td>{l.name}</td>
                  <td>{fmtDb(r?.totalDb ?? NaN)}</td>
                  <td>{fmtDb(r?.directDb ?? NaN)}</td>
                  <td className={delta < 0 ? 'below' : ''}>{Number.isFinite(delta) ? `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}` : '—'}</td>
                  <td>{r && Number.isFinite(r.directToReverberantDb) ? r.directToReverberantDb.toFixed(1) : '—'}</td>
                  <td>
                    {r && (
                      <span className="swatch" style={{ background: rgb(LOCALISATION_COLOURS[r.localisation]) }}
                        title={LOCALISATION_LABELS[r.localisation]} aria-label={LOCALISATION_LABELS[r.localisation]} role="img" />
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
