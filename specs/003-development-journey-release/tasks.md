# Tasks — DevTrail Development Journey Release

**Status** · The original release checklist remains in effect. Phase 05 implementation tasks are pending approval of the revised plan.

**Inputs** · [Specification](spec.md) · [Plan](plan.md) · [Research](research.md) · [Data model](data-model.md) · [REST contracts](contracts/rest-api.md) · [Provider contracts](contracts/integrations.md) · [Verification guide](quickstart.md) · [Constitution](../../.specify/memory/constitution.md)

**Phase 05** · [Comprehensive Mock AI experience and repository cleanup](#phase-05--comprehensive-mock-ai-experience-and-repository-cleanup)

## Checklist format

Each task has a sequential ID and repository-relative paths. Story tasks carry a `[USn]` label. `[P]` marks tasks that may overlap after their listed prerequisites using separate files. Paths for new feature modules are proposed locations within the approved architecture. Write the story's regression cases first, observe the expected failure, and run the same checks at its checkpoint.

## Phase 1 — Setup

- [X] T001 Confirm baseline package and CI commands in `backend/package.json`, `frontend/package.json`, `.github/workflows/backend-ci.yml`, and `.github/workflows/frontend-ci.yml`. Prepare isolated PostgreSQL 18 integration and browser databases and run the existing checks with live providers disabled. Record baseline results and protected migration hashes using the [verification guide](quickstart.md#prerequisites).

## Phase 2 — Foundational compatibility

- [X] T002 Extend the fresh-install and existing-data fixtures in `backend/test/postgres.test.ts`. Include both original migration records, untitled finals, draft data, nullable descriptions, legacy statuses, Technologies, Next Steps, growth associations, linked GitHub activity, and attachment bytes. Compare IDs, fields, timestamps, checksums and dependent history after upgrade.
- [X] T003 Add the shared persistence changes in `backend/prisma/schema.prisma` and new forward SQL under `backend/prisma/migrations/`. Install indexes and write-time validation, protect historical project dependencies, and snapshot legacy linked evidence before exposing new write paths. Retain schema compatibility for legacy rows. T020 owns the shared-repository constraint cutover. Implement `Project.id`, `Project.name`, `Project.description`, `Project.status`, `Project.technologies`, `Project.repositoryUrl`, `Project.createdAt`, `Project.updatedAt`, `DevelopmentSession.id`, `DevelopmentSession.projectId`, `DevelopmentSession.sessionDate`, `DevelopmentSession.status`, `DevelopmentSession.title`, `DevelopmentSession.workSummary`, `DevelopmentSession.durationMinutes`, `DevelopmentSession.technicalDecisions`, `DevelopmentSession.learningNotes`, `DevelopmentSession.challenges`, `DevelopmentSession.revision`, `DevelopmentSession.createdAt`, `DevelopmentSession.updatedAt`, `DevelopmentSession.clientRequestId` and `DevelopmentSession.createRequestDigest` per [projects and sessions in data-model.md](data-model.md#projects-and-sessions). Implement `GithubRepository.projectId`, `GithubRepository.repositoryId`, `GithubRepository.bindingRevision`, `SessionGithubContext.id`, `SessionGithubContext.sessionId`, `SessionGithubContext.sourceProjectId`, `SessionGithubContext.repositoryId`, `SessionGithubContext.owner`, `SessionGithubContext.name`, `SessionGithubContext.visibility`, `SessionGithubContext.branch`, `SessionGithubContext.headSha`, `SessionGithubContext.recordedAt`, `SessionGithubContext.archivedAt`, `SessionGithubCommit.contextId`, `SessionGithubCommit.sha`, `SessionGithubCommit.position`, `SessionGithubCommit.subject`, `SessionGithubCommit.authoredAt`, and legacy evidence provenance per [GitHub context in data-model.md](data-model.md#github-context-and-consent). Run the T002 fixtures before proceeding.
- [X] T004 Add the shared project locking convention and domain error mapping in `backend/src/domain/repositories.ts`, reusing existing DB and error infrastructure. Cover short transactions, deterministic lock ordering on reassignment, and revision conflicts under the [transaction boundaries](data-model.md#transaction-boundaries). Keep established envelopes and owner middleware in `backend/src/app.ts` and `backend/src/middleware/security.ts`.

## Phase 3 — US1 · Document work manually (P1)

**Independent acceptance** · Save and reopen a project-and-date-only draft with both integrations disabled. Reject future dates and whitespace-only final fields, then finalize explicitly, edit, reassign, find, and delete the record. Confirm drafts remain outside activity. SC-001, SC-002.

- [X] T005 [P] [US1] Add API and PostgreSQL tests in `backend/test/postgres.test.ts` for minimal drafts, finalization, stale/duplicate submissions, legacy final reads, Istanbul future-date boundaries, reassignment, search, and exclusion from activity. Exercise unauthorized and invalid CSRF finalization.
- [X] T006 [US1] Extend the existing session CRUD and finalization in `backend/src/domain/controllers.ts` and `backend/src/domain/repositories.ts` per the [REST contract](contracts/rest-api.md#projects-and-development-sessions). Apply merged-state validation, draft default, explicit final writes, create replay, revision checks and atomic reassignment. Preserve original GitHub evidence and existing attachment behavior. Use the session fields and dated-state rules cited in T003.
- [X] T007 [US1] Reuse `frontend/src/features/sessions/SessionEditor.tsx`, `frontend/src/features/sessions/SessionFormPage.tsx`, `frontend/src/features/sessions/api.ts`, and `frontend/src/features/sessions/SessionHistory.tsx` for draft/final actions, optional fields, validation, retry and history. Omit obsolete authoring fields and verify the provider-disabled flow in `frontend/e2e/workspace.spec.ts`.

## Phase 4 — US2 · Organize projects and find history (P1)

**Independent acceptance** · Create without GitHub or a description, add and clear the description, search and edit, then verify deletion protection for any session or dependent historical record. Open scoped history and finalized statistics when the activity views are wired. SC-001, SC-008.

- [X] T008 [US2] Add project contract and PostgreSQL coverage in `backend/test/postgres.test.ts`, then extend `backend/src/domain/controllers.ts` and `backend/src/domain/repositories.ts` for optional descriptions, current write statuses, legacy status reads/filters, unique names, and deletion conflicts. Use the Project field citations in T003.
- [X] T009 [US2] Update `frontend/src/features/projects/ProjectFormPage.tsx`, `frontend/src/features/projects/ProjectPage.tsx`, and `frontend/src/features/projects/api.ts` for project CRUD, optional association entry, history and deletion feedback. Validate create/edit/legacy cases in `frontend/e2e/workspace.spec.ts`. Complete scoped Journey and statistics links in T017.

## Phase 5 — US3 · Explore the Journey, Daily and Weekly (P1)

**Independent acceptance** · Across an Istanbul Sunday/Monday boundary, verify source-linked Day and Week stations with AI disabled, all-project and single-project scopes, draft exclusion and updates after finalized changes. Navigate 36 stations with keyboard, inspector, pan and zoom. Evolution completes this story in Phase 9. SC-006, SC-007.

- [X] T010 [P] [US3] Add grouping, paging and inspector contract tests in `backend/test/journey.test.ts` covering scope, Monday starts, missing durations, stable order and empty history. Add deterministic geometry tests in `frontend/src/features/journey/layout.test.ts` for empty, single, long-label and 36-station histories.
- [X] T011 [P] [US3] Implement finalized Daily/Weekly grouping and station detail with bounded paging in `backend/src/domain/journey.ts` and authenticated routes in `backend/src/domain/controllers.ts`. Use consistent snapshots and real session links. Follow the [Journey contract](contracts/rest-api.md#overview-and-deterministic-journey).
- [X] T012 [P] [US3] Add the approved React Flow dependency in `frontend/package.json` and `frontend/package-lock.json`. Build the data-independent layout, reusable Station Node, Edge, viewport controls and inspector in `frontend/src/features/journey/layout.ts` and `frontend/src/features/journey/JourneyCanvas.tsx`, reusing theme tokens in `frontend/src/styles.css`. Follow [Journey V2](spec.md#approved-design-references) and the [React Flow research](research.md#r3--journey-visualization-and-accessibility).
- [X] T013 [US3] Wire Daily and Weekly mode, filters, inspector, pagination, write invalidation and direct session links in `frontend/src/features/journey/JourneyPage.tsx`, `frontend/src/features/journey/api.ts`, and `frontend/src/main.tsx`. Verify 36 stations, larger history, keyboard navigation, minimap, fit, focused mode and 320 CSS pixel layouts in `frontend/e2e/journey.spec.ts`.

## Phase 6 — US4 · See development activity at a glance (P2)

**Independent acceptance** · The shared fixture produces 90 minutes, three finalized sessions, two days and heatmap counts of two and one. Changing the period leaves both historical streaks unchanged. Verify Istanbul midnight, missing time, project distribution and day drilldown. SC-002, SC-003.

- [X] T014 [P] [US4] Add focused unit coverage in `backend/test/analytics.test.ts` and assert the authenticated Overview fixture in `backend/test/postgres.test.ts`. Cover midnight, historical scope, zero measured time, status-independent Active Projects and draft exclusion.
- [X] T015 [US4] Extend `backend/src/domain/analytics.ts` and `backend/src/domain/controllers.ts` with the release Overview projection. Reuse calendar and streak logic, split period and historical projections within one snapshot, and keep the legacy analytics response.
- [X] T016 [US4] Wire summary measures, period/project scope, count distribution, recent sessions and keyboard heatmap drilldown in `frontend/src/features/overview/OverviewPage.tsx` and `frontend/src/features/overview/data.ts`. Verify the fixture and direct discoverability in `frontend/e2e/overview.spec.ts`.
- [X] T017 [US4] Complete US2's scoped activity entry points in `frontend/src/features/projects/ProjectPage.tsx`, reusing the Overview projection and Journey route. Verify that project scope and original session links survive navigation in `frontend/e2e/overview.spec.ts`.

## Phase 7 — US5 · Identify GitHub context for a session (P2)

**Independent acceptance** · Connect two projects to one repository, browse a pinned branch, test draft-only and cross-project eligibility, manually reuse a finalized commit, explicitly create from the default or alternate branch, and reopen saved evidence after a binding or branch change. SC-004, SC-008.

- [X] T018 [P] [US5] Add mocked GitHub REST cases in `backend/test/integrations.test.ts` and project/commit lifecycle fixtures in `backend/test/postgres.test.ts`. Cover binding/reassignment, unknown legacy identity, eligible draft-only links, finalization exclusion, rate limits, unsafe redirects, permissions and ambiguous branch POST/replay.
- [X] T019 [US5] Extend `backend/src/config.ts` and `backend/src/integrations/github-api.ts` for scoped PATs, verified stable identity, bounded branch and SHA discovery, fixed-origin pagination, selected-commit retrieval and explicit ref creation per the [provider contract](contracts/integrations.md#github).
- [X] T020 [US5] Complete shared association cutover, snapshot-aware save/disconnect/reassignment and the same-project finalized anti-join in `backend/src/integrations/github.ts`, `backend/src/integrations/controllers.ts`, `backend/src/domain/repositories.ts` and new SQL under `backend/prisma/migrations/`. Reuse T003 context fields. Add `BranchCreationReceipt.ownerId`, `BranchCreationReceipt.idempotencyKey`, `BranchCreationReceipt.requestDigest`, `BranchCreationReceipt.projectId`, `BranchCreationReceipt.repositoryId`, `BranchCreationReceipt.ref`, `BranchCreationReceipt.startSha`, `BranchCreationReceipt.status`, `BranchCreationReceipt.createdAt`, `BranchCreationReceipt.updatedAt`, safe result metadata and retention in `backend/prisma/schema.prisma` per [GitHub context and consent in data-model.md](data-model.md#github-context-and-consent). Reconcile uncertain branches by exact ref lookup across retries and restarts.
- [X] T021 [US5] Reuse `frontend/src/features/github/GitHubPicker.tsx`, `frontend/src/features/github/api.ts`, and `frontend/src/features/sessions/SessionEvidence.tsx` for branch/head context, adjustable suggestions, explicit create and saved evidence. Verify manual reuse and provider failure without loss of edits in `frontend/e2e/workspace.spec.ts`.

## Phase 8 — US6 · Draft and review AI-assisted documentation (P2)

The provider-specific work below records the original release. Phase 05 supersedes OpenAI and Ollama integration work.

**Independent acceptance** · Generate a notes-only preview and then all five supported fields from fixture evidence. Regenerate one field without touching other saved values. Inspect mocked requests to show that missing, revoked or out-of-scope consent sends no private content. Keep draft and manual work usable after failure. SC-005.

- [X] T022 [P] [US6] Add controlled provider and consent tests in `backend/test/ai.test.ts` and `backend/test/postgres.test.ts`. Cover secret and prompt-injection input, refusal, truncation/invalid evidence, timeout, cancellation/replay, stale revisions, unauthorized bytes and the revocation dispatch race.
- [X] T023 [US6] The original release implemented the OpenAI Responses adapter with validated backend settings, strict schemas, independent validation, deadlines, request and response budgets, admission and sanitized telemetry.
- [X] T024 [US6] Add consent and provenance persistence in `backend/prisma/schema.prisma` and forward SQL under `backend/prisma/migrations/`. Implement `PrivateAiConsent.ownerId`, `PrivateAiConsent.projectId`, `PrivateAiConsent.repositoryId`, `PrivateAiConsent.provider`, `PrivateAiConsent.purpose`, `PrivateAiConsent.revision`, `PrivateAiConsent.disclosureVersion`, `PrivateAiConsent.grantedAt` and `PrivateAiConsent.revokedAt` per [GitHub context and consent in data-model.md](data-model.md#github-context-and-consent). Implement `DevelopmentSession.generatedFields` and its per-field lineage/acceptance metadata per [projects and sessions in data-model.md](data-model.md#projects-and-sessions). Wire explicit grants, revocation, minimized evidence dispatch, scoped receipts and atomic manual acceptance in `backend/src/domain/ai.ts`, `backend/src/domain/repositories.ts` and `backend/src/integrations/controllers.ts`.
- [X] T025 [US6] Integrate the Studio previews and owner acceptance in `frontend/src/features/sessions/SessionEditor.tsx`, `frontend/src/features/sessions/SessionFormPage.tsx`, and `frontend/src/features/sessions/api.ts`. Handle notes-only mode, consent, per-field regeneration, abort, stale preview discard and manual fallback. Verify explicit application and preserved duration/status with fixture providers in `frontend/e2e/session-studio.spec.ts`.

## Phase 9 — US3 · Complete the Journey with Project Evolution (P1)

**Independent acceptance** · Start with chronological fallback. Generate explicitly for one project, reopen the saved stages, edit or move a source, and confirm the result is outdated. A failed or concurrent refresh preserves the last result. A successful refresh leaves source sessions intact. SC-006, SC-007.

- [X] T026 [P] [US3] Add canonical fingerprint and stage-validation tests in `backend/test/journey.test.ts` and persisted-refresh and concurrent-change fixtures in `backend/test/postgres.test.ts`. Cover excluded draft/non-source changes, moved and deleted IDs, safe input coverage, authorization changes, and provider failures.
- [X] T027 [US3] Add Evolution persistence in `backend/prisma/schema.prisma` and new SQL under `backend/prisma/migrations/`. Implement `ProjectEvolution.projectId`, `ProjectEvolution.revision`, `ProjectEvolution.algorithmVersion`, `ProjectEvolution.schemaVersion`, `ProjectEvolution.sourceFingerprint`, `ProjectEvolution.generatedAt`, `ProjectEvolution.model`, `ProjectEvolution.stages`, and `ProjectEvolution.sourceSessionIds` per [Project Evolution in data-model.md](data-model.md#project-evolution). Wire fingerprinting, GET, authorized explicit generation, and atomic compare-and-replace in `backend/src/domain/journey.ts`, `backend/src/domain/ai.ts`, and `backend/src/domain/controllers.ts`.
- [X] T028 [US3] Add saved, outdated, failed and fallback Evolution states to `frontend/src/features/journey/JourneyPage.tsx` and `frontend/src/features/journey/api.ts`, reusing canvas and inspector. Verify reopen, explicit refresh, original source access and missing-source states in `frontend/e2e/journey.spec.ts`.

## Phase 10 — US7 · Use the refreshed workspace with existing records (P2)

**Independent acceptance** · In a migrated fixture, find original project, session, attachment and growth evidence through protected context. Verify the four primary destinations and New Session in both themes and reject signed-out access. SC-007, SC-008.

- [X] T029 [US7] Update `frontend/src/app/Workspace.tsx`, `frontend/src/main.tsx`, `frontend/src/features/projects/ProjectPage.tsx`, and `frontend/src/features/sessions/SessionPage.tsx` for the approved navigation and contextual historical access. Preserve protected routes, read-only evidence, palette and typography, and keep obsolete independent tools out of primary navigation.
- [X] T030 [US7] Extend `frontend/e2e/workspace.spec.ts` with a migrated owner history fixture. Verify both themes, protected routes and keyboard access, kept legacy values, session evidence through reassignment, and compatibility of existing search, attachments and contextual record links.

## Phase 11 — Cross-cutting verification and release handoff

- [X] T031 [P] Exercise the full PostgreSQL upgrade, checksum and recovery rehearsal defined in `specs/003-development-journey-release/quickstart.md` and supported by `backend/test/postgres.test.ts`. Use fresh and disposable upgraded databases, verify preserved data and attachment hashes, repeat deploy, and rehearse backup restore in isolation. Record timing and recovery evidence.
- [ ] T032 [P] Run backend and frontend checks and hosted CI from `.github/workflows/backend-ci.yml` and `.github/workflows/frontend-ci.yml`. Use the [release verification guide](quickstart.md) for security regressions, both themes, approved visual references, and controlled GitHub staging checks with synthetic inputs. Confirm trusted proxy and HTTPS behavior. Use the [Phase 05 Mock AI verification guide](quickstart.md#phase-05--mock-ai-verification) for the revised AI acceptance checks.
- [X] T033 Update `README.md`, `docs/REQUIREMENTS.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, and `docs/ROADMAP.md` with verified behavior and release evidence. Record actual outcomes for SC-001–SC-008, CI results, provider and migration rehearsals, and any remaining risks for human release review.

Local suites, loopback HTTPS and anonymous public GitHub reads passed. T032 remains open for both hosted workflows on the final release SHA, scoped private GitHub reads and explicit branch creation, production-equivalent HTTPS and trusted-proxy staging, and disposition of historical GitHub evidence with uncertain visibility. The revised Phase 05 supersedes real-provider verification for this release. [Release evidence and open gates](../../docs/ROADMAP.md#v100-release-preparation)

## Dependencies and execution order

- Shared path is T001 → T002 → T003 → T004. Each story uses the shared foundation.
- US1 follows T005 → T006 → T007. US2 follows T008 → T009, with project write changes following T006 because they share controllers and repositories.
- Daily/Weekly follows T010 → T011 and T012 → T013. T011 needs T006. T012 can run in parallel with T011 once its layout tests exist. US4 follows T014 → T015 → T016 → T017. Run T015 after T011 for the common controller, and T017 after T009, T013 and T016.
- GitHub follows T018 → T019 → T020 → T021. T020 needs T006 and the core migration. Complete T021 before T025 because both extend session authoring. Studio follows T022 → T023 → T024 → T025. The provider adapter needs no live GitHub, while GitHub-backed dispatch in T024 needs T020.
- Evolution follows T026 → T027 → T028. T027 needs T006, T011 and T024. T028 needs T013 and T027. Workspace follows T029 → T030. T029 needs T017, T021 and T028 for shared routes and history. T031 and T032 run after all story checkpoints. T033 consolidates both verification results.

## Requirement coverage

| Scope | Implementing tasks | Acceptance |
| --- | --- | --- |
| FR-001–FR-007, FR-022 | T002–T009, T017, T029–T030 | SC-001, SC-008 |
| FR-008–FR-010 | T018–T021 | SC-004, SC-008 |
| FR-011–FR-013 | T022–T025 | SC-005 |
| FR-014–FR-016 | T014–T017 | SC-002, SC-003 |
| FR-017–FR-020 | T010–T013, T026–T028 | SC-006, SC-007 |
| FR-021 | T029–T030 | SC-007, SC-008 |

## Parallel opportunities

| Story | Example after prerequisites |
| --- | --- |
| US1 | Draft contract test authoring in T005 can overlap frontend-only layout work once the foundation exists. Finish T006 before wiring the session editor. |
| US2 | Keep T008 and T009 ordered. Use this time for the independent Journey layout work after T010. |
| US3 | Run T011 and T012 against the agreed station DTO in separate packages. Draft Evolution cases in T026 while Studio frontend work proceeds after T024. |
| US4 | Write T014 while Journey frontend wiring proceeds. Reserve the common backend controller for one edit at a time. |
| US5 | Write T018 as Overview frontend work proceeds. Keep persistence and the existing GitHub route edits together. |
| US6 | Author T022 while the GitHub UI is being integrated. Sequence T018 and T022 because both touch the PostgreSQL suite. |
| US7 | Author the new T030 browser assertions in the existing test file while T029 works on UI files. Execute the assertions once the UI integration is complete. |

## Implementation strategy

The first usable checkpoint is manual session capture on the compatibility foundation, using existing projects. Next, finish project writes and ship the deterministic Journey and Overview against that same source of truth. Add GitHub context and Studio in order, then reuse the Studio authorization and provider path for Evolution. Complete the workspace integration and run the release gate over the whole package. Preserve existing APIs and user data through each increment according to the approved contracts.

## Phase 12 — Convergence for Phase 05 product refinement

- [X] T034 Preserve the active Overview scope and date range across navigation, make activity patterns readable, and carry filters into the underlying records. Verify keyboard date selection per FR-014–FR-016 and SC-002–SC-003 (partial).
- [X] T035 Make recorded progress, sessions, scoped analytics, and retained records easy to reach within each project. Preserve status, history, and deletion protection per US2 and SC-008 (partial).
- [X] T036 Keep manual writing and proposal review in one Studio workflow. Make draft, finalization, and field-level AI decisions clear and verify that existing text is preserved until the owner applies a proposal per FR-002–FR-004, FR-011–FR-013 and SC-001, SC-005 (partial).
- [X] T037 Clear the previous branch's commit scope, recover commit discovery after a provider error, and expose saved and reusable evidence per FR-008–FR-010 and SC-004 (partial).
- [X] T038 Put recorded work and source links on Journey stations and saved Evolution stages, preserve exploration when refreshing unchanged history, and render the chronological fallback in Project Evolution per FR-017–FR-020 and SC-006–SC-007 (partial).
- [X] T039 Keep mobile navigation focus inside the open drawer and restore it on dismissal. Verify the command palette, contextual navigation, and direct New Session access at 320 CSS pixels per FR-021 and SC-007 (partial).
- [X] T040 Compare the browser experience with the approved references using matched before and after fixtures. Record automated tests, screenshots, live public GitHub verification, and simulated AI verification per SC-001–SC-008, with controlled staging tracked by T032 (partial).

[Product refinement verification and open staging work](../../docs/ROADMAP.md#phase-05-product-refinement)

## Phase 05 — Comprehensive Mock AI experience and repository cleanup

The product owner approved the revised scope and authorized implementation on 2026-12-02 for `003-development-journey-release`. [Revised specification](spec.md#phase-05--comprehensive-mock-ai-experience-and-repository-cleanup) · [Approved plan](plan.md#phase-05--mock-ai-implementation-plan) · [Verification guide](quickstart.md#phase-05--mock-ai-verification)

The Ollama checklist T041–T061 is superseded. The roadmap retains the earlier browser and compatibility evidence. [Historical verification](../../docs/ROADMAP.md#historical-phase-05-ollama-verification)

### Foundation

- [X] T062 Audit the release checkout, capture the pre-change browser baseline and remove local provider artifacts per `quickstart.md`.
- [X] T063 Replace transport configuration and registration in `backend/src/config.ts` and `backend/src/app.ts`. Preserve historical consent and add the forward provider constraint per [PrivateAiConsent.provider](data-model.md#phase-05--mock-ai-data-and-compatibility).

### Studio documentation

- [X] T064 [US1] Exercise bounded proposals, deterministic variants, offline evidence and private grant isolation in `backend/test/ai.test.ts` and `backend/test/postgres.test.ts`.
- [X] T065 [US1] Implement offline evidence and signed preview and approval in `backend/src/domain/ai.ts` and `backend/src/integrations/github-context.ts`. Preserve [DevelopmentSession.workFocus and generatedFields](data-model.md#phase-05--mock-ai-data-and-compatibility).
- [X] T066 [US1] Wire the current editor, field selector, preview and consent controls in `frontend/src/features/sessions/` and exercise apply, undo, draft, finalization and reopen in `frontend/e2e/session-studio.spec.ts`.

### Project Evolution

- [X] T067 [US2] Validate exact finalized coverage, chronology, private authorization, stale state and refresh in `backend/test/postgres.test.ts` and `frontend/e2e/journey.spec.ts`.
- [X] T068 [US2] Generate and render source-backed stages through `backend/src/domain/evolution.ts` and `frontend/src/features/journey/EvolutionPage.tsx`. Preserve [ProjectEvolution.stages, sourceSessionIds, revision and sourceFingerprint](data-model.md#phase-05--mock-ai-data-and-compatibility).

### Developer growth insights

- [X] T069 [US3] Add authenticated, transient insight previews in `backend/src/domain/ai-insights.ts` and bind the existing slots in `frontend/src/features/overview/OverviewPage.tsx` and `frontend/src/features/projects/ProjectPage.tsx`. Exercise two scopes and empty history with real records.

### Demonstration and release verification

- [X] T070 [US4] Run both npm verification suites, PostgreSQL migration checks and connected Playwright flows. Compare matched desktop and narrow captures in both themes using `quickstart.md`.
- [X] T071 Synchronize `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/ROADMAP.md` and the Phase 05 contracts with the delivered behavior and verification.

T063 establishes the common runtime for Studio, Evolution and insights. The three stories share it and can be verified independently. Studio is the first demonstration checkpoint. Final browser and visual acceptance follows all three stories.

## MVP finalization

The product owner approved the revised scope and implementation on 2026-12-02. Continue on `003-development-journey-release`. [Specification](spec.md#mvp-finalization-and-product-simplification) · [Plan](plan.md#mvp-finalization-implementation-plan) · [Verification](quickstart.md#mvp-finalization-verification)

### Setup and baseline

- [X] T072 Inspect the dirty release checkout and read-only historical inventory. Capture Daily, Weekly, and Evolution before implementation in `build/mvp-finalization/before/`, with metadata and isolated source fixtures.

### US1 · Create and review a development session

Independent test · Generate, regenerate, review and edit notes with and without GitHub context. Reopen the session with its metadata and duration intact.

- [X] T073 [P] [US1] Add Studio and fixture assertions for metadata disclosure and simulated learning and challenges in `frontend/e2e/session-studio.spec.ts` and verify current local provider evidence in `backend/test/ai.test.ts`.
- [X] T074 [P] [US1] Update `frontend/src/features/sessions/SessionEditor.tsx` and `SessionStudio.tsx` to open metadata and label simulated proposals. Preserve `DevelopmentSession.workFocus` and `DevelopmentSession.generatedFields` as described in [data-model.md](data-model.md#phase-05--mock-ai-data-and-compatibility).

### US2 · Read activity on Overview

Independent test · Verify all five levels across project filters, explicit periods, and a fresh Year view, using a draft to check exclusion.

- [X] T075 [P] [US2] Extend `frontend/e2e/workspace.spec.ts` for the default, explicit scopes, level mapping, and keyboard drilldown.
- [X] T076 [US2] Implement the Year default and count-based palette mapping in `frontend/src/features/overview/data.ts`, `OverviewPage.tsx`, and `overview.css`.

### US3 · Explore the unified Journey

Independent test · Exercise all four activity types in all three modes, open source sessions, and navigate a 36-station or larger history on desktop and narrow screens.

- [X] T077 [US3] Extend `backend/test/postgres.test.ts`, `frontend/e2e/journey.spec.ts`, and `frontend/src/features/journey/layout.test.ts` for activity selection, stale or unavailable sources, stable pagination, and scalable layout.
- [X] T078 [US3] Add the activity scope to `backend/src/domain/journey.ts` and `controllers.ts` and project active stage evidence through `backend/src/domain/evolution.ts`. Implement [DevelopmentSession.learningNotes, DevelopmentSession.challengesNotes, and DevelopmentSession.difficulties](data-model.md#mvp-finalization-data-and-compatibility) evidence rules, and preserve [ProjectEvolution.stages, ProjectEvolution.revision, ProjectEvolution.sourceFingerprint, and ProjectEvolution.sourceSessionIds](data-model.md#project-evolution).
- [X] T079 [US3] Wire scope, filtering, partial history, and source links in `frontend/src/features/journey/api.ts`, `JourneyPage.tsx`, `CalendarJourney.tsx`, `EvolutionPage.tsx`, and `JourneyInspector.tsx`.
- [X] T080 [US3] Align the dynamic route and stations with the approved design using `frontend/src/features/journey/layout.ts`, `JourneyCanvas.tsx`, and `journey.css`. Capture and compare all three modes in `build/mvp-finalization/after/`.

### US4 · Keep historical information available

Independent test · Upgrade a historical fixture, compare all original content and associations, inspect retained session and project evidence, and export unlinked content.

- [X] T081 [US4] Extend `backend/test/postgres.test.ts` and `frontend/e2e/workspace.spec.ts` for original records, safe copies, protected reads, export, and retired workflows.
- [X] T082 [US4] Add forward consolidation under `backend/prisma/migrations/` and wire authenticated archive reads in `backend/src/domain/growth.ts`. Keep [DevelopmentSession.learningNotes, DevelopmentSession.challengesNotes, DevelopmentSession.difficulties, and DevelopmentSession.revision](data-model.md#mvp-finalization-data-and-compatibility) and the original legacy constraints and relations.
- [X] T083 [US4] Remove standalone authoring and resolution dependencies from `backend/src/domain/growth.ts`, `analytics.ts`, and `views.ts`. Retire UI workflows in `frontend/src/main.tsx`, `features/growth/`, and dependent session, project, search, timeline, and reporting surfaces. Keep contextual archived history and the existing Settings export.

### Release verification

- [X] T084 Perform fresh and upgraded isolated database rehearsals, run the backend and frontend checks from `README.md`, and verify the connected workflow and screenshots in `build/mvp-finalization/` against the approved acceptance criteria.
- [X] T085 Update `README.md`, `docs/REQUIREMENTS.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, and `docs/ROADMAP.md` with the implemented behavior and verification evidence. Record any remaining staging and visual acceptance items.

T072 supports all tracks. Studio and initial Overview work can run in parallel. Journey filtering precedes the final visual comparison. Legacy retirement and Journey changes share backend integration fixtures, and Overview verification and retirement share workspace browser fixtures. Update each shared test file in sequence. Final checks follow all four stories.

## Phase 06 — Knowledge Hub

Scope and sequencing follow the [approved plan](plan.md#phase-06--knowledge-hub-implementation-plan).

- [X] T086 [P] [US1] Cover eligibility, owner access, exact totals, combined criteria, stable paging and source changes in `backend/test/postgres.test.ts`.
- [X] T087 [P] [US3] Exercise the default library, topic selection, responsive grid, keyboard drawer and source navigation in `frontend/e2e/knowledge.spec.ts`. Update the navigation expectation in `frontend/e2e/workspace.spec.ts`.
- [X] T088 [US1] Implement the protected collection in `backend/src/domain/knowledge.ts` and `controllers.ts` using the approved [DevelopmentSession learning, challenge and tag projection](data-model.md#phase-06-derived-entries).
- [X] T089 [US2] Integrate the fifth link and protected route in `frontend/src/app/Workspace.tsx` and `frontend/src/main.tsx`. Implement the searchable library, filters, metrics, responsive grid and paging in `frontend/src/features/knowledge/`.
- [X] T090 [US3] Add the accessible detail drawer, complete saved content, focus restoration and source-session navigation in `frontend/src/features/knowledge/`.
- [X] T091 Run the [Phase 06 verification](quickstart.md#phase-06-knowledge-hub-verification), inspect the three browser states, synchronize `docs/API.md`, `docs/ARCHITECTURE.md` and `docs/ROADMAP.md`, and report results for human acceptance. [Results and regression-suite gap](../../docs/ROADMAP.md#phase-06--knowledge-hub-verification)
