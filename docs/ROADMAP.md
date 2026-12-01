# DevTrail Roadmap

## Delivery status

| Package | Status |
| --- | --- |
| 01 · Backend core | PostgreSQL, owner authentication, and project and session management form the V2 base. |
| 02 · Owner workspace | The existing React sign-in, projects, sessions, and journey views are carried into V2. |
| V2 · Developer growth | The preserved baseline includes expanded sessions, growth records, analytics, timeline, reports, search, settings, manual authoring, GitHub integration, and the redesigned workspace. |
| Development Journey Release | The local checkout implements the approved release. Hosted CI and controlled staging remain open. |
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

Verification ran on 2026-12-01 against the built API, React workspace, Chromium, and isolated PostgreSQL 18 databases. The workspace follows the approved local references for Overview, Session Studio, and Journey. Overview puts six metrics above the activity calendar, Studio groups the session fields for review, and Journey draws connected stations with a keyboard-accessible inspector. [Design references](DevTrail-design-references/docs/design/README.md) [Release specification](../specs/003-development-journey-release/spec.md) · [Task checklist](../specs/003-development-journey-release/tasks.md)

| Acceptance criterion | Local evidence |
| --- | --- |
| SC-001 | With providers disabled, the owner created a project without a description, saved a project-and-date-only draft, and finalized a reviewed session. Validation and stale-write checks preserved stored data. |
| SC-002 | The fixture yielded 90 recorded minutes, three finalized sessions, two active days, and heatmap counts of two and one. The draft and its 120 minutes were excluded. Date and project scope, unmeasured duration, Istanbul midnight behavior, and historical streaks were checked. |
| SC-003 | All six summary measures and the activity chart appeared together. The final local connected run measured 62 ms from applying the fixture period to seeing the measures and chart. Keyboard activation of a heatmap day opened its finalized session list. |
| SC-004 | Controlled GitHub tests covered shared association, draft-only and cross-project eligibility, manual reuse, alternate starting SHA, ambiguous branch reconciliation after restart, and saved evidence after reassignment and disconnect. An anonymous live lookup verified a public repository ID and branch discovery. Private access and branch creation still need staging verification. |
| SC-005 | Fixture proposals covered all five supported fields, notes-only generation, and single-field review with duration and manual text preserved. Tests verified scope, blocked dispatch after consent revocation, validated evidence, handled refusal and cancellation, and checked stale revisions. Configured OpenAI staging remains open. |
| SC-006 | Daily and Weekly retained chronological source links and split Sunday from the following Monday. Chromium navigated 36 stations and loaded a 42-station history. Evolution reopened from storage, detected changed, moved, and unavailable sources, retained the previous result on failure, and refreshed without updating source sessions. |
| SC-007 | Chromium checked the four primary destinations and New Session, light and dark appearance, keyboard focus, station inspection, and the 320 CSS pixel layout. After final design alignment, six isolated Chromium checks exercised Overview, Session Studio, and Journey in dark mode at 1360 CSS pixels and light mode at 320. Each captured a screenshot and checked for horizontal overflow. The fixtures also checked the six metrics and square heatmap cells, five Studio fields, and keyboard station inspection with 36 stations. |
| SC-008 | The upgrade preserved optional descriptions, the retired status, technologies, an untitled final, a draft, Next Steps, growth associations, GitHub links, and the attachment digest. Browser verification reopened the restored history and checked the retained evidence after reassignment. |

The final local checks passed both locked installs, Prisma validation, TypeScript checks, frontend lint, and both production builds. All 23 regular backend tests, 40 PostgreSQL integration tests, 13 frontend unit tests, and 13 connected Chromium tests passed. The separate opt-in browser check passed against the restored historical fixture. Verification corrected an ambiguous Overview link assertion and a hosted timeline test that tried to interact before the requested page rendered. The frontend build completed with the existing React Flow directive warning. [Verification commands](../specs/003-development-journey-release/quickstart.md)

The dependency review updated `cross-spawn` to 7.1.2 in both lockfiles. Both npm audits reported zero vulnerabilities. Captured provider requests verified scoped consent and field limits. A diagnostic regression test verified that the OpenAI adapter logs only the generated trace ID, model, schema metadata, provider status, latency, retry count, outcome and aggregate usage fields. The PostgreSQL suite and a loopback TLS reverse-proxy smoke test verified trusted forwarding, Secure cookies, and rejection of plain HTTP and untrusted HTTPS forwarding. The loopback smoke also verified certificate validation, protected access, cache headers, and logout. [Dependency advisory](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)

Hosted workflow evidence is tracked on the release pull request. T032 remains open for the approved private GitHub fixture and its scoped read and write credentials, a staging OpenAI configuration with verified account data controls, and the deployment endpoint with production-equivalent TLS and proxy settings. [Task checklist](../specs/003-development-journey-release/tasks.md)

The two original migration files kept their SHA-256 checksums. Four forward migrations applied to the isolated historical fixture and the second deploy found no pending work. The six-row manifest matched before migration, after migration, and after restore, including IDs, timestamps, historical links, and attachment SHA-256. The fixture took 2.38 s to migrate, 0.31 s to back up, and 0.42 s to restore. Production duration depends on data size, lock contention, and infrastructure. [Migration and recovery procedure](DATABASE.md) · [Release rehearsal](../specs/003-development-journey-release/quickstart.md#migration-and-recovery-rehearsal)

### Phase 05 product refinement

The refinement delivers the existing release specification through the same application stack, stored records, and integration contracts. The audit inspected the Chromium workspace with an isolated PostgreSQL dataset and compared Overview, Session Studio, and Journey with their approved design references. [Design references](DevTrail-design-references/docs/design/README.md) · [Approved specification](../specs/003-development-journey-release/spec.md) · [Convergence tasks](../specs/003-development-journey-release/tasks.md#phase-12--convergence-for-phase-05-product-refinement)

| Area | Audit and implementation |
| --- | --- |
| Overview | The active project and date range were easy to lose, and the activity calendar offered many tab stops. The applied scope is visible and shareable. Trend and distribution links carry the selected dates and scope into finalized records. One tab stop enters the calendar and arrow keys move between its dates. |
| Projects | The default tab duplicated the Journey label and mixed current session history with secondary records. The project now leads with finalized activity, recent weeks, and session history. Each week opens its source records, and historical views are grouped within the project. |
| Session Studio | The editor separated context and proposal decisions from the writing flow. Studio keeps session fields beside on-demand GitHub and AI tools. Proposal previews show current text, proposed text, and evidence, and let the owner keep or apply individual fields. Session history makes drafts easy to reopen. |
| GitHub | A branch creation followed by a discovery failure could leave the previous branch's selection visible. Studio clears stale commit scope, retries discovery independently, and shows suggested, reusable, and saved evidence. Settings shows the server capabilities separately. |
| Development Journey | Date-only stations and a link out of Project Evolution offered little narrative context. Stations preview real work and open by pointer or keyboard. Inspectors link accomplishments and learning to original records and stay open when the selected station remains available after refresh. Project Evolution renders its chronological fallback in place and saved stages link back to their evidence. |
| Workspace | The mobile navigation allowed keyboard focus to reach the obscured content. The drawer keeps focus within it, returns focus when dismissed, and exposes a direct New Session action. Breadcrumbs, browser titles, and the command palette identify the current page and make destinations easier to reach. |

Local verification passed Prisma validation, both TypeScript checks and production builds, and frontend ESLint. It also passed 23 backend tests, 40 PostgreSQL integration tests, 13 frontend unit tests, 16 connected Chromium workflows, and the separate migrated-history browser test. The audit captured matched screenshots at 1440 CSS pixels in dark mode and checked the primary workspace at 320 CSS pixels in both themes. Chromium verified scoped metrics and drilldowns, manual drafting and finalization, Journey pointer and keyboard use, the saved Evolution fallback, and historical evidence after migration and reassignment. The existing React Flow build warning remains.

An anonymous live GitHub read connected `octocat/Hello-World`, discovered its default branch and three commits, and saved selected evidence in a local draft that was then reopened. Branch creation and outbound AI flows used fixture responses. Private GitHub reads and branch writes, a live OpenAI configuration with verified data controls, and production-equivalent staging HTTPS and trusted proxy behavior remain open under T032. [Draft PR #9](https://github.com/osama-aly-oa/DevTrail/pull/9) · [Verification guide](../specs/003-development-journey-release/quickstart.md)

## Foundation verification

The foundation review at `af6c5a8` checked the repository layout, Express startup, API health, common errors, and test infrastructure. Locked install, typechecking, four backend tests, the build, and HTTP smoke checks passed locally on 2026-11-26. The backend core and owner workspace extended that base with the PostgreSQL and Chromium suites used by V2. Earlier frontend evidence is recorded in `160af9b`.

## Approved delivery packages

Package 01 delivered the PostgreSQL backend for owner authentication, projects, and sessions. Package 02 delivered the owner workspace, Daily Timeline, and Project Journey Review. Package 03 covers engineering quality. Package 04 covers production release. [Package 01 specification](../specs/001-backend-core/spec.md) · [Package 02 specification](../specs/002-complete-frontend/spec.md)

### Package 01 verification

On 2026-11-26, locked installation, Prisma validation, typechecking, 12 regular tests, 26 PostgreSQL integration tests, and the build passed. Clean migration, owner provisioning, health, and sign-in passed for source and compiled entry points. On a fixture of 500 projects and 30,000 sessions, PostgreSQL selected the ordering indexes for project listing, session history, and project-reference lookup.

### Package 02 verification

On 2026-11-26, locked installs, frontend lint, typechecking, eight frontend unit tests, both builds, and the backend verification suite passed. Six Chromium journeys covered authentication, CSRF recovery, project and session management, history filters and navigation, read-error recovery, and the 320 CSS pixel layout. The development proxy passed health and sign-in smoke checks.

## Release limits and open checks

- Verify private GitHub reads and explicit branch creation in a selected staging repository. Verify OpenAI model behavior, usage and account data controls with synthetic inputs. The local provider tests used fixtures.
- Run deployment smoke checks with real HTTPS and trusted proxy configuration. Browser PDF output depends on the selected browser and print settings.
- Legacy GitHub synchronization provides a recent activity window for the default branch and recently updated pull requests. Session branch discovery also uses a bounded recent window.
- Data export is a JSON record snapshot. Attachment binaries are downloaded separately, and complete operational backups remain the database owner's responsibility.
- Search uses bounded database matching. Analytics are computed for the selected scope from canonical records. Large-dataset query performance remains a deployment check.

[Setup and operation](../README.md) · [Requirements](REQUIREMENTS.md)
