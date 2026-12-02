import { createServer } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApiHandler } from './api.mjs'

/** @type {string} */
let dir
/** @type {import('node:http').Server} */
let server
/** @type {string} */
let base

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'speaker-planner-'))
  server = createServer(createApiHandler(dir))
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)))
  const addr = /** @type {import('node:net').AddressInfo} */ (server.address())
  base = `http://127.0.0.1:${addr.port}/api`
})

afterAll(async () => {
  await new Promise((r) => server.close(() => r(undefined)))
  await rm(dir, { recursive: true, force: true })
})

/** @param {string} path @param {RequestInit} [init] @returns {Promise<{ status: number, body: any }>} */
const call = async (path, init) => {
  const r = await fetch(base + path, { ...init, headers: { 'Content-Type': 'application/json' } })
  return { status: r.status, body: await r.json() }
}
const project = { version: 1, name: 'Town hall', room: { widthM: 20 }, speakers: [], listeners: [] }

describe('project API', () => {
  it('says it is alive', async () => {
    expect((await call('/health')).body).toEqual({ ok: true })
  })

  it('creates a project, saves versions with summaries, and lists them newest first', async () => {
    const created = await call('/projects', { method: 'POST', body: JSON.stringify({ name: 'Town hall', project, summary: { run: 1 } }) })
    expect(created.status).toBe(201)
    const id = created.body.meta.id
    expect(created.body.version.version).toBe(1)

    const saved = await call(`/projects/${id}`, { method: 'PUT', body: JSON.stringify({ name: 'Town hall B', note: 'moved delay', project, summary: { run: 2 } }) })
    expect(saved.body.version.version).toBe(2)
    expect(saved.body.meta.name).toBe('Town hall B')

    const versions = await call(`/projects/${id}/versions`)
    expect(versions.body.versions.map((/** @type {any} */ v) => v.summary.run)).toEqual([2, 1])
    expect(versions.body.versions[0].note).toBe('moved delay')
    expect(versions.body.versions[0].project).toBeUndefined()

    const v1 = await call(`/projects/${id}/versions/1`)
    expect(v1.body.version.project).toEqual(project)
    expect((await call(`/projects/${id}`)).body.version.version).toBe(2)

    const list = await call('/projects')
    expect(list.body[0].id).toBe(id)
  })

  it('rejects things that are not projects, with a reason', async () => {
    const r = await call('/projects', { method: 'POST', body: JSON.stringify({ name: 'x', project: { nope: 1 } }) })
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/room and speakers/)
    expect((await call('/projects', { method: 'POST', body: '{bad' })).status).toBe(400)
  })

  it('refuses ids that could reach outside the data folder', async () => {
    expect((await call('/projects/..%2F..%2Fetc')).status).toBe(400)
    expect((await call('/projects/UPPER')).status).toBe(400)
  })

  it('404s a missing project and deletes one', async () => {
    expect((await call('/projects/doesnotexist')).status).toBe(404)
    const id = (await call('/projects', { method: 'POST', body: JSON.stringify({ name: 'Temp', project }) })).body.meta.id
    expect((await call(`/projects/${id}`, { method: 'DELETE' })).status).toBe(200)
    expect((await call(`/projects/${id}`)).status).toBe(404)
  })

  it('stores a shared speaker library', async () => {
    expect((await call('/library')).body).toBeNull()
    await call('/library', { method: 'PUT', body: JSON.stringify({ speakers: [{ id: 'a' }] }) })
    expect((await call('/library')).body.speakers).toEqual([{ id: 'a' }])
    expect((await call('/library', { method: 'PUT', body: JSON.stringify({ nope: 1 }) })).status).toBe(400)
  })
})
