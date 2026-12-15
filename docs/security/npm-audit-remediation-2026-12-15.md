# npm dependency security remediation — 2026-12-15

## Baseline

The PR #6 candidate had 17 npm audit findings: 2 critical, 13 high, 2 moderate.

## Remediation

Direct dependencies upgraded:
- Electron 34.x → 45.7.0 (desktop runtime bundled in the product).
- Puppeteer Core 24.x → 26.2.0 (production browser automation).
- Vitest 3.x → 5.1.2 (test runner and worker pool).

Compatible transitive dependency updates were resolved into the lockfile, including Vite 6.4.6 and fixed versions of the affected proxy, archive, websocket, source-map and IP address packages.

Puppeteer 26 removed the `clickCount` option from `Page.click`. Credential input clearing was migrated to `page.locator(selector).fill('')`, preserving the existing delayed typing behavior that follows it.

## Local Agent37 validation

On the security branch, Node 24.24.0 / npm 11.21.3:
- `npm run typecheck`: PASS.
- `npm test -- --reporter=dot`: 270/270 PASS across 38 files.
- `npm audit`: 0 vulnerabilities (0 info, 0 low, 0 moderate, 0 high, 0 critical).
- `git diff --check`: PASS.
- Installed dependency tree confirms Electron 45.7.0, Puppeteer Core 26.2.0, Vitest 5.1.2, Vite 6.4.6, @vitest/mocker 5.1.2.

The checked-in lockfile must be generated and validated by the Node 22/npm version used in GitHub Actions before the security gate is closed. Linux and Windows packaging/install-smoke workflows must also pass on the final commit.

## Safety and scope

No `npm audit fix --force` was used. The direct major upgrades were explicit and the Puppeteer API type errors were corrected rather than suppressed. No live exchange orders were sent. SIM/mock only; LIVE OFF.

## Status

Dependency audit and Node 22 lockfile validation pass. Merge remains blocked until both Linux and Windows package/install-smoke workflows complete successfully on the final candidate commit.
