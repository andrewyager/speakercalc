// Project storage on disk: plain JSON files, no database.
//
//   <dir>/projects/<id>/meta.json   { id, name, createdAt, updatedAt, latestVersion }
//   <dir>/projects/<id>/v<n>.json   { version, savedAt, name, note, project, summary }
//   <dir>/library.json              { savedAt, speakers }
//
// Every save adds a version, so earlier simulations can be reopened.
// Writes go to a temporary file first and are renamed into place.
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Ids are generated here, but checked anyway so a request cannot reach outside the folder. */
export const ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,63}$/

/**
 * @typedef {{ id: string, name: string, createdAt: string, updatedAt: string, latestVersion: number }} ProjectMeta
 * @typedef {{ version: number, savedAt: string, name: string, note: string, project: unknown, summary: unknown }} ProjectVersion
 * @typedef {{ name: string, note?: string, project: unknown, summary?: unknown }} SaveInput
 */

/** @param {string} path @param {unknown} value */
async function writeJson(path, value) {
  const tmp = `${path}.${randomUUID()}.tmp`
  await writeFile(tmp, JSON.stringify(value, null, 2))
  await rename(tmp, path)
}

/** @param {string} path @returns {Promise<any>} */
async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'))
}

/** @param {unknown} e */
const notFound = (e) => /** @type {NodeJS.ErrnoException} */ (e)?.code === 'ENOENT'

/** @param {string} dir */
export function createStore(dir) {
  const projectsDir = join(dir, 'projects')
  /** @param {string} id */
  const projectDir = (id) => {
    if (!ID_PATTERN.test(id)) throw Object.assign(new Error('Bad project id'), { status: 400 })
    return join(projectsDir, id)
  }

  return {
    /** @returns {Promise<ProjectMeta[]>} newest first */
    async listProjects() {
      await mkdir(projectsDir, { recursive: true })
      const ids = await readdir(projectsDir)
      /** @type {ProjectMeta[]} */
      const metas = []
      for (const id of ids) {
        if (!ID_PATTERN.test(id)) continue
        try {
          metas.push(await readJson(join(projectsDir, id, 'meta.json')))
        } catch {
          // A half-written or foreign folder: skip it.
        }
      }
      return metas.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    },

    /** @param {SaveInput} input @returns {Promise<{ meta: ProjectMeta, version: ProjectVersion }>} */
    async createProject(input) {
      const id = randomUUID().replace(/-/g, '').slice(0, 12)
      const now = new Date().toISOString()
      await mkdir(projectDir(id), { recursive: true })
      /** @type {ProjectMeta} */
      const meta = { id, name: input.name, createdAt: now, updatedAt: now, latestVersion: 0 }
      await writeJson(join(projectDir(id), 'meta.json'), meta)
      return this.saveVersion(id, input)
    },

    /** @param {string} id @param {SaveInput} input @returns {Promise<{ meta: ProjectMeta, version: ProjectVersion }>} */
    async saveVersion(id, input) {
      const metaPath = join(projectDir(id), 'meta.json')
      /** @type {ProjectMeta} */
      let meta
      try {
        meta = await readJson(metaPath)
      } catch (e) {
        if (notFound(e)) throw Object.assign(new Error('No such project'), { status: 404 })
        throw e
      }
      const now = new Date().toISOString()
      /** @type {ProjectVersion} */
      const version = {
        version: meta.latestVersion + 1,
        savedAt: now,
        name: input.name,
        note: input.note ?? '',
        project: input.project,
        summary: input.summary ?? null,
      }
      await writeJson(join(projectDir(id), `v${version.version}.json`), version)
      meta = { ...meta, name: input.name, updatedAt: now, latestVersion: version.version }
      await writeJson(metaPath, meta)
      return { meta, version }
    },

    /** @param {string} id @param {number} [n] latest when omitted */
    async getVersion(id, n) {
      try {
        /** @type {ProjectMeta} */
        const meta = await readJson(join(projectDir(id), 'meta.json'))
        /** @type {ProjectVersion} */
        const version = await readJson(join(projectDir(id), `v${n ?? meta.latestVersion}.json`))
        return { meta, version }
      } catch (e) {
        if (notFound(e)) throw Object.assign(new Error('Not found'), { status: 404 })
        throw e
      }
    },

    /** Versions without their project bodies, newest first. @param {string} id */
    async listVersions(id) {
      const { meta } = await this.getVersion(id)
      const out = []
      for (let n = meta.latestVersion; n >= 1; n--) {
        try {
          const v = await readJson(join(projectDir(id), `v${n}.json`))
          out.push({ version: v.version, savedAt: v.savedAt, name: v.name, note: v.note, summary: v.summary })
        } catch {
          // Missing version file: leave a gap rather than fail the list.
        }
      }
      return { meta, versions: out }
    },

    /** @param {string} id */
    async deleteProject(id) {
      await rm(projectDir(id), { recursive: true, force: true })
    },

    async getLibrary() {
      try {
        return await readJson(join(dir, 'library.json'))
      } catch (e) {
        if (notFound(e)) return null
        throw e
      }
    },

    /** @param {unknown[]} speakers */
    async saveLibrary(speakers) {
      await mkdir(dir, { recursive: true })
      const value = { savedAt: new Date().toISOString(), speakers }
      await writeJson(join(dir, 'library.json'), value)
      return value
    },
  }
}
