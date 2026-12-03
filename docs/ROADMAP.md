# DevTrail Roadmap

## Delivery status

| Package | Status |
| --- | --- |
| 01 · Backend core | PostgreSQL, owner authentication, and project and session management form the V2 base. |
| 02 · Owner workspace | The existing React sign-in, projects, sessions, and journey views are carried into V2. |
| V2 · Developer growth | The preserved baseline includes expanded sessions, growth records, analytics, timeline, reports, search, settings, manual authoring, GitHub integration, and the redesigned workspace. |
| Development Journey Release | The local checkout implements the approved release. Hosted CI and controlled staging remain open. |
| Phase 05 · Mock AI demonstration | Revised scope and implementation approved on 2026-12-02. Studio, Evolution, and insight previews use the in-process provider. [Phase 05 status](#phase-05--comprehensive-mock-ai-experience-and-repository-cleanup) |
| Phase 06 · Knowledge Hub | Implemented locally and ready for human product acceptance. [Verification](#phase-06--knowledge-hub-verification) |
| MVP finalization | Session-centered workflows, count-based Overview, and filtered Journey are implemented. Visual acceptance and remote staging remain open. [MVP verification](#mvp-finalization-verification) |
| Production release | Deployment, remote CI verification, and independent review remain pending. |

The V2 baseline was developed on `feat/devtrail-v2` from `e3a7f47` and carries forward the Package 02 frontend from `160af9b`. Individual product requirements and acceptance criteria are subject to human review and approval. [V2 baseline behavior](REQUIREMENTS.md#preserved-v2-baseline-under-review)

## Local verification

The application checks were rerun on 2026-11-28 after resolving the PR #7 merge conflicts. The live public GitHub API result is from earlier V2 verification.

| Check | Evidence |
| --- | --- |
| Backend regular checks | 14 automated tests passed. Typechecking, Prisma schema validation, and the production build passed. |
| PostgreSQL integration | 33 tests passed on PostgreSQL 18 in a dedicated test database. Coverage includes fresh installation, in-place upgrade, session persistence across restart, atomic rejection of future dates, growth records, analytics, and authenticated GitHub routes with mocked upstream responses. The removed AI routes returned 404. |
| Frontend regular checks | Lint, TypeScript checks, 12 automated tests, and the production build passed. |
| GitHub | Controlled mocks verified pagination, throttling, deduplication, session linking, and failed refresh behavior. A real read-only public GitHub API check imported 3 commits and 90 pull requests from `octocat/Hello-World` through the client and correctly reported truncated history. |
| Browser | Eight Chromium journeys passed against PostgreSQL 18. Coverage includes manually saving a session, an insight with linked evidence, and a report from scratch. The existing report builder and Markdown and PDF exports passed. Primary workspace screens were checked at 320 CSS pixels. |
| CI | Backend and frontend workflows are configured. GitHub records hosted runs on PR #7. |

[Backend workflow](../.github/workflows/backend-ci.yml) · [Frontend workflow](../.github/workflows/frontend-ci.yml) · [PR #7 checks](https://github.com/osama-aly-oa/DevTrail/pull/7/checks)

## Development Journey Release verification

Verification ran on 2026-12-01 against the built API, React workspace, Chromium, and isolated PostgreSQL 18 databases. The workspace follows the approved local references for Overview, Session Studio, and Journey. Overview puts six metrics above the activity calendar, Studio groups the session fields for review, and Journey draws connected stations with a keyboard-accessible inspector. [Design references](https://github.com/osama-aly-oa/DevTrail/blob/aa2ce6c19f264c22b7935a4b3142e8fcd9192922/docs/DevTrail-design-references/docs/design/README.md) [Release specification](../specs/003-development-journey-release/spec.md) · [Task checklist](../specs/003-development-journey-release/tasks.md)

| Acceptance criterion | Local evidence |
| --- | --- |
| SC-001 | With providers disabled, the owner created a project without a description, saved a project-and-date-only draft, and finalized a reviewed session. Validation and stale-write checks preserved stored data. |
| SC-002 | The fixture yielded 90 recorded minutes, three finalized sessions, two active days, and heatmap counts of two and one. The draft and its 120 minutes were excluded. Date and project scope, unmeasured duration, Istanbul midnight behavior, and historical streaks were checked. |
| SC-003 | All six summary measures and the activity chart appeared together. The final local connected run measured 62 ms from applying the fixture period to seeing the measures and chart. Keyboard activation of a heatmap day opened its finalized session list. |
| SC-004 | Controlled GitHub tests covered shared association, draft-only and cross-project eligibility, manual reuse, alternate starting SHA, ambiguous branch reconciliation after restart, and saved evidence after reassignment and disconnect. An anonymous live lookup verified a public repository ID and branch discovery. Private access and branch creation still need staging verification. |
| SC-005 | Fixture proposals covered all five supported fields, notes-only generation, and single-field review with duration and manual text preserved. Tests verified scope, blocked dispatch after consent revocation, validated evidence, handled refusal and cancellation, and checked stale revisions. [Historical Ollama verification](#historical-phase-05-ollama-verification) |
| SC-006 | Daily and Weekly retained chronological source links and split Sunday from the following Monday. Chromium navigated 36 stations and loaded a 42-station history. Evolution reopened from storage, detected changed, moved, and unavailable sources, retained the previous result on failure, and refreshed without updating source sessions. |
| SC-007 | Chromium checked the four primary destinations and New Session, light and dark appearance, keyboard focus, station inspection, and the 320 CSS pixel layout. After final design alignment, six isolated Chromium checks exercised Overview, Session Studio, and Journey in dark mode at 1360 CSS pixels and light mode at 320. Each captured a screenshot and checked for horizontal overflow. The fixtures also checked the six metrics and square heatmap cells, five Studio fields, and keyboard station inspection with 36 stations. |
| SC-008 | The upgrade preserved optional descriptions, the retired status, technologies, an untitled final, a draft, Next Steps, growth associations, GitHub links, and the attachment digest. Browser verification reopened the restored history and checked the retained evidence after reassignment. |

The final local checks passed both locked installs, Prisma validation, TypeScript checks, frontend lint, and both production builds. All 23 regular backend tests, 40 PostgreSQL integration tests, 13 frontend unit tests, and 13 connected Chromium tests passed. The separate opt-in browser check passed against the restored historical fixture. Verification corrected an ambiguous Overview link assertion and a hosted timeline test that tried to interact before the requested page rendered. The frontend build completed with the existing React Flow directive warning. [Verification commands](../specs/003-development-journey-release/quickstart.md)

The dependency review updated `cross-spawn` to 7.1.2 in both lockfiles. Both npm audits reported zero vulnerabilities. Captured provider requests verified scoped consent and field limits. A diagnostic regression test verified that the OpenAI adapter logs only the generated trace ID, model, schema metadata, provider status, latency, retry count, outcome and aggregate usage fields. The PostgreSQL suite and a loopback TLS reverse-proxy smoke test verified trusted forwarding, Secure cookies, and rejection of plain HTTP and untrusted HTTPS forwarding. The loopback smoke also verified certificate validation, protected access, cache headers, and logout. [Dependency advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)

Hosted workflow evidence is tracked on the release pull request. T032 remains open for the approved private GitHub fixture and its scoped read and write credentials, and for a deployment endpoint with production-equivalent TLS and proxy settings. [MVP verification](#mvp-finalization-verification) · [Task checklist](../specs/003-development-journey-release/tasks.md)

The two original migration files kept their SHA-256 checksums. Four forward migrations applied to the isolated historical fixture and the second deploy found no pending work. The six-row manifest matched before migration, after migration, and after restore, including IDs, timestamps, historical links, and attachment SHA-256. The fixture took 2.38 s to migrate, 0.31 s to back up, and 0.42 s to restore. Production duration depends on data size, lock contention, and infrastructure. [Migration and recovery procedure](DATABASE.md) · [Release rehearsal](../specs/003-development-journey-release/quickstart.md#migration-and-recovery-rehearsal)

### Phase 05 product refinement

The refinement delivers the existing release specification through the same application stack, stored records, and integration contracts. The audit inspected the Chromium workspace with an isolated PostgreSQL dataset and compared Overview, Session Studio, and Journey with their approved design references. [Design references](https://github.com/osama-aly-oa/DevTrail/blob/aa2ce6c19f264c22b7935a4b3142e8fcd9192922/docs/DevTrail-design-references/docs/design/README.md) · [Approved specification](../specs/003-development-journey-release/spec.md) · [Convergence tasks](../specs/003-development-journey-release/tasks.md#phase-12--convergence-for-phase-05-product-refinement)

| Area | Audit and implementation |
| --- | --- |
| Overview | The active project and date range were easy to lose, and the activity calendar offered many tab stops. The applied scope is visible and shareable. Trend and distribution links carry the selected dates and scope into finalized records. One tab stop enters the calendar and arrow keys move between its dates. |
| Projects | The default tab duplicated the Journey label and mixed current session history with secondary records. The project now leads with finalized activity, recent weeks, and session history. Each week opens its source records, and historical views are grouped within the project. |
| Session Studio | The editor separated context and proposal decisions from the writing flow. Studio keeps session fields beside on-demand GitHub and AI tools. Proposal previews show current text, proposed text, and evidence, and let the owner keep or apply individual fields. Session history makes drafts easy to reopen. |
| GitHub | A branch creation followed by a discovery failure could leave the previous branch's selection visible. Studio clears stale commit scope, retries discovery independently, and shows suggested, reusable, and saved evidence. Settings shows the server capabilities separately. |
| Development Journey | Date-only stations and a link out of Project Evolution offered little narrative context. Stations preview real work and open by pointer or keyboard. Inspectors link accomplishments and learning to original records and stay open when the selected station remains available after refresh. Project Evolution renders its chronological fallback in place and saved stages link back to their evidence. |
| Workspace | The mobile navigation allowed keyboard focus to reach the obscured content. The drawer keeps focus within it, returns focus when dismissed, and exposes a direct New Session action. Breadcrumbs, browser titles, and the command palette identify the current page and make destinations easier to reach. |

Local verification passed Prisma validation, both TypeScript checks and production builds, and frontend ESLint. It also passed 23 backend tests, 40 PostgreSQL integration tests, 13 frontend unit tests, 16 connected Chromium workflows, and the separate migrated-history browser test. The audit captured matched screenshots at 1440 CSS pixels in dark mode and checked the primary workspace at 320 CSS pixels in both themes. Chromium verified scoped metrics and drilldowns, manual drafting and finalization, Journey pointer and keyboard use, the saved Evolution fallback, and historical evidence after migration and reassignment. The existing React Flow build warning remains.

An anonymous live GitHub read connected `octocat/Hello-World`, discovered its default branch and three commits, and saved selected evidence in a local draft that was then reopened. Branch creation and outbound AI flows used fixture responses at this checkpoint. Private GitHub reads and branch writes and production-equivalent staging HTTPS and trusted proxy behavior remain open under T032. [Draft PR #9](https://github.com/osama-aly-oa/DevTrail/pull/9) · [Verification guide](../specs/003-development-journey-release/quickstart.md)

#### Visual reference alignment

The desktop exports govern the workspace shell, Overview, Session Studio, and Journey. Chromium comparisons used the exported 1280 CSS-pixel desktop shell with a 1024 CSS-pixel viewport. The three export image widths are 1157, 1350, and 1600 pixels. The comparisons preserve those respective scales and align the top of each page. The shell measures 288 CSS pixels, up from 240. Chromium loaded the locally served Inter font and rendered all three pages at 320 CSS pixels without page-level horizontal overflow. [Visual references](https://github.com/osama-aly-oa/DevTrail/blob/aa2ce6c19f264c22b7935a4b3142e8fcd9192922/docs/DevTrail-design-references/docs/design/README.md)

Visual differences remain. Overview follows the chosen period and shows the approved statistics and actual records, so activity density and card contents vary. Studio displays editable fields and the runtime states of GitHub and AI. Journey draws the route from actual stations and loads the inspector from selected evidence. The sample telemetry, identity, and privacy claims are specific to the exports. The references provide a desktop dark state. Light and narrow layouts were checked for usability and overflow.

## Foundation verification

The foundation review at `af6c5a8` checked the repository layout, Express startup, API health, common errors, and test infrastructure. Locked install, typechecking, four backend tests, the build, and HTTP smoke checks passed locally on 2026-11-26. The backend core and owner workspace extended that base with the PostgreSQL and Chromium suites used by V2. Earlier frontend evidence is recorded in `160af9b`.

## Approved delivery packages

Package 01 delivered the PostgreSQL backend for owner authentication, projects, and sessions. Package 02 delivered the owner workspace, Daily Timeline, and Project Journey Review. Package 03 covers engineering quality. Package 04 covers production release. [Package 01 specification](../specs/001-backend-core/spec.md) · [Package 02 specification](../specs/002-complete-frontend/spec.md)

### Package 01 verification

On 2026-11-26, locked installation, Prisma validation, typechecking, 12 regular tests, 26 PostgreSQL integration tests, and the build passed. Clean migration, owner provisioning, health, and sign-in passed for source and compiled entry points. On a fixture of 500 projects and 30,000 sessions, PostgreSQL selected the ordering indexes for project listing, session history, and project-reference lookup.

### Package 02 verification

On 2026-11-26, locked installs, frontend lint, typechecking, eight frontend unit tests, both builds, and the backend verification suite passed. Six Chromium journeys covered authentication, CSRF recovery, project and session management, history filters and navigation, read-error recovery, and the 320 CSS pixel layout. The development proxy passed health and sign-in smoke checks.

## Release limits and open checks

- Verify private GitHub reads and explicit branch creation in a selected staging repository.
- Run deployment smoke checks with real HTTPS and trusted proxy configuration. Browser PDF output depends on the selected browser and print settings.
- Legacy GitHub synchronization provides a recent activity window for the default branch and recently updated pull requests. Session branch discovery also uses a bounded recent window.
- Data export is a JSON record snapshot. Attachment binaries are downloaded separately, and complete operational backups remain the database owner's responsibility.
- Search uses bounded database matching. Analytics are computed for the selected scope from canonical records. Large-dataset query performance remains a deployment check.

[Setup and operation](../README.md) · [Requirements](REQUIREMENTS.md)

## Phase 05 — Comprehensive Mock AI experience and repository cleanup

The product owner approved the Mock AI demonstration scope and authorized implementation on 2026-12-02. The release supplies contextual assistance in Session Studio, projects, the workspace, and Project Evolution using stored DevTrail records. The approved interface is the visual acceptance baseline. [Revised specification](../specs/003-development-journey-release/spec.md#phase-05--comprehensive-mock-ai-experience-and-repository-cleanup) · [Approved plan](../specs/003-development-journey-release/plan.md#phase-05--mock-ai-implementation-plan)

The repository audit found the relevant committed work already incorporated in `003-development-journey-release`. The working tree contains existing design changes and local font assets to preserve. Cleanup stopped the verified DevTrail-only Ollama process and removed its portable runtime, model cache, benchmark directory, and provider logs. Three obsolete OpenAI configuration entries were removed from the ignored backend environment file. PostgreSQL data and prior browser evidence were preserved. A read-only query confirmed the historical Ollama consent migration is applied in the configured local database and matches the workspace SQL checksum.

The pre-implementation baseline covers 52 Chromium captures across 13 screens and states at 1440 × 1080 and 320 × 800 in both themes. Forty-four captures use a connected isolated PostgreSQL 18 workspace. Eight use labelled fixture responses for the existing Studio proposal and Evolution stage inspector layouts. No captured state overflowed horizontally.

Phase 05 moved AI generation in process. At that checkpoint Studio still proposed Work Focus. Project and Overview suggestions used existing content slots, the Insights draft showed a fuller suggestion as placeholder text, and Evolution used finalized sessions with saved sources, exact recorded durations, and chronological fallback. [Mock AI contract](../specs/003-development-journey-release/contracts/mock-ai.md)

### Mock AI verification

The running local workspace generated a Studio preview from the input `Test` with HTTP 200 and reported `simulated` in integration status. Connected Chromium and PostgreSQL checks used isolated data. The browser checks exercised the following controls.

| Surface | Controls and evidence |
| --- | --- |
| Studio | Open documentation, edit notes, select a target, generate all, regenerate a field, cancel, retry availability, keep or dismiss proposed text, use one or all, and undo. The real provider saved a reviewed draft, persisted edited text and work focus, and reopened and finalized it with the original 27 minutes. |
| GitHub context | Selected and stored commit evidence and compatible older discovery tokens produced scoped previews while the backend fetch was blocked. Saved context remained available. Independent anonymous GitHub metadata, branch head, and commit discovery succeeded for the public `octocat/Spoon-Knife` fixture. |
| Private authorization | Toggling the private-notes checkbox, authorizing, and revoking in the connected browser produced the expected Studio sequence 403, 200, 403. Project Evolution generated after its separate authorization and kept its saved stages after a revoked refresh returned 403. |
| Evolution | Generate, refresh, cancel, open a stage, follow a source, reopen saved stages, and use chronological fallback. The connected fixture produced 39 recorded minutes across three finalized sessions, including one unmeasured duration. A 100-minute draft stayed outside the result. |
| Overview, projects, and Insights | Changing project or date scope produced distinct recommendations. Project Insights and the existing edit-draft field surfaced the same scoped evidence while saved insights remained available. Empty scopes gave logging guidance. Settings identified assistance as simulated. The approved layout has no standalone Assistant or Insights regeneration action. |

On the screenshot fixture, Compiler Lab recorded 189 minutes across three finalized sessions and the provider suggested a small repeatable test for error locations. Atlas Events recorded 92 minutes across two finalized sessions and received a focused check for query latency. Eight repeated Studio actions produced seven distinct proposal sets with the same input facts. The connected browser smoke checks observed only same-origin requests. The PostgreSQL test independently blocked the backend fetch function during generation from selected and stored GitHub evidence.

Backend type checking, production build, and 24 tests passed. PostgreSQL 18 passed all 43 integration tests. Fresh and repeat migration deployment and schema validation passed. The upgrade fixture retained historical grants, session records, and attachments. Frontend linting, type checking, production build, 13 unit tests, and 19 connected Chromium workflows passed. The production frontend build emitted an upstream React Compiler runtime directive warning. Private remote GitHub access, branch-write staging, and production-equivalent HTTPS remain tracked by T032.

The matched desktop and 320-pixel captures in both themes produced 52 comparisons. Viewports, page widths, sidebar bounds, headings, and main bounds matched in every pair. Seventeen pairs were pixel-identical. New copy, simulated content, and rendering variance accounted for pixel differences. The comparison reused the approved checkout styling and added no CSS or visual components. Eight matched captures used the same controlled preview or inspector state for comparison. The final browser run also produced a separate live Studio screenshot. [Verification procedure](../specs/003-development-journey-release/quickstart.md#phase-05--mock-ai-verification)

## Historical Phase 05 Ollama verification

The earlier integration was verified locally on 2026-12-02. Ollama 0.40.19 used Qwen2.5-Coder 7B Instruct Q4_K_M at 4K context on an RTX 3060 Laptop GPU. Browser actions took 7.1 to 14.5 seconds across Studio generation, per-field regeneration, and Evolution generation and refresh. Peak sampled GPU memory was 4,143 MiB. Post-run checks found zero resident models.

The Studio browser check used a public GitHub commit and saved the selected SHA and original 27-minute duration after the owner corrected an inaccurate README description. Notes-only generation preserved existing owner text. Evolution linked three finalized source sessions exactly once and preserved the total of 39 measured minutes. Prior checks covered outdated results, refresh, cancellation, provider failure and retention of saved results.

The earlier checkout passed Prisma validation, frontend lint, both builds and type checks, 33 backend tests, 42 PostgreSQL integration tests, 14 frontend unit tests, and 16 Chromium regression workflows. Fresh and repeat migration deploys and the historical OpenAI grant upgrade passed on isolated PostgreSQL 18. Those results describe the superseded integration. [Current Phase 05 acceptance](#phase-05--comprehensive-mock-ai-experience-and-repository-cleanup)

## MVP finalization verification

The release branch implements the approved session-centered workflows. Standalone reflection, challenge, resolution, and knowledge verification are retired. Session detail and project history expose linked historical notes. Settings export preserves original rows with or without a session link. The one forward data migration copies unambiguous eligible notes into empty session fields and retains the originals, timestamps, and links. Migration verification used isolated PostgreSQL fixtures, including one created before the newer migrations. [Acceptance criteria](../specs/003-development-journey-release/spec.md#mvp-finalization-and-product-simplification) · [Data compatibility](../specs/003-development-journey-release/data-model.md#mvp-finalization-data-and-compatibility)

| Check | Local result |
| --- | --- |
| Backend | 24 unit tests and 44 PostgreSQL integration tests passed. Prisma validation, fresh and repeated migration deploy, migration status, TypeScript and the production build passed. Upgrade fixtures retained old rows, session links, attachments, and prior migration checksums. |
| Frontend | 14 unit tests, 21 regular connected Chromium tests, and the separate migrated-history browser test passed. ESLint, TypeScript, and the production build passed. The Vite build reported the existing React Compiler directive warning. |
| Studio, Mock AI, and GitHub | Connected a synthetic project to the public `octocat/Spoon-Knife` repository from the browser, selected `main` and one commit, generated learning and challenge proposals, edited and approved text, and finalized and reopened the session with the original 18 minutes. Local integration coverage separately blocked network fetches during Mock AI generation and covered private scope, Project Insights, Overview Insights, and Evolution. |
| Overview | The empty workspace, Year default, explicit Month, Week and custom date queries, project scoping, fixed levels from 0 through 4+, draft exclusion, and keyboard day drilldown passed in connected Chromium. |
| Journey | Four activity filters across all three modes, chronological fallback, saved stages, links, project switching, and keyboard navigation passed. Verified drag-to-pan, zoom in and out, fit, focus, and the minimap in a fixture exercised at 36 and 42 stations. |
| Historical access | Connected Chromium opened archived text from a related session and exported an unlinked original. The historical upgrade browser verified a preserved attachment hash, GitHub evidence, and next steps after session reassignment. |

The local evidence uses 36 matched screenshots before and 36 after, with Daily, Weekly, and Evolution at desktop and 320 CSS pixels in both themes. Each capture used equivalent isolated fixtures with seven stations and checked the requested inspector state and document width. The before captures were recreated from the preserved pre-change frontend build. Viewport metadata and screenshots are in `build/mvp-finalization/before/` and `build/mvp-finalization/after/`. At the matched reference scale, the Evolution canvas starts near y=289 compared with y=233 in the approved PNG. The compact saved-state and refresh controls account for most of the remaining gap. The card text, station emphasis, and inspector tree also reflect the real data and additional activity sections. Final visual acceptance, hosted CI against these changes, private GitHub staging, and production-equivalent HTTPS remain open. [Journey V2 reference](https://github.com/osama-aly-oa/DevTrail/blob/aa2ce6c19f264c22b7935a4b3142e8fcd9192922/docs/DevTrail-design-references/docs/design/references/journey/screen.png)

### Final Session Studio refinements

Connected Chromium verified that Work Focus is absent from Create, Edit, View, and proposal review. Mock AI produced all seven requested fields. Applying suggestions populated technologies, tags, and existing activity categories while preserving manual selections and reference links. The browser tests reviewed, edited, saved, finalized, and reopened a generated draft and exercised manual session creation and editing. The migrated-history check reopened and edited an untitled legacy session. A database query confirmed its original Work Focus and other notes remained stored after the edit.

Prisma validation, both TypeScript checks and builds, frontend ESLint, 25 backend tests, 45 PostgreSQL integration tests, and 14 frontend tests passed. In the full Chromium suite, 21 workflows passed on the first attempt and an existing Evolution source-link test passed on retry. All five Studio workflows and the migrated-history check passed against the final build. [Studio verification procedure](../specs/003-development-journey-release/quickstart.md#live-browser-workflows)

## Phase 06 — Knowledge Hub verification

Knowledge Hub is the fifth sidebar destination. The owner-only collection derives entries and topics directly from saved fields on finalized sessions. Search, project, type, topic and dates combine before paging. The library revalidates on route entry and window focus. [Specification](../specs/003-development-journey-release/spec.md#phase-06--knowledge-hub) · [API](API.md#knowledge-hub)

- Prisma validation, 26 backend unit tests, 48 PostgreSQL integration tests, 14 frontend unit tests, frontend ESLint, both TypeScript checks and both production builds passed. Vite emitted the previously recorded React Compiler directive warning.
- Two full connected Chromium runs each passed 27 of 28 tests. The existing Journey Evolution test timed out waiting for its exact source-link label on both runs. The inspector showed the matching source in its Sources section. The Journey test and implementation were outside Phase 06 changes.
- All three Knowledge Hub Chromium tests passed against the final build. Captures in `build/phase06/` show the default, active-topic and detail-drawer states in dark mode and the library and drawer at 320 CSS pixels in light mode. Browser assertions checked three, two and one columns at widths of 1440, 1000 and 320 CSS pixels. The page retains the DevTrail shell, uses inclusive start and end date fields and reuses Previous and Next pagination. The drawer renders saved Markdown and links to the original session.

## Final engineering audit

The 2026-12-03 audit covered the release working tree on `003-development-journey-release` at base commit `aa2ce6c`, including the existing uncommitted product refinements. The layered backend, React workspace, public API behavior, and visual design were preserved.

### Findings and remediation

| Severity | Root cause | Resolution |
| --- | --- | --- |
| Medium | Saving a refreshed selection on the same GitHub branch replaced its commits while retaining the old public visibility. After disconnection, local AI could treat the newly fetched private evidence as public. | A save now records private visibility if any verified source of classification requires it. The PostgreSQL regression verifies that saved evidence still requires consent after disconnection. |
| Medium | Manual session lineage writes silently truncated private source identifiers at the existing per-field limit. | The API rejects an over-limit write atomically. A PostgreSQL regression verifies that stored notes, revision, and source identifiers survive the rejection. |
| Medium | The Prisma model omitted two consent foreign keys and represented the binding revision sequence differently from PostgreSQL. Prisma proposed changes to the database when comparing the schemas. | The model now matches the existing consent relations and sequence. The final Prisma diff reported no differences. |
| Medium | GitHub read calls had only the surrounding operation deadline on some paths. | The client enforces the five-second read deadline, preserves caller cancellation, and bounds branch preflight separately from the creation request and reconciliation. |
| Low | The opt-in historical browser test still used the retired project Roadmap menu. An Evolution test also timed out while reloading the workspace to switch projects. | Historical milestones are tested through Search and the standalone Roadmap. Evolution uses the project selector and checks the URL and generation eligibility. |
| Low | Links to approved design files pointed to directories removed from the current working tree. | The 21 links now point to the versioned copies of the 11 assets referenced by the release. |

### Security and data integrity

- Owner-only routes, Argon2id provisioning, fixed session expiry and session ID rotation, origin and CSRF enforcement, sanitized JSON errors, safe attachment downloads, and the same-origin browser API were checked. The HTTPS proxy smoke verified the certificate, host-only Secure and HttpOnly cookie, SameSite, cache headers, untrusted forwarding rejection, and logout.
- Prisma client generation and validation passed. Fresh deploy, repeat deploy, and the historical upgrade passed on isolated PostgreSQL 18. All nine migration checksums matched in the fresh and upgraded fixtures. The synthetic backup and restore preserved the history manifest and attachment SHA-256. Only the Prisma model changed.
- Both npm dependency audits reported zero vulnerabilities. A credential-pattern scan of 228 versionable text files found zero matches.
- The live GitHub smoke used anonymous reads against `octocat/Hello-World`. DevTrail found three branches and three commits, saved a selected commit to a local draft, and reopened it. Private access, branch writes, and receipt reconciliation were exercised with controlled GitHub responses. The approved in-process Mock AI implementation exercised real application code and persistence in Studio, Evolution, and insights. Mock AI made no external provider calls.

### Functional and automated verification

| Check | Passed | Failed |
| --- | ---: | ---: |
| Backend Vitest | 27 | 0 |
| PostgreSQL integration | 50 | 0 |
| Frontend Vitest | 14 | 0 |
| Connected Chromium | 30 | 0 |
| Opt-in migrated-history Chromium | 1 | 0 |

Frontend ESLint, both TypeScript checks and production builds, and `git diff --check` passed. Chromium covered authentication, project management, Overview, analytics drilldowns, Studio drafts and finalization, reviewed AI proposals, Journey modes, Knowledge Hub, Learning Outcomes, Challenges, keyboard navigation, and both themes. The migrated-history workflow verified the retained Work Focus and Next Steps in PostgreSQL after reassignment, along with original GitHub and attachment evidence in the workspace.

### Files changed during the audit

- `backend/prisma/schema.prisma` aligns the Prisma model with the existing PostgreSQL sequence and consent relationships.
- `backend/src/domain/ai.ts` and the GitHub client, context, and workspace modules preserve privacy classification and lineage and enforce read budgets.
- `backend/test/integrations.test.ts` and `backend/test/postgres.test.ts` cover the confirmed timeout and data integrity regressions.
- `frontend/e2e/journey.spec.ts` and `frontend/e2e/workspace.spec.ts` exercise the approved project selector and historical navigation paths.
- The requirements, roadmap, and release specification and research notes restore links to archived approved design assets and record the verification evidence.

### Release limits and Git status

- T032 stays open for hosted CI on the eventual release revision, private GitHub reads and explicit branch creation with scoped credentials, and production-equivalent HTTPS and trusted proxy staging. The earlier OpenAI staging requirement was superseded by Mock AI. [T032 task](../specs/003-development-journey-release/tasks.md#phase-11--cross-cutting-verification-and-release-handoff)
- The existing Vite module-directive warning remains. Project Challenges loads the existing project session pages and filters them in the client. Production-sized analytics, Knowledge Hub queries, and long project histories still need measurement. The privacy fix applies on writes. Historical visibility values already stored before the fix do not establish what the repository visibility was when each commit was fetched.
- The local branch and tracked upstream are at `aa2ce6c`, with pre-existing refinements and audit changes in the working tree. PR #9 is open and draft. Its two successful hosted checks apply to that commit. [Pull request checks](https://github.com/osama-aly-oa/DevTrail/pull/9/checks)

**CONDITIONALLY READY**

## v1.0.0 release preparation

Final local verification on 2026-12-03 used Node.js 26.13.1, npm 10.8.3, PostgreSQL 18 and Chromium. PostgreSQL and Chromium ran on separate synthetic databases. The release commits retain the approved runtime and design changes from the audit.

| Verification | Result |
| --- | --- |
| Backend | Prisma validation, TypeScript and production build passed. Vitest passed 27/27 unit and HTTP tests. |
| PostgreSQL | 50/50 integration tests passed, including historical data and forward-upgrade coverage. Fresh deploy applied all nine migrations. Repeat deploy found none pending and migration status was up to date. Fresh and restored fixtures matched all nine SQL SHA-256 checksums. The fresh schema matched Prisma. The audit records the separate backup and restore rehearsal. |
| Frontend | ESLint, TypeScript and production build passed. Vitest passed 14/14 tests. Vite still reports the React Compiler runtime `use no memo` directive warning. |
| Connected Chromium | 30/30 workflows passed on the first full run. The separate migrated-history test passed 1/1 when run alone after Vite blocked a second preview process. The check covered the attachment digest, saved GitHub evidence, and reassignment of a legacy session. |
| Local HTTPS | The loopback reverse proxy passed certificate validation, direct HTTP and untrusted forwarding rejection, host-only Secure and HttpOnly cookie flags, SameSite, `no-store`, protected access and logout. |
| Live external read | Anonymous GitHub reads returned three branches and three commits from `octocat/Hello-World`. A synthetic local draft retained one selected commit when reopened. |
| Controlled integration responses | Private GitHub reads and branch creation, idempotency, reconciliation and failures were exercised with fixtures. Mock AI flows ran in-process and were covered in backend and browser verification. |
| Package advisories | Both `npm audit` runs reported zero vulnerabilities. |

The four README screenshots show the built product with synthetic data. The current Stitch exports are tracked alongside the specification. Superseded design export paths were removed from the release tree and the approved assets remain retrievable at the pinned historical revision. The OpenAI adapter was retired under the revised Phase 05 scope. The release index scan found no matching credential patterns, local credential values, or generated or private file types in 237 files. All 239 checked local and pinned design links resolved. [Screenshots](../README.md#screenshots) · [Approved design references](../specs/003-development-journey-release/spec.md#approved-design-references) · [Release notes](RELEASE_NOTES.md)

### Historical GitHub evidence

An older save could replace the selected commits on an existing context without changing its stored public label. The audit fix marks refreshed evidence private if the repository, signed selection, or binding classifies it as private. Older rows can still carry a public label even when their saved text came from a private repository. A disconnected or replaced binding can leave the application without an independent classification at read time. Current GitHub visibility alone cannot prove what was authorized when those snapshots were taken.

Authenticated owner-only routes and `no-store` limit access through the API. Studio and Evolution enforce scoped authorization for known private evidence, and unscoped AI history and insights filter out known private or explicitly unknown sources. These checks can still accept a misleading stored public label. Mock AI processes input locally, so the released generation path sends no evidence to an external AI provider. Uncertain text may still surface to the authenticated owner in generated proposals, stages, or insights outside the intended consent scope. Derived content may be disclosed if the owner shares it or exports it. The audit did not establish that any historical snapshot leaked to another party.

Production use with existing GitHub history requires an authorized assessment of affected snapshots and derived content. Use trustworthy historical provenance where available and treat unverifiable rows as restricted until a human approves their disposition. Any persistent reclassification or additional runtime handling requires a separate approved change. Use synthetic or independently verified public evidence for academic and portfolio demonstrations.

### Remaining gates

| Gate | Status |
| --- | --- |
| Hosted CI | Backend and Frontend CI passed on the previous PR head `aa2ce6c`. Both must pass on the exact final release SHA after push approval. |
| Private GitHub access and explicit branch write | Open. No authorized private fixture and scoped DevTrail read and write credentials were available. Verify the write opt-in and the created ref's starting SHA in the approved fixture. |
| Production-equivalent HTTPS and trusted proxy | Open. The loopback check covers application behavior, and the staging endpoint and proxy configuration were unavailable for verification. |
| Historical GitHub visibility | Open for production use with historical evidence. Owner authentication and local processing limit exposure, and the consent gap remains possible. |
| External AI provider | Outside the approved release scope. Phase 05 approves Mock AI and supersedes real-provider staging. |

T032 stays open for the outstanding gates. Academic and portfolio delivery is ready for review using synthetic data. Production deployment remains gated. [T032](../specs/003-development-journey-release/tasks.md#phase-11--cross-cutting-verification-and-release-handoff) · [PR #9 checks](https://github.com/osama-aly-oa/DevTrail/pull/9/checks)

### Non-blocking technical debt

- Track the existing Vite warning for the upstream React Compiler runtime directive.
- Project Challenges reads the existing project session pages and filters on the client. Measure long histories before changing pagination or query behavior.
- Measure analytics, Knowledge Hub, and Journey against production-sized datasets before proposing performance work.
