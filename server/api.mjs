// The /api routes, as a Node (connect-style) handler. Used inside the Vite
// dev server and by server/index.mjs in production.
//
//   GET    /api/health
//   GET    /api/projects                     list (newest first)
//   POST   /api/projects                     create  { name, note?, project, summary? }
//   GET    /api/projects/:id                 latest version
//   PUT    /api/projects/:id                 save a new version
//   DELETE /api/projects/:id
//   GET    /api/projects/:id/versions        version list with summaries
//   GET    /api/projects/:id/versions/:n     one version
//   GET    /api/library                      shared speaker library (null if none)
//   PUT    /api/library                      { speakers: [...] }
import { createStore } from './store.mjs'

/** Largest request body accepted, bytes. */
export const MAX_BODY_BYTES = 5 * 1024 * 1024

/**
 * @typedef {import('node:http').IncomingMessage} Req
 * @typedef {import('node:http').ServerResponse} Res
 */

/** @param {Res} res @param {number} status @param {unknown} body */
function send(res, status, body) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

/** @param {Req} req @returns {Promise<any>} */
function readBody(req) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = []
    let size = 0
    req.on('data', (/** @type {Buffer} */ c) => {
      size += c.length
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request too large'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {})
      } catch {
        reject(Object.assign(new Error('Body is not valid JSON'), { status: 400 }))
      }
    })
    req.on('error', reject)
  })
}

/** Light check that a save looks like a Speaker Planner project. @param {any} body */
function checkSave(body) {
  const fail = (/** @type {string} */ msg) => Object.assign(new Error(msg), { status: 400 })
  if (typeof body !== 'object' || body === null) throw fail('Expected a JSON object.')
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 200) throw fail('name must be 1 to 200 characters.')
  if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 2000)) throw fail('note must be text up to 2000 characters.')
  const p = body.project
  if (typeof p !== 'object' || p === null || typeof p.room !== 'object' || !Array.isArray(p.speakers)) {
    throw fail('project must be a Speaker Planner project (with room and speakers).')
  }
  return { name: body.name.trim(), note: body.note, project: p, summary: body.summary ?? null }
}

/** @param {string} dataDir */
export function createApiHandler(dataDir) {
  const store = createStore(dataDir)

  /** @param {Req} req @param {Res} res @param {() => void} [next] */
  return async function api(req, res, next) {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith('/api/')) {
      if (next) next()
      else send(res, 404, { error: 'Not found' })
      return
    }
    const parts = url.pathname.split('/').filter(Boolean).slice(1) // after "api"
    const method = req.method ?? 'GET'
    try {
      if (parts[0] === 'health' && method === 'GET') return send(res, 200, { ok: true })

      if (parts[0] === 'library') {
        if (parts.length === 1 && method === 'GET') return send(res, 200, await store.getLibrary())
        if (parts.length === 1 && method === 'PUT') {
          const body = await readBody(req)
          if (!Array.isArray(body?.speakers)) return send(res, 400, { error: 'Expected { speakers: [...] }.' })
          return send(res, 200, await store.saveLibrary(body.speakers))
        }
      }

      if (parts[0] === 'projects') {
        const [, id, sub, n] = parts
        if (!id && method === 'GET') return send(res, 200, await store.listProjects())
        if (!id && method === 'POST') return send(res, 201, await store.createProject(checkSave(await readBody(req))))
        if (id && !sub && method === 'GET') return send(res, 200, await store.getVersion(id))
        if (id && !sub && method === 'PUT') return send(res, 200, await store.saveVersion(id, checkSave(await readBody(req))))
        if (id && !sub && method === 'DELETE') {
          await store.deleteProject(id)
          return send(res, 200, { deleted: id })
        }
        if (id && sub === 'versions' && !n && method === 'GET') return send(res, 200, await store.listVersions(id))
        if (id && sub === 'versions' && n && method === 'GET') {
          const v = Number(n)
          if (!Number.isInteger(v) || v < 1) return send(res, 400, { error: 'Version must be a whole number from 1.' })
          return send(res, 200, await store.getVersion(id, v))
        }
      }
      send(res, 404, { error: `No route for ${method} ${url.pathname}` })
    } catch (e) {
      const err = /** @type {Error & { status?: number }} */ (e)
      send(res, err.status ?? 500, { error: err.status ? err.message : 'Server error' })
      if (!err.status) console.error(err)
    }
  }
}
