# AGENTS.md — OpenBot repository governance

This file is the mandatory operating contract for every AI agent, automation, and contributor working in this repository. It supplements the approved project roadmap and issue records; it does not authorize changes to them.

## 1. Authority, scope, and immutable decisions

- Treat the requirements, roadmap, architecture, provider classifications, security policy, and decisions explicitly approved by Piero as immutable.
- Work only on the scope of the currently selected and approved PR card. Do not silently expand scope, change contracts, reorder the roadmap, remove requirements, or substitute a different design.
- If a requirement is ambiguous, contradictory, technically unsafe, incompatible with a provider, or blocked by external constraints, stop the affected work, document the evidence and impact, and request a decision. Do not reinterpret approval as permission to change the plan.
- Autonomy covers implementation details strictly necessary to meet the approved scope, defect fixes, tests, and documentation. It does not cover new providers, new services, paid dependencies, upgrades, permissions, credentials, live operations, or architectural changes without explicit approval.
- Never overwrite or replace the project wholesale. Preserve existing user data, databases, configuration, provider behavior, packaging, and working features unless a scoped and reviewed change explicitly requires otherwise.

## 2. One work PR at a time

- There may be only one active implementation/work PR at a time. Do not open parallel PRs or begin implementation on another branch while the current PR is being completed.
- Select the next already-approved card from the master roadmap. Do not invent new roadmap items or change the approved order.
- For each PR: inspect the current code and relevant provider documentation; establish a baseline; implement only the approved scope; add focused regression tests; run the full relevant suite; inspect the diff and logs; resolve review comments; verify all required CI jobs; then merge only when every required gate is PASS.
- If any test, CI job, review, packaging check, installation test, or required certification fails or is incomplete, keep the same PR open, diagnose and correct it within scope, and repeat the relevant checks. Do not move to the next PR.
- After merge, verify the exact merge commit on `main`, all required post-merge workflows, and repository state before starting another PR.
- Do not merge on the basis of a green PR workflow alone if required post-merge checks are still running or have failed.

## 3. Provider integration families

Every provider must be classified from evidence before implementation. Do not infer the integration method from a provider's name, shared platform, or similarity to another bookmaker.

### 3.1 Official REST/API family

Use the provider's documented API and its supported authentication model. Verify the applicable API version, terms, scopes, rate limits, authentication/refresh behavior, account identity, and supported capabilities. Implement and test the provider-specific lifecycle, including market data, order submission, lookup, cancellation, partial fills, fees, settlement, history, and reconciliation where the provider supports them.

### 3.2 Authenticated browser session and internal website API family

Where a provider does not expose an official API, the approved approach may use a user-authenticated browser session and the site's own internal endpoints, but only where permitted by applicable law, provider terms, and service controls. Preserve the user's authenticated session; do not invent endpoints or perform indiscriminate scraping.

- User login and any required MFA/challenge must be performed manually by the user.
- Never bypass CAPTCHA, MFA, geographic restrictions, device checks, rate limits, anti-abuse controls, or other provider safeguards.
- Do not extract, request, or expose passwords, session cookies, API tokens, or other secrets in chat, issues, commits, fixtures, screenshots, or logs.
- Stop and mark the capability BLOCKED if access requires bypassing a control or lacks valid user authorization.

Do not conflate this family with official REST integrations. Keep provider-specific differences explicit and documented.

## 4. Shared order and execution contracts

- Reuse the approved common contracts and existing implementation patterns for PENDING/UNKNOWN, stable client references, idempotency, partial/matched quantities, cancellation, recovery, reconciliation, and audit history.
- Do not promote an uncertain order to ACCEPTED or REJECTED without authoritative provider evidence.
- Never blindly retry an order after a timeout, lost response, crash, or ambiguous provider result. Perform a safe read-only lookup and reconciliation first. If the provider cannot resolve the outcome, retain the uncertain state and fail closed.
- Do not treat an empty or stubbed provider response as proof that no order exists. A provider capability is not implemented merely because an interface method exists.
- Do not flatten provider-specific order semantics into a false common denominator. Preserve differences in identifiers, precision, order types, partial fills, cancellation, fees, and settlement.
- Do not change shared contracts, idempotency keys, storage schemas, or order-state transitions beyond the approved PR scope.

## 5. SIM, sandbox, real read-only, and LIVE safety

Always distinguish these evidence levels in code, tests, PR descriptions, issues, and reports:

1. Unit tests and deterministic mocks.
2. Local SIM/paper execution.
3. Official provider sandbox/test environment.
4. Authenticated real-provider read-only access.
5. Mutative real-provider operations.

A result at one level must never be described as proof of a higher level. In particular, unit tests and SIM do not certify a real exchange integration.

- LIVE must remain OFF by default and throughout current development/certification work.
- No real-money stake, real order, or mutative live-provider test is authorized by this file.
- No automatic SIM-to-REAL transition or fallback is allowed.
- Use only SIM/mock or an explicitly approved official sandbox for order mutation tests.
- A missing credential, account permission, sandbox, environment, provider feature, or user action must be reported as BLOCKED or NOT EXECUTED, never PASS.
- Fail closed on unknown provider, invalid or expired authentication, incomplete configuration, ambiguous order state, unsupported operation, or safety-check failure.
- Keep kill-switch, account isolation, stake/exposure limits, and mode separation enforced in the execution layer, not only in the UI.

## 6. Credentials, privacy, and operational safety

- Never commit secrets or place them in issues, PR descriptions, test fixtures, artifacts, screenshots, or logs. This includes passwords, cookies, bearer tokens, API keys, wallet secrets, and private connection strings.
- Use the application's approved secret storage and environment configuration. Mask secrets in diagnostics and test output.
- Do not request that the user paste secrets into chat. When manual authentication is required, guide the user to enter credentials directly in the application/browser.
- Do not introduce paid services, paid plans, usage upgrades, cloud resources, or paid dependencies without explicit user approval.
- Do not delete, reset, migrate destructively, or replace user databases, configuration directories, installed application data, or VPS workspaces as a convenience. Back up and verify before any approved data migration.
- Do not weaken TLS, certificate validation, authentication, permission checks, or provider safety controls to make tests pass.

## 7. Updating or importing upstream OpenBot changes

When Piero supplies a newer OpenBot version, ZIP, branch, or commit:

1. Identify the exact source version and commit where available.
2. Preserve the original input and inspect it in an isolated workspace.
3. Compare file manifests and diffs against the current repository; distinguish an exact Git commit diff from a comparison of unrelated snapshots.
4. Import only essential changes compatible with the approved architecture and current PR scope.
5. Preserve existing configuration, databases, packaging, contracts, provider integrations, and user data.
6. Add regression tests for imported behavior and run the relevant complete test/CI matrix.
7. Record what was imported, adapted, omitted, and why. Never replace the repository or copy an upstream snapshot wholesale without explicit approval.

## 8. New provider onboarding

Before implementing a new bookmaker or exchange:

- Audit official documentation, API/authentication model, terms, available account permissions, rate limits, supported markets, and order semantics.
- Inspect the existing repository code and tests; establish what is implemented, stubbed, simulated, or missing.
- Classify the provider as official API or authenticated browser/internal website API, with evidence.
- Use a dedicated approved roadmap card and one isolated PR.
- Test account/configuration isolation, authentication expiry, market/selection mapping, price/precision rules, order lifecycle, partial fills, cancellation, timeouts, idempotency, crash recovery, reconciliation, fees, and settlement as applicable.
- Test on Linux and Windows CI. When required by the approved card, install and run the actual Linux artifact on Agent37; a script-only or unit-test-only result is not an installation certification.
- Report unsupported or unavailable provider capabilities explicitly. Do not mark a provider integrated or certified merely because login, connection, or quote reading works.

## 9. Required validation and review

For each PR, choose checks based on its scope and the approved acceptance criteria. At minimum:

- Establish and record baseline results before changes.
- Run formatting/linting where configured, typecheck, relevant unit/integration tests, and the complete project test suite.
- Run dependency/security audit where configured and inspect new or changed dependency risk.
- Build the required Linux and Windows artifacts; verify artifact presence and expected architecture.
- Run installation, upgrade, launch, graceful shutdown, single-instance, and uninstall smoke tests where the project workflows provide them.
- Inspect the complete diff, changed-file list, test output, and sanitized logs. Check for accidental scope expansion, secrets, destructive behavior, regressions, and false-positive/stubbed tests.
- Review all PR comments and review threads. Resolve actionable issues; do not merge with unresolved required reviews or failing gates.
- Verify PR CI and post-merge CI on the exact commit. If any required job is pending, the gate is not yet PASS.

## 10. Mandatory reporting and issue records

Every completed or attempted PR must have an evidence-based report recorded in the PR and the master Issue #4, including:

- PR number and URL; branch; source/head and merge commit SHAs.
- Approved card and exact scope; files/components changed.
- Decisions and existing contracts followed.
- Baseline and final test results, including test counts and skipped tests.
- Linux and Windows CI jobs, packaging and installation results.
- Agent37 real-artifact result when required.
- Certification level for each provider capability: unit/mock, SIM, official sandbox, real read-only, or mutative.
- Each result marked PASS, FAIL, BLOCKED, or NOT EXECUTED, with reason and evidence.
- Sanitized logs, known limitations, unresolved risks, and post-merge workflow status.

Update Issue #4 so completed work is not still marked pending and unverified work is never marked complete. Keep planned PR cards clearly distinguished from opened PRs and implemented features. Do not create or alter roadmap scope autonomously.

## 11. Stop conditions

Stop the affected operation and report the evidence when:

- The approved scope or architecture would need to change.
- A provider control, law, term, permission, or user authorization is unclear.
- A required credential, sandbox, account permission, platform, or test environment is unavailable.
- An order result is ambiguous and cannot be safely reconciled.
- A test, security check, review, build, install smoke test, or required CI job fails.
- The only apparent solution requires a paid service, a destructive data change, a security downgrade, or LIVE access.

Do not conceal blockers, retry blindly, or claim success without evidence.

## 12. Operational efficiency, context, and quota management

These rules apply to every AI agent, model, automation, and contributor, independent of the model or tool used. They reduce token/quota consumption, redundant work, and waiting time. They never relax sections 1–11: quality, safety, test coverage, CI gates, and review independence are unchanged. Where a rule here appears to conflict with sections 1–11, sections 1–11 prevail.

### 12.1 Context management and persistent checkpoints

- Keep persistent checkpoints on GitHub: the PR (comments and description) and the master Issue #4. Each checkpoint records the current card, branch, head SHA, gate status, open findings, and the next step, so work can resume without reconstructing history.
- On resuming, start from the latest checkpoint and the changes since it (commits, PR/issue activity, CI runs). Do not re-read the whole repository or repeat completed audits without a stated technical reason.
- Read every file affected by the change and all relevant dependencies (callers, callees, shared contracts, tests). Efficiency never justifies skipping a dependency that the change can affect.

### 12.2 Preventive verification before independent review

Before requesting an independent review, the implementer must verify the whole PR scope and correct every issue found, covering as applicable: all acceptance criteria; positive and negative paths; concurrency and race conditions; asynchronous operations; state transitions; timeouts and retries; restart and recovery; persistence; Linux and Windows compatibility; regressions; security and LIVE protections; and relevant mutation or counter-proof tests (new tests must fail on the previous code). This is preparation, not self-certification.

### 12.3 Independent reviews: complete first pass, targeted follow-ups

- The first review of a PR is a complete review in an independent session. The reviewer must collect and report all findings in the same pass, not stop at the first problem.
- Group corrections for all findings into one coherent change before requesting a new review.
- Where the project rules allow, reuse the same independent session to verify corrections. Follow-up reviews focus on the diff since the previously reviewed commit, previous findings, potential regressions, affected dependencies, and the overall validity of the final commit.
- A positive independent review on the exact final SHA remains mandatory. Any new commit after approval requires re-verification. No self-certification.

### 12.4 Tests and CI efficiency

- During development run targeted tests; before merge run every required suite and gate (section 9).
- Reuse valid evidence produced on the same SHA; avoid identical re-runs that add no information. Evidence from a different SHA is never reused as proof for the final SHA.
- Extract only the relevant information from logs while preserving the originals (run IDs, artifact digests, log hashes).
- Never weaken, skip, or quarantine tests, CI jobs, or acceptance criteria to save time or quota.

### 12.5 Usage limits and quota

- Use less expensive models or tools for simple tasks when available and adequate; reserve the most capable ones for complex work and critical verification.
- Avoid redundant parallel sessions and continuous polling; prefer notifications and scheduled checks.
- Record a checkpoint before quota or usage limits are expected to be exhausted. When a limit is reached, record the checkpoint and resume automatically as soon as technically possible, using scheduled resumption where available, without requesting new authorizations for already-approved work.

### 12.6 Concise communication

Report to the owner only at significant milestones: PR opened, relevant problems or blockers, review outcomes, merge and post-merge CI, move to the next card, and decisions that genuinely require the owner. Do not narrate every operation. Required evidence (section 10) is still recorded in full in the PR and Issue #4.

### 12.7 Autonomous operational continuity

- Proceed autonomously, one work PR at a time, in the approved roadmap order, keeping all authorizations already granted. After a verified merge and green post-merge CI, move directly to the next card without waiting for a reply.
- Do not expand PR scope; record follow-ups separately (Issue #4 or the relevant card).
- Stop conditions (section 11), LIVE OFF, zero real budget, and all safety rules remain in force.
