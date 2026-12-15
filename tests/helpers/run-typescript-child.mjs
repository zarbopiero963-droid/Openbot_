import { createServer } from 'vite'
import { resolve } from 'node:path'

const args = process.argv.slice(2)
const entryIndex = args.findLastIndex((value) => value.endsWith('.ts'))
if (entryIndex < 0) throw new Error('Expected a TypeScript entry file')
const entry = resolve(args[entryIndex])
const scriptArgs = args.slice(entryIndex + 1)

// Preserve the child script's CLI contract, including deliberate process.exit
// calls used by crash-injection scenarios.
process.argv = [process.argv[0], entry, ...scriptArgs]

const server = await createServer({
  configFile: resolve('vitest.config.ts'),
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error'
})

try {
  await server.ssrLoadModule(entry)
} finally {
  await server.close()
}
