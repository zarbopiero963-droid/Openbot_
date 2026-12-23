// RC-G04: catalogue of the addresses seen in a network recording of OpenBot (RC-G03). Offline: it only reads the file.
//   node scripts/discovery/catalog.mjs recording.json            the catalogue, names and kinds only
//   node scripts/discovery/catalog.mjs recording.json --texts    the free texts to read before sharing the recording
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const [file, option] = process.argv.slice(2)
if (!file || (option !== undefined && option !== '--texts')) {
  console.error('Uso: node scripts/discovery/catalog.mjs <gravação.json> [--texts]')
  process.exit(2)
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const { outputFiles } = await build({
  entryPoints: [resolve(root, 'src/schema/catalog.ts')], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'error', tsconfig: resolve(root, 'tsconfig.node.json')
})
const { catalogOf, textsToReview } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`)
const report = JSON.parse(readFileSync(file, 'utf8'))
if (report?.format !== 'openbot-network-recording' || report.version !== 1 || !Array.isArray(report.entries)) {
  console.error('O arquivo não é uma gravação de rede do OpenBot')
  process.exit(2)
}
console.log(JSON.stringify(option === '--texts' ? textsToReview(report) : catalogOf(report), null, 2))
