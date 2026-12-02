import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { createApiHandler } from './server/api.mjs'

/** Serves the project API at /api inside the dev server, so `npm run dev` is all you need. */
function apiPlugin(): Plugin {
  return {
    name: 'speaker-planner-api',
    configureServer(server) {
      const dataDir = resolve(process.env.DATA_DIR ?? 'server-data')
      server.middlewares.use(createApiHandler(dataDir))
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), apiPlugin()],
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.mjs'],
  },
})
