import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { readServerConfig } from './server/config.js'

export const getApiProxyTarget = (env: NodeJS.ProcessEnv = process.env): string => {
  const { host, port } = readServerConfig(env)
  const targetHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  return `http://${targetHost}:${port}`
}

const apiProxyTarget = getApiProxyTarget()

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': apiProxyTarget,
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Coverage instrumentation and parallel jsdom workers can push long click flows past Vitest's 5s default.
    testTimeout: 10_000,
    globals: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
    },
  },
})
