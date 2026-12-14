import { defineConfig } from 'tsdown'

export default defineConfig([
  {
    entry: ['src/index.ts'],
    platform: 'browser',
    dts: { tsc: { build: true } },
  },
  {
    entry: ['src/cli.ts'],
    dts: { tsc: { build: true } },
  },
])
