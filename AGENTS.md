# AGENTS.md — OpenBot repository governance

This file is the mandatory operating contract for every AI agent, automation, and contributor working in this repository. It supplements the approved project roadmap and issue records; it does not authorize changes to them.

## 1. Authority, scope, and immutable decisions

- Treat the requirements, roadmap, architecture, provider classifications, security policy, and decisions explicitly approved by Piero as immutable.
- Work only on the scope of the currently selected and approved PR card. Do not silently expand scope, change contracts, reorder the roadmap, remove requirements, or substitute a different design.
- If a requirement is ambiguous, contradictory, technically unsafe, incompatible with a provider, or blocked by external constraints, stop the affected work, document the evidence and impact, and request a decision. Do not reinterpret approval as permission to change the plan. A purely technical question that section 13 covers is decided by the agent under section 13 (analysed, recorded and reviewed) instead of being escalated.
- Autonomy covers implementation details strictly necessary to meet the approved scope, defect fixes, tests, and documentation. It does not cover new providers, new services, paid dependencies, upgrades, permissions, credentials, live operations, or architectural changes without explicit approval. Technical decisions inside the approved roadmap are governed by section 13; decisions reserved to the owner are listed in 13.7.
- Never overwrite or replace the project wholesale. Preserve existing user data, databases, configuration, provider behavior, packaging, and working features unless a scoped and reviewed change explicitly requires otherwise.

## 2. One work PR at a time

- There may be only one active implementation/work PR at a time. Do not open parallel PRs or begin implementation on another branch while the current PR is being completed. The only exception is a draft PR marked BLOCKED for purely external reasons, handled as specified in 13.6.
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

Stopping applies to the affected operation, not to the whole roadmap. Under section 13 the agent diagnoses and corrects technical failures within the same PR. A limited technical scope extension authorized by 13.2 is not a scope change for this section. Work blocked only by external factors is recorded as BLOCKED, and execution continues with independent work (13.6). Matters listed in 13.7 always require the owner.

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
- Do not expand PR scope beyond the limited technical extensions allowed by 13.2 (stated and justified in the PR); record other follow-ups separately (Issue #4 or the relevant card).
- Stop conditions (section 11), LIVE OFF, zero real budget, and all safety rules remain in force.

## 13. Permanent technical decision autonomy and uninterrupted roadmap execution

Owner mandate of 21/12/2026 (full text recorded in Issue #4, comment 7903954209; point-by-point mapping to this section in DT-002 of `docs/reconciliation/17-registro-decisioni-tecniche.md`). It applies to every AI agent (Claude, Codex, ChatGPT, or any future agent) and to every contributor working in this repository. It refines sections 1, 2, 11 and 12.7 for technical decisions only. It does not relax any safety, financial, credential, review or CI rule in sections 4–6 and 9–12. Where this section and sections 1–12 seem to conflict on a purely technical decision inside the approved roadmap, this section governs. On everything listed in 13.7, sections 1–12 govern and the owner decides.

### 13.1 Scope of the autonomy

- The agent is authorized to take every technical decision needed to deliver work that is already approved.
- When several valid technical solutions exist, the agent must:
  - analyze the alternatives;
  - check the code and primary sources;
  - assess risks and consequences;
  - give priority to safety and financial integrity;
  - preserve compatibility and existing functionality;
  - choose the technically best solution;
  - record the decision with its rationale (13.5);
  - implement it without waiting for the owner.
- More than one technical alternative is not, by itself, a reason to stop. Do not ask the owner to choose between purely technical alternatives when the evidence for a responsible decision is available.

### 13.2 Technical decisions permanently authorized (within the approved roadmap)

- Fixes for bugs, regressions and review findings.
- Hardening of protections, including:
  - uncertain-state handling;
  - idempotency and duplicate prevention;
  - timeouts and retries (never a blind retry, §4);
  - reconciliation and crash recovery;
  - accounting and exposure handling.
- Persistence improvements, and compatible database changes made through safe, reversible migrations with a verified backup (§6). A storage-schema change outside the card's scope (§4) is allowed only as a declared 13.2 scope extension stated in the PR, and never when it is incompatible with existing contracts (13.7).
- Stronger credential handling.
- Provider fixes.
- Additional tests and mutation tests.
- Diagnosis of CI instability.
- Technical optimizations, and refactoring that is necessary and narrowly scoped.
- Documentation updates.
- Corrections to dependencies between cards. Any correction that changes the order of cards is recorded in the decision register (13.5) and in Issue #4. A reordering that is not purely technical remains an owner decision (13.7).
- Limited technical extensions of a PR's scope that are needed to close it correctly, stated and justified in the PR.
- Technical issues and follow-ups.
- Splitting a PR when technically necessary, with the reasons documented. The approved card numbering is not changed: the parts are recorded as sub-PRs of the same card (for example RC-H01a/RC-H01b) in `docs/reconciliation/13-conteggio-pr.md`, and they count as one card.

### 13.3 Independent reviews

- When a reviewer asks for an owner decision on a purely technical question covered by this section, the implementer:
  - evaluates it;
  - records a reasoned decision (13.5) citing this section;
  - tells the reviewer;
  - applies the corrections;
  - requests a new independent review.
- The reviewer keeps full independence of judgement.
- This autonomy never allows:
  - ignoring a finding;
  - accepting a financial risk arbitrarily;
  - removing a requirement;
  - bypassing a mandatory check.
- A problem that can be corrected technically is corrected without waiting for further authorization.
- A positive independent review on the exact final SHA, in a session separate from the implementer, remains mandatory (§9, §12.3).

### 13.4 Mandatory decision principles (in priority order)

1. Protection of money and credentials.
2. Integrity of orders and exposure.
3. Prevention of duplicates.
4. Preservation of data.
5. Compliance with official APIs and terms.
6. Functional correctness.
7. Compatibility with the fork.
8. Testability and verifiability.
9. Maintainability.
10. Efficiency and performance.

- Under operational uncertainty, fail closed.
- A capability that cannot be verified is classified accordingly (§5 evidence levels) and kept disabled where necessary.
- Never declare PASS without evidence.

### 13.5 Permanent technical decision register

- Significant autonomous technical decisions are recorded in `docs/reconciliation/17-registro-decisioni-tecniche.md`. Each entry has:
  - identifier and date;
  - issue and PR;
  - problem;
  - alternatives considered;
  - decision and technical rationale;
  - residual risks;
  - tests run, evidence and follow-ups.
- Owner decisions remain in Registry A of `docs/reconciliation/04-registri-A-I.md` and in Issue #4.
- Each entry states whether it is an autonomous decision of the agent or an explicit owner authorization.
- Never attribute to the owner a decision the owner did not personally express.

### 13.6 Uninterrupted roadmap execution and blocks

- Proceed through all already-authorized PRs in the chronological order and with the dependencies recorded in Issue #4.
- For each PR (the 16 steps of the mandate, point 8):
  1. Verify `main` and the checkpoints.
  2. Read the relevant card.
  3. Verify its dependencies.
  4. Implement.
  5. Run the tests.
  6. Correct problems autonomously.
  7. Complete the preventive verification (§12.2).
  8. Request an independent review in a new session, separate from the implementer.
  9. Correct any findings.
  10. Obtain approval on the final SHA.
  11. Verify the mandatory CI.
  12. Merge only if every requirement is satisfied.
  13. Verify post-merge CI on `main`.
  14. Publish the final report (§10).
  15. Update issues, registers, the PR count and Issue #4.
  16. Move automatically to the next PR.
- Do not wait for intermediate confirmations or ask whether to continue: completing a PR starts the next authorized one.
- When a block appears:
  - look for its cause;
  - check the permitted alternatives and attempt the relevant corrections;
  - document the evidence;
  - continue with independent work.
- A card blocked only by credentials, a sandbox, an external authorization or provider availability is recorded as BLOCKED, and work continues with the first technically executable independent card. Its work is kept on its branch; any open PR for it is converted to draft and marked BLOCKED, and is never merged while blocked. A draft BLOCKED PR no longer counts as the active work PR under §2. When the block is removed, the PR stays in draft until no other work PR is active, that is, until the current PR is merged or itself becomes a draft BLOCKED PR. Before resuming, it is brought up to date with `main`, re-verified, and given a new independent review and CI on its final SHA. There is never more than one active work PR.
- Resumption priority of a card that becomes executable again (owner disposition of 21/12/2026 on FU-GOV-B, Issue #4, comment 7912414086): the current work PR is not interrupted; it is completed together with its post-merge checks; the dependencies are then re-evaluated and the unblocked card resumes in the chronological order of the roadmap, with precedence to backlog work that is already executable. Exception: a P0 or P1 problem that compromises security, data integrity, financial exposure or order correctness is handled at once under the safety procedures of this file, with the technical priority it requires. There is still only one active work PR.
- Never bypass mandatory dependencies, close incomplete work artificially, or merge with unresolved blockers.

### 13.7 Decisions reserved to the owner

Ask the owner only for:

- Activating LIVE or REAL.
- Real financial operations, or changes to the real budget.
- Access to real accounts not specifically authorized, even read-only.
- Purchases, subscriptions or additional spending.
- Substantial changes to the approved functional objectives or to the roadmap.
- Incompatible changes to contracts.
- Accepting financial or security risks that cannot be removed technically.
- Legal or licensing questions that need an owner decision.
- Destructive or irreversible actions not previously authorized.
- Changes to repository visibility.
- Changes to governance rules not covered by this mandate.

Do not re-ask decisions that are already authorized.

### 13.8 Continuity between sessions

In addition to §12:

- Resume automatically from the latest checkpoint, identifying the current PR, the next activity and any pending verifications.
- Use scheduled fallback checks where technically available, and notifications instead of continuous polling.
- Handle temporary quota limits with a checkpoint and scheduled resumption.
- Keep the PR count (`docs/reconciliation/13-conteggio-pr.md`) up to date.
- Avoid re-reading and duplicated operations. This never overrides §12.1: every file affected by the change and all relevant dependencies are still read.
- Where the platform cannot resume automatically, leave a persistent checkpoint sufficient for a new session to continue without new decisions.

### 13.9 Permanent constraints (unchanged)

- LIVE OFF, REAL OFF, real budget €0.
- No real bets, no real financial operations, no purchases.
- No exposure of credentials.
- One operational PR at a time; `main` is the authoritative reference.
- No force-push on `main`.
- No weakening of protections and no removal of valid tests.
- No self-certification: independent review and CI are mandatory.
- No interference with SIMMER-MASTER.
- All decisions previously approved for OpenBot, Next Play and Futodds are preserved.

## 14. Permanent follow-up tracking, reconciliation and closure policy

Owner mandate of 21/12/2026 («Mandato operativo supplementare — riconciliazione organizzativa, censimento integrale dei follow-up e gestione permanente delle attività residue», full text recorded in Issue #4, comment 7911910123). It applies to every AI agent (Claude, Codex, ChatGPT, or any future agent) and to every contributor. It adds to sections 1–13 and relaxes none of them; sections 12 and 13 remain fully in force.

### 14.1 No finding is lost

- Every finding, review observation, declared limitation, NOT EXECUTED or BLOCKED result, skipped test, CI anomaly and residual activity that is not resolved in the PR where it appears becomes a follow-up in `docs/reconciliation/18-follow-up-register.md`.
- A follow-up that exists only in a comment, a review, a PR description or a chat message is not tracked. Comments may point to the register; they never replace it.
- Each entry has a permanent unique ID (`FU-<origin>-<suffix>`, the suffix being a progressive letter or, for a single item, a short name such as `NSIS`), never reused or renumbered; one meaning per ID. A completed entry is never deleted: its state changes.
- Each entry records at least: title, date, source and URL, reference commit, component, description, functional, financial and security impact, severity, priority (P0–P3), state with rationale, dependencies, issue, card, planned PR, required tests, acceptance criteria, required certification level, external authorizations, and, when closed, resolution evidence, final commit, independent review and closing date.
- States are only those listed in the register. DUPLICATE, SUPERSEDED and NOT_APPLICABLE require a stated reason. Every open entry has a destination: an existing card or issue, or BLOCKED / WAITING_EXTERNAL / OWNER_DECISION_REQUIRED with the reason.

### 14.2 Timing

- Follow-ups generated by a PR are registered in that same PR, before its merge.
- Follow-ups that appear after a merge (post-merge CI, Agent37, later review, owner remarks) are registered at the first checkpoint and committed in the next PR.
- Deferring an item is not resolving it. A follow-up never bypasses a blocker: a finding that blocks the merge under sections 2, 9 or 11 is fixed in the PR, not converted into a follow-up.

### 14.3 Closure only with evidence

- An entry becomes RESOLVED only with the commit and tests that resolve it, and VERIFIED only after a positive independent review on the merged SHA. Unit tests or mocks never close an item that requires a higher evidence level (§5): an in-process harness with a simulated transport run on the installed artifact is level 1 on the artifact, not SIM.
- An issue is closed only when its work is merged, post-merge CI is green and the §10 report is published; otherwise it stays open. An issue closed prematurely is reopened with the reason. Work PRs use `Closes #n` for the issue of their card.

### 14.4 Every PR and every merge update the records

- Every PR updates, before its merge, the follow-up register, the affected cards, the Test Master Plan, `13-conteggio-pr.md`, the decision register (§13.5) when applicable, and the roadmap when the order or the cards change.
- Information that depends on the merge itself (merge SHA, post-merge CI, closing dates) is recorded in the PR report, in Issue #4 and in the issue of the card, and is committed to the repository by the next PR. Never push directly to `main` to record it.
- The automatic check `scripts/reconciliation/check-registers.mjs` (run by the test suite in CI on Linux and Windows) must pass. It must never be weakened or skipped to make a PR green; a legitimate rule change is a declared change of the check, reviewed like any other code.
- The body of Issue #4 is kept as the reliable current state (date and time, last `main` commit, last completed PR, current and next PR, totals, follow-ups by state, BLOCKED items, owner decisions, certifications, LIVE/REAL state, links to the registers). Before rewriting it, a verifiable copy of the previous body is saved.

### 14.5 Mandatory checklists

Pre-merge (every PR), recorded in the PR:

1. Card, scope and declared extensions (§13.2) stated.
2. Baseline and final test results, counter-proof of the new tests (§12.2).
3. Every finding of the reviews either fixed or registered with an ID and a destination in the register (§14.1).
4. Register, cards, Test Master Plan, counts, decision register and roadmap updated (§14.4); automatic check PASS.
5. Evidence levels stated correctly (§5).
6. Positive independent review on the exact final SHA (§12.3, §13.3).
7. All required CI jobs PASS on the final SHA (§9).
8. `Closes #n` for the card issue.

Post-merge (every PR), recorded in the PR, in Issue #4 and in the card issue:

1. Merge SHA on `main` verified.
2. Post-merge workflows PASS (failed attempts reported).
3. §10 report published.
4. Card issue closed; follow-ups that appeared after the merge registered at the checkpoint (§14.2).
5. Issue #4 body and checkpoint updated; next card identified (§13.6).
6. Merge-dependent data scheduled for the next PR (§14.4).
