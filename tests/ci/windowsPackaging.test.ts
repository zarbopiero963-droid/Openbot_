// RC-R03 (#90), FU-CI-NSIS: static checks on the Windows packaging and on the required CI workflows.
// Root cause of the 0xC0000005 crash (diagnostic run 50876426736, WER dumps): the NSIS template
// multiUser.nsh of electron-builder < 26.12.0 reads `*$2(&w${NSIS_MAX_STRLEN} .s)` (16 KiB) from the
// short string returned by SHGetKnownFolderPath; System.dll faults at +0x1581 when that string lies
// within 16 KiB of the end of a committed heap region. Fixed upstream in 26.12.0 (bounded lstrcpynW).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const ROOT = resolve(__dirname, '..', '..')
const read = (p: string): string => readFileSync(resolve(ROOT, p), 'utf8').replace(/\r\n/g, '\n')

/** Text of one job of a workflow: from `  <job>:` to the next top-level job key. */
function jobBlock(workflow: string, job: string): string {
  const lines = workflow.split('\n')
  const start = lines.findIndex((l) => l === `  ${job}:`)
  if (start < 0) throw new Error(`job ${job} not found`)
  const end = lines.findIndex((l, i) => i > start && /^ {2}\S/.test(l))
  return lines.slice(start, end < 0 ? undefined : end).join('\n')
}

/** Body of the `run:` script of the step with the given name. */
function stepRun(block: string, name: string): string {
  const lines = block.split('\n')
  const start = lines.findIndex((l) => l.trim() === `- name: ${name}`)
  if (start < 0) throw new Error(`step ${name} not found`)
  const end = lines.findIndex((l, i) => i > start && /^ {6}- /.test(l))
  return lines.slice(start, end < 0 ? undefined : end).join('\n')
}

const stepNames = (block: string): string[] =>
  [...block.matchAll(/^ {6}- name: (.+)$/gm)].map((m) => m[1].trim())

const semver = (v: string): [number, number, number] => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v)
  if (!m) throw new Error(`not an exact version: ${v}`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}
const atLeast = (v: [number, number, number], min: [number, number, number]): boolean =>
  v[0] !== min[0] ? v[0] > min[0] : v[1] !== min[1] ? v[1] > min[1] : v[2] >= min[2]

describe('RC-R03 — Windows packaging uses an electron-builder with the NSIS per-user path fix', () => {
  it('package:windows pins an exact electron-builder version >= 26.12.0 (bounded copy of the known-folder path)', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> }
    const m = /npx --yes electron-builder@(\S+) --win nsis portable --x64 --publish never$/.exec(pkg.scripts['package:windows'])
    expect(m, 'package:windows must call a pinned electron-builder').not.toBeNull()
    const version = semver(m![1])
    expect(atLeast(version, [26, 12, 0])).toBe(true)
  })

  it('the Linux packaging pin is unchanged by this card (no unrelated toolchain change)', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> }
    expect(pkg.scripts['package:linux']).toBe('npm run build && npx --yes electron-builder@26.0.12 --linux deb AppImage --publish never')
  })
})

describe('RC-R03 — T-R03-04: no automatic retry in the required workflows', () => {
  for (const file of ['.github/workflows/windows-packages.yml', '.github/workflows/linux-packages.yml']) {
    it(`${file}: no continue-on-error, no retry action, no re-run loop`, () => {
      const wf = read(file)
      expect(wf).not.toMatch(/continue-on-error/i)
      expect(wf).not.toMatch(/uses:\s*\S*retry/i)
      expect(wf).not.toMatch(/max_attempts|retry_on|Retry-?Command/i)
    })
  }
})

describe('RC-R03 — T-R03-03: windows-install-smoke keeps the same steps and assertions', () => {
  const block = jobBlock(read('.github/workflows/windows-packages.yml'), 'windows-install-smoke')

  it('same steps, same order', () => {
    expect(stepNames(block)).toEqual([
      'Build 0.1.0 installer and portable candidate',
      'Build 0.1.1 upgrade candidate',
      'Install 0.1.0 and upgrade to 0.1.1',
      'Launch installed app and verify graceful shutdown',
      'Verify single-instance lock for installed app',
      'Launch portable app and verify graceful shutdown',
      'RC-B06 credentials in the installed app (Windows protection)',
      'RC-B06 no secret in the installed app, in the portable app and in the logs (T-B06-03, T-B06-10)',
      'Uninstall OpenBot and verify removal'
    ])
  })

  it('install/upgrade: one silent run per installer, every non-zero exit fails the job', () => {
    const step = stepRun(block, 'Install 0.1.0 and upgrade to 0.1.1')
    expect(step.match(/Start-Process/g)).toHaveLength(2)
    expect(step).toContain(`$first = Start-Process -FilePath $oldInstaller -ArgumentList @('/S', "/D=$installDir") -Wait -PassThru`)
    expect(step).toContain('if ($first.ExitCode -ne 0) { throw "0.1.0 installer failed: $($first.ExitCode)" }')
    expect(step).toContain('if ($upgrade.ExitCode -ne 0) { throw "0.1.1 upgrade failed: $($upgrade.ExitCode)" }')
    expect(step).toContain(`throw 'Installed OpenBot.exe missing after 0.1.0 install'`)
    expect(step).toContain(`throw 'OpenBot.exe missing after upgrade'`)
    expect(step).not.toMatch(/\b(for|foreach|while|do)\b\s*[({]/i)
  })

  it('uninstall: the uninstaller result and the removal are still verified', () => {
    const step = stepRun(block, 'Uninstall OpenBot and verify removal')
    expect(step).toContain('if ($result.ExitCode -ne 0) { throw "Uninstaller failed: $($result.ExitCode)" }')
    expect(step).toContain(`throw 'OpenBot.exe remains after uninstall'`)
    expect(step).toContain(`throw 'Uninstaller remains after uninstall'`)
  })
})

describe('RC-R03 — the diagnostic workflow is manual only and never a gate', () => {
  const wf = read('.github/workflows/windows-nsis-diagnostics.yml')
  const on = wf.slice(wf.indexOf('\non:\n'), wf.indexOf('\npermissions:'))

  it('triggered only by workflow_dispatch', () => {
    expect(on).toContain('workflow_dispatch:')
    expect(on).not.toMatch(/^\s{2}(push|pull_request|pull_request_target|schedule|workflow_run):/m)
  })

  it('records every attempt without retrying, with read-only permissions', () => {
    expect(wf).toContain('permissions:\n  contents: read')
    expect(wf).not.toMatch(/continue-on-error/i)
    const script = read('scripts/ci/nsis-diagnostics.ps1')
    expect(script).toContain('It never retries a failed step')
    expect(script).toMatch(/Start-Process -FilePath \$file -ArgumentList \$arguments -Wait -PassThru/)
  })
})
