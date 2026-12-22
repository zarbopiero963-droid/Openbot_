import { mkdtempSync, readdirSync, rmSync, statSync, truncateSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { deleteAllRecordings, MAX_RECORDING_AGE_MS, MAX_RECORDING_FILES, removeOldRecordings, saveRecording } from '../../src/browser/recordingFiles'
import type { DiagnosticSessionReport } from '../../src/types/index'

let root: string
let directory: string
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'g03-')); directory = join(root, 'diagnostics') })
afterEach(() => { rmSync(root, { recursive: true, force: true }) })
const NOW = 1_800_000_000_000
const report = (label?: string) => ({ format: 'openbot-network-recording', version: 1, house: 'ex96', label, entries: [] }) as unknown as DiagnosticSessionReport

it('saves with a safe name, readable only by the user', () => {
  const path = saveRecording(directory, report('../../é x/y'), NOW)
  expect(readdirSync(directory)).toEqual([expect.stringMatching(/^network-ex96-[\w-]*-1800000000000\.json$/)])
  if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o600)
  expect(() => saveRecording(directory, report('../../é x/y'), NOW)).toThrow('EEXIST')
})

it('keeps the 10 newest and deletes the others, not the files of others', () => {
  for (let i = 0; i < MAX_RECORDING_FILES + 3; i++) saveRecording(directory, report(), NOW + i)
  expect(readdirSync(directory)).toHaveLength(MAX_RECORDING_FILES)
  writeFileSync(join(directory, 'notes.json'), '')
  writeFileSync(join(directory, `betfair-diagnostic-old-${NOW}.json`), '')
  removeOldRecordings(directory, NOW + 20)
  const files = readdirSync(directory).filter((name) => name.startsWith('network-')).sort()
  expect(files).toHaveLength(MAX_RECORDING_FILES)
  expect(files[0]).toContain(String(NOW + 3))
  expect(readdirSync(directory)).toHaveLength(MAX_RECORDING_FILES + 2)
})

it('deletes after 14 days', () => {
  saveRecording(directory, report(), NOW)
  expect(removeOldRecordings(directory, NOW + MAX_RECORDING_AGE_MS)).toBe(0)
  expect(removeOldRecordings(directory, NOW + MAX_RECORDING_AGE_MS + 1)).toBe(1)
})

it('total size: the newest always stays', () => {
  const [a, b, c] = [0, 1, 2].map((i) => saveRecording(directory, report(), NOW + i))
  for (const path of [a, b, c]) truncateSync(path, 60_000_000)
  expect(removeOldRecordings(directory, NOW + 3)).toBe(2)
  truncateSync(c, 120_000_000)
  expect(removeOldRecordings(directory, NOW + 3)).toBe(0)
})

it('the user deletes all of them, the earlier ones included; a missing folder is not an error', () => {
  expect(deleteAllRecordings(directory)).toBe(0)
  expect(removeOldRecordings(directory)).toBe(0)
  saveRecording(directory, report(), NOW)
  writeFileSync(join(directory, `betfair-diagnostic-old-${NOW}.json`), '')
  writeFileSync(join(directory, 'notes.json'), '')
  expect(deleteAllRecordings(directory)).toBe(2)
  expect(readdirSync(directory)).toEqual(['notes.json'])
})
