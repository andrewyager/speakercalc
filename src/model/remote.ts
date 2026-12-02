/** Client for the project server (server/api.mjs). */
import type { SimulationSummary } from './summary'
import type { Project, SpeakerModel } from './types'

export interface RemoteMeta {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  latestVersion: number
}

export interface RemoteVersionInfo {
  version: number
  savedAt: string
  name: string
  note: string
  summary: SimulationSummary | null
}

export interface RemoteVersion extends RemoteVersionInfo {
  project: unknown
}

/** Which server project (and version) the open project came from. */
export interface RemoteLink {
  id: string
  version: number
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  } catch {
    throw new Error('Cannot reach the server.')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) throw new Error(body?.error ?? `Server said ${res.status}.`)
  return body as T
}

export const remote = {
  async available(): Promise<boolean> {
    try {
      return (await call<{ ok: boolean }>('/health')).ok
    } catch {
      return false
    }
  },
  list: () => call<RemoteMeta[]>('/projects'),
  create: (name: string, project: Project, summary: SimulationSummary, note = '') =>
    call<{ meta: RemoteMeta; version: RemoteVersion }>('/projects', { method: 'POST', body: JSON.stringify({ name, note, project, summary }) }),
  save: (id: string, name: string, project: Project, summary: SimulationSummary, note = '') =>
    call<{ meta: RemoteMeta; version: RemoteVersion }>(`/projects/${id}`, { method: 'PUT', body: JSON.stringify({ name, note, project, summary }) }),
  versions: (id: string) => call<{ meta: RemoteMeta; versions: RemoteVersionInfo[] }>(`/projects/${id}/versions`),
  get: (id: string, version?: number) =>
    call<{ meta: RemoteMeta; version: RemoteVersion }>(version ? `/projects/${id}/versions/${version}` : `/projects/${id}`),
  remove: (id: string) => call<{ deleted: string }>(`/projects/${id}`, { method: 'DELETE' }),
  getLibrary: () => call<{ savedAt: string; speakers: unknown[] } | null>('/library'),
  saveLibrary: (speakers: SpeakerModel[]) => call<{ savedAt: string }>('/library', { method: 'PUT', body: JSON.stringify({ speakers }) }),
}
