import { useCallback, useEffect, useState } from 'react'
import { CloudOff, CloudUpload, FolderOpen, History, RefreshCw, Trash2, X, Download, Upload } from 'lucide-react'
import { readProject } from '../model/project'
import { remote, type RemoteLink, type RemoteMeta, type RemoteVersionInfo } from '../model/remote'
import type { SimulationSummary } from '../model/summary'
import type { Project, SpeakerModel } from '../model/types'
import { parseLibrary } from '../speakers/validate'
import { LOCALISATION_COLOURS, LOCALISATION_LABELS, rgb } from './colour'

interface Props {
  project: Project
  library: SpeakerModel[]
  link: RemoteLink | null
  /** Summary of the simulation as it stands now. */
  summary: () => SimulationSummary
  onOpen: (project: Project, link: RemoteLink) => void
  onLink: (link: RemoteLink | null) => void
  onLibrary: (library: SpeakerModel[]) => void
  onClose: () => void
}

const when = (iso: string) => new Date(iso).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })

export function ServerPanel({ project, library, link, summary, onOpen, onLink, onLibrary, onClose }: Props) {
  const [online, setOnline] = useState<boolean | null>(null)
  const [projects, setProjects] = useState<RemoteMeta[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null)
  const [openVersions, setOpenVersions] = useState<string | null>(null)
  const [versions, setVersions] = useState<RemoteVersionInfo[]>([])
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const ok = await remote.available()
    setOnline(ok)
    if (ok) setProjects(await remote.list())
  }, [])

  useEffect(() => {
    void refresh()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [refresh, onClose])

  async function run(task: () => Promise<string>) {
    setBusy(true)
    setMessage(null)
    try {
      setMessage({ text: await task() })
    } catch (e) {
      setMessage({ text: (e as Error).message, bad: true })
    } finally {
      setBusy(false)
    }
  }

  const saveVersion = () => run(async () => {
    const r = link && projects.some((p) => p.id === link.id)
      ? await remote.save(link.id, project.name || 'Untitled', project, summary(), note)
      : await remote.create(project.name || 'Untitled', project, summary(), note)
    onLink({ id: r.meta.id, version: r.version.version })
    setNote('')
    await refresh()
    if (openVersions === r.meta.id) setVersions((await remote.versions(r.meta.id)).versions)
    return `Saved “${r.meta.name}” version ${r.version.version}.`
  })

  const saveAsNew = () => run(async () => {
    const r = await remote.create(project.name || 'Untitled', project, summary(), note)
    onLink({ id: r.meta.id, version: r.version.version })
    setNote('')
    await refresh()
    return `Saved as a new project “${r.meta.name}”.`
  })

  const open = (id: string, version?: number) => run(async () => {
    const r = await remote.get(id, version)
    onOpen(readProject(r.version.project), { id, version: r.version.version })
    return `Opened “${r.version.name}” version ${r.version.version}.`
  })

  const showVersions = (id: string) => run(async () => {
    if (openVersions === id) {
      setOpenVersions(null)
      return ''
    }
    setVersions((await remote.versions(id)).versions)
    setOpenVersions(id)
    return ''
  })

  const remove = (id: string) => run(async () => {
    await remote.remove(id)
    if (link?.id === id) onLink(null)
    setConfirmDelete(null)
    await refresh()
    return 'Deleted.'
  })

  const pushLibrary = () => run(async () => {
    await remote.saveLibrary(library)
    return `Saved ${library.length} speaker profiles to the server.`
  })

  const pullLibrary = () => run(async () => {
    const r = await remote.getLibrary()
    if (!r) return 'The server has no speaker library yet.'
    const parsed = parseLibrary({ speakers: r.speakers })
    const merged = [...library]
    for (const s of parsed.speakers) {
      const i = merged.findIndex((m) => m.id === s.id)
      if (i >= 0) merged[i] = s
      else merged.push(s)
    }
    onLibrary(merged)
    return `Loaded ${parsed.speakers.length} profiles from the server${parsed.problems.length ? ` (${parsed.problems.length} problems skipped)` : ''}.`
  })

  const linkedName = link ? projects.find((p) => p.id === link.id)?.name : undefined

  return (
    <div className="drawer-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="server-h">
        <header className="drawer-head">
          <h2 id="server-h">Saved on the server</h2>
          <button type="button" className="icon" aria-label="Refresh" onClick={() => void refresh()}><RefreshCw size={16} /></button>
          <button type="button" className="icon" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>

        {online === false && (
          <div className="report bad">
            <p><CloudOff size={14} aria-hidden="true" /> No server found. Run <code>npm run dev</code> (development) or <code>npm run serve</code> and open the app from that address.</p>
          </div>
        )}
        {online === null && <p className="hint">Checking the server…</p>}

        {online && (
          <>
            <section className="drawer-section">
              <h3>This project</h3>
              <p className="hint">
                {link && linkedName
                  ? <>Linked to “{linkedName}”, version {link.version}. Saving adds a new version; earlier runs stay.</>
                  : 'Not saved on the server yet.'}
              </p>
              <label className="field"><span>Note for this run (optional)</span>
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. delay moved back 4 m" maxLength={2000} />
              </label>
              <div className="actions">
                <button type="button" className="primary" disabled={busy} onClick={() => void saveVersion()}>
                  <CloudUpload size={14} aria-hidden="true" /> {link && linkedName ? 'Save new version' : 'Save to server'}
                </button>
                {link && linkedName && (
                  <button type="button" disabled={busy} onClick={() => void saveAsNew()}>Save as new project</button>
                )}
              </div>
            </section>

            <section className="drawer-section">
              <h3>Speaker library</h3>
              <div className="actions">
                <button type="button" disabled={busy} onClick={() => void pushLibrary()}><Upload size={14} aria-hidden="true" /> Save library to server</button>
                <button type="button" disabled={busy} onClick={() => void pullLibrary()}><Download size={14} aria-hidden="true" /> Load library from server</button>
              </div>
            </section>

            {message?.text && <p className={message.bad ? 'error' : 'hint'} role="status">{message.text}</p>}

            <section className="drawer-section">
              <h3>Projects ({projects.length})</h3>
              {projects.length === 0 && <p className="hint">Nothing saved yet.</p>}
              <ul className="remote-list">
                {projects.map((p) => (
                  <li key={p.id} className={link?.id === p.id ? 'current' : ''}>
                    <div className="remote-row">
                      <div>
                        <strong>{p.name}</strong>
                        <span className="hint"> · {p.latestVersion} version{p.latestVersion === 1 ? '' : 's'} · {when(p.updatedAt)}</span>
                      </div>
                      <div className="actions tight">
                        <button type="button" disabled={busy} onClick={() => void open(p.id)}><FolderOpen size={14} aria-hidden="true" /> Open</button>
                        <button type="button" disabled={busy} aria-expanded={openVersions === p.id} onClick={() => void showVersions(p.id)}>
                          <History size={14} aria-hidden="true" /> Runs
                        </button>
                        {confirmDelete === p.id ? (
                          <>
                            <button type="button" className="danger" disabled={busy} onClick={() => void remove(p.id)}>Delete for good</button>
                            <button type="button" className="ghost" onClick={() => setConfirmDelete(null)}>Keep</button>
                          </>
                        ) : (
                          <button type="button" className="icon" aria-label={`Delete ${p.name}`} onClick={() => setConfirmDelete(p.id)}><Trash2 size={14} /></button>
                        )}
                      </div>
                    </div>
                    {openVersions === p.id && (
                      <ol className="versions">
                        {versions.map((v) => (
                          <li key={v.version}>
                            <div className="remote-row">
                              <div>
                                <strong>v{v.version}</strong> <span className="hint">{when(v.savedAt)}</span>
                                {v.note && <div className="note">{v.note}</div>}
                              </div>
                              <button type="button" disabled={busy} onClick={() => void open(p.id, v.version)}>Open</button>
                            </div>
                            {v.summary && <SummaryLine s={v.summary} />}
                          </li>
                        ))}
                      </ol>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </aside>
    </div>
  )
}

function SummaryLine({ s }: { s: SimulationSummary }) {
  return (
    <div className="summary">
      <span>{s.speakers} speakers · {s.temperatureC} °C · RT60 {s.rt60SabineS} s · order {s.reflectionOrder}</span>
      {s.spreadDb !== null && <span> · spread {s.spreadDb} dB</span>}
      {s.delays.length > 0 && <span> · delays {s.delays.map((d) => `${d.name} ${d.delayMs} ms`).join(', ')}</span>}
      {s.listeners.length > 0 && (
        <ul>
          {s.listeners.map((l) => (
            <li key={l.name}>
              {l.localisation && <span className="swatch" style={{ background: rgb(LOCALISATION_COLOURS[l.localisation]) }} title={LOCALISATION_LABELS[l.localisation]} />}
              {l.name}: {l.totalDb ?? '—'} dB
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
