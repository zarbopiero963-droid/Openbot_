import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, expect, it } from 'vitest'
// @ts-expect-error plain script without types
import { scan, scanText } from '../../scripts/security/scan-secrets.mjs'

let dir: string
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'b06-scan-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

it.each([
  ['4casters', `x4ck_ABCDEFGH_${'k'.repeat(43)}`],
  ['Telegram', `/bot123456789:AA${'b'.repeat(33)}/`],
  ['address', 'https://h.invalid/x?page=1&api_token=abcdefghijkl'],
  ['placeholder', 'token-not-real'],
  ['private key', `-----BEGIN RSA PRIVATE KEY-----\n${'A'.repeat(64)}`],
  ['JWT', `eyJ${'a'.repeat(12)}.eyJ${'b'.repeat(12)}.${'c'.repeat(12)}`],
  ['Bearer', `Bearer ${'z'.repeat(30)}`]
])('T-B06-10: finds %s', (_kind, text) => {
  expect(scanText(`before ${text} after`)).toHaveLength(1)
})

it('T-B06-10: names that must not be distributed, nested folders, masked text', () => {
  mkdirSync(join(dir, 'resources'))
  writeFileSync(join(dir, 'resources', 'futodds_token.enc'), 'x')
  writeFileSync(join(dir, '.env'), 'x')
  writeFileSync(join(dir, 'a.log'), 'GET https://h.invalid/x?api_token=***MASKED*** Bearer=***MASKED*** 4ck_ABCDEFGH_***MASKED***')
  expect(scan([dir])).toMatchObject({ files: 3, found: [expect.anything(), expect.anything()] })
})
