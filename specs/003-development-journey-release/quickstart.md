# Quickstart and Release Verification

Use this guide with the existing [repository instructions](../../README.md#verification) and [CI workflows](../../.github/workflows/backend-ci.yml) · [Frontend CI](../../.github/workflows/frontend-ci.yml). Capture the visual baseline before implementation. Run final acceptance checks after the approved changes are implemented.

## Prerequisites

- Use Node.js 26.13.1, npm 10.8.3, and PostgreSQL 18 with UTF-8 and ICU. Use separate disposable `devtrail_test_*` databases for PostgreSQL integration and browser verification. Do not point either suite at the application database.
- Configure the existing backend settings through safe local environment storage. Keep database URLs, session secrets, and passwords out of the command log and test evidence. Set `TEST_DATABASE_URL` without schema/options parameters for the integration suite. For browsers, provide `E2E_DATABASE_URL`, `E2E_OWNER_USERNAME` and `E2E_OWNER_PASSWORD`. Seed the browser database with the same owner credentials using `OWNER_USERNAME` and `OWNER_PASSWORD`.
- Use controlled responses for automated GitHub coverage. Exercise the running UI with database fixtures and the actual Phase 05 Mock AI provider. Keep external credentials absent from CI and default development validation.

## Run the checkouts and suites

From `backend/` with test database settings available, run:

```text
npm ci
npm run db:validate
npm run typecheck
npm test
npm run test:db
npm run build
```

From `frontend/` run:

```text
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

For the browser run, set backend `DATABASE_URL` to the separate disposable browser database and set its fixture owner variables. From `backend/` run `npm run db:migrate` and `npm run db:seed`. From `frontend/` run `npx playwright install chromium` if needed, then `npm run test:e2e` with the three `E2E_*` settings above. The suite serves the built API and UI on the configured local ports. Record full test counts and statuses, including any skip, and both hosted workflow outcomes. The [Roadmap](../../docs/ROADMAP.md#local-verification) records historical evidence for comparison.

## Acceptance and regression checks

| Outcomes | Where to verify | Expected evidence |
| --- | --- | --- |
| SC-001, SC-008 | Supertest, real PostgreSQL and browser manual workflow | Use manual authoring without invoking generation. Verify optional descriptions, uniqueness, status checks, a project-and-date-only draft, whitespace finalization rejection, review, date guard, history search, reassignment and deletion. Attempts to delete projects with drafts, finalized sessions or protected historical associations preserve every record. |
| SC-002, SC-003 | Analytics unit fixtures, PostgreSQL queries and Overview browser | Three finalized sessions on two consecutive days with durations 30, 60 and null plus a 120-minute draft produce 90 minutes, three finals, two active days, counts 2 and 1. Heatmap links use the same project/date. Verify null displayed time for zero measured durations, distribution by count, Active Projects based on period activity, no period impact on full-history project streaks, and midnight before/after behavior with an empty today. Confirm Overview presents all six measures and record the first-look elapsed time for recorded time and current activity. |
| SC-004, SC-008 | Mocked GitHub and PostgreSQL, then UI and limited live smoke | Two projects can connect one repository. A commit linked only to a draft or another project's finalized session is suggested when relevant. A same-project finalized link suppresses it from suggestions. Manual reuse and project/session reassignment update the scope correctly. Test default and alternate branch heads, already-existing ref, duplicate key, lost response, provider throttle, empty repository, deleted ref, account permission change, and disconnected/replaced repository. Confirm preserved source context and no automatic writes. |
| SC-005 | AI adapter unit tests, Supertest, PostgreSQL and Playwright | All five proposals in one request when supported by evidence. A single-field request leaves the other four fields and duration untouched. No automatic overwrite/finalization. Notes-only and manual paths work. Inspect mock dispatch counts and data for missing/revoked/wrong-project/wrong-purpose consent and repository identity mismatch. Test applicable reusable consent and scoped private lineage after manual edits. Exercise prompt injection, accidental credentials, stale results, duplicate requests, malformed schema, unrecognized evidence, refusal, file/body size, timeout, rate limits, cancellation, and retry. Verify reviewed fixture claims against source evidence and inspect sanitized logs. |
| SC-006, SC-007 | Grouping and fingerprint unit tests, real PostgreSQL concurrency, Playwright | Sunday and Monday split weekly stations in Istanbul. Both deterministic modes update after relevant writes. Generating Evolution requires an explicit action. Saved output reloads without generation. A fingerprint change makes it outdated. Fresh, deleted, moved, stale and failed-refresh sources remain traceable as applicable. Verify no source mutation, atomic replacement, previous result preserved, and fallback before initialization or with insufficient history. |
| SC-006, SC-007 | Real-browser design comparison | Verify 36 stations with realistic labels and a larger paged history. Reach first, interior and current positions with no overlap at reading scale. Exercise scrolling, drag, zoom, fit, minimap, focused view, narrow inspector and Escape/focus restoration. Verify chronological keyboard selection, visible focus, pan alternatives, accessible names and real source links at desktop and 320 CSS pixels in both themes. Compare the Overview, Session Studio and Journey views against [approved references](spec.md#approved-design-references). |

Also run existing signed-out, origin, CSRF, cookie, search, attachment, history, and build checks. Verify a trusted proxy can terminate HTTPS while untrusted forwarded headers cannot bypass transport checks. Inspect successful and failed response envelopes, HTTP cache headers, and privacy-safe logs. Assert no live provider request can start in the ordinary automated test environment.

## Migration and recovery rehearsal

1. Use a fresh PostgreSQL 18 instance and a protected upgrade fixture with both applied migration records. Include legitimate untitled finals, description-less projects, old statuses, saved Technologies and Next Steps, growth records and attachment bytes, legacy repository URLs and session links, durations and missing time.
2. Verify the exact existing SQL checksums and Prisma metadata, then deploy only the new migrations. Verify project/session data counts and IDs, historical timestamps, contents and attachment hashes, link snapshots, schema checks, and successful fresh and upgrade test outcomes. Re-run migration deploy to prove no repeated work and check migration status.
3. Rehearse loss of GitHub connection during a save, concurrent finalization/reassignment during generation, and cancellation during provider waits. Observe no partial local writes. Run branch and Evolution retry scenarios around process restarts.
4. Rehearse backup restoration in an isolated database. Check authentication, historic evidence, row counts, checksums, and post-restore read checks. Record maintenance time, backup verification, a forward-fix procedure, and circumstances requiring an authorized restore. [Forward migration and recovery](data-model.md#forward-migration-and-recovery)

Run the historical browser check against a disposable restore with `E2E_MIGRATED_HISTORY=1` and `npm run test:e2e -- workspace.spec.ts --grep "reopens migrated history"`. The pre-upgrade fixture uses project `1` named `Migrated review project` with status `archived`, technology `TypeScript`, and the `Historical milestone` record. Untitled finalized session `1` contains `Historical finalized work`, `Historical next steps`, and the retired field value `Historical work focus fixture`. It links `Historical commit` from `fixture/legacy-review` and has `legacy-review.txt` containing `fixture attachment`. Seed the test owner in the restore. The check verifies validation feedback, search, the attachment digest, and evidence after reassignment, with the retired field absent from View and Edit. Start each run from a fresh restore.

## Controlled live GitHub and deployment checks

Use staging with authorized test repositories and non-sensitive fixture history. Confirm same-origin HTTPS, trusted proxy settings, secret handling, and sanitized logging. These checks cover GitHub and deployment independently of AI generation.

Exercise public anonymous discovery and one private fixture repository with a read-scoped fine-grained PAT. Confirm read and selection without writes. With the separate write token and explicit authorization for the fixture repository, create a uniquely named test branch and check its starting SHA. Verify the read token alone cannot write. Record safe error categories and results. Keep historical visibility review separate from the live smoke, since current repository visibility cannot establish past classification. [Release status](../../docs/ROADMAP.md#v100-release-preparation)

## Phase 05 — Mock AI verification

The product brief approves this direction. Run the final checks after approval and implementation. Use an isolated PostgreSQL 18 workspace, a fixture owner, and Chromium. Use different `devtrail_test_*` databases for connected browser and PostgreSQL integration suites. Run the npm commands above with the usual database and owner setup. Leave AI credentials unset and run without any AI process or model. Use only synthetic project and session content in evidence. [Approved scope and acceptance](spec.md#phase-05--comprehensive-mock-ai-experience-and-repository-cleanup) · [Mock AI plan](plan.md#phase-05--mock-ai-implementation-plan)

### Baseline and comparison

Capture the current release checkout before changes, including the accepted UI work present in the working tree. Save viewport dimensions, theme, browser, fixture names and dates, and the steps to reproduce each view. Include closed and expanded Studio, proposal preview, Project Insights, Overview Insights, settings, and Journey before and after opening the stage inspector. Capture the same views at desktop and 320 CSS pixels in both themes after implementation. Wait for fonts and page state. Compare navigation, CSS, components, layout, responsive behavior, and fixed element geometry. Record the expected text and data differences separately, including generated content in existing slots.

### Live browser workflows

| Scenario | Acceptance evidence |
| --- | --- |
| Studio notes and current inputs | Generate a title, work summary, learning notes, challenges, technologies, tags and activity categories. Regenerate one field, inspect source and inference labels, apply selected or all proposals, undo, and edit. Confirm metadata additions preserve manual entries and a manual reference link survives generation, approval and save. Save a draft, finalize, and reopen. Confirm saved text and unchanged session duration. Check that Work Focus is absent in Create, Edit, View and preview. |
| Studio with local GitHub context | Use one project with previously saved context or server-attested discovery results. Block outbound provider calls during generation. Compare each observed claim with the selected current evidence and confirm private, revoked, unrelated, and missing evidence are handled correctly. Verify independent GitHub discovery and linking in a separate check. |
| Evolution | Use at least three finalized sessions across two days, a draft, and both missing and populated recorded durations. Generate, open a stage and its source, reopen, edit an eligible source and check outdated state, then refresh. Verify exact dates, total minutes and source coverage. Check the historical read path and chronological fallback. |
| Project and workspace insights | Compare scope-specific examples from two projects with distinct technologies, learning, and difficulties. Change Overview scope and period. Verify that recommendations are labelled and facts match the records, including finalized-only metrics. Check saved insights still open and a project with insufficient records has guidance. |
| Recovery and preservation | Confirm existing manual workflows, disclosure, preview, and navigation remain usable. Verify request cancellation and retry with a controlled delay or failure while keeping the real generation path in the rest of the browser suite. Verify duplicate and stale requests cannot overwrite a prior result. |

### Automated verification and reporting

- Run backend schema validation, type checking, unit tests, PostgreSQL integration tests, and production build. Cover current evidence boundaries, scoped consent and revocation, legacy token compatibility, private lineage, deterministic phrasing selection, stable facts, cancellation, stale approvals and writes, and migration compatibility.
- Run frontend linting, type checking, unit tests, production build, and connected Playwright checks. Use the built API and PostgreSQL fixture for the positive generation and reopening workflows. Use controlled responses only where needed to exercise failure and timing cases.
- Compare a fresh database with an upgrade fixture containing historical grants and saved generated records. Run migrate deploy twice and check migration status and original checksums. Preserve the original provider labels on historical rows.
- Record the control inventory and test results, fixture-backed samples, outbound request checks, baseline and final screenshots, branch and artifact review, and any remaining gaps. Keep credentials and private repository text out of the report.

## MVP finalization verification

Use the commands in the [repository verification guide](../../README.md#verification) and the existing isolated PostgreSQL and Chromium setup. Use distinct disposable databases for migration rehearsal, connected browser workflows, and visual captures. Leave AI credentials unset. Keep fixture content, secrets, and outputs outside application behavior and committed source.

| Acceptance | Verification |
| --- | --- |
| MVP-SC-001 | Run project creation, repository connection and selected commits with controlled GitHub responses and the real in-process provider. Check a manual project with no GitHub. Generate all fields, regenerate learning or challenge text, review and edit, save and reopen, finalize, and check unchanged duration. Open project and Overview insights and generate and reopen Evolution. Run with outbound AI unavailable and record independent live GitHub results when available. |
| MVP-SC-002 | Seed zero through five finalized sessions per day in separate scopes with a draft. Check the default Year, explicit Month and other periods and project filters, fixed levels, year layout, legend, keyboard movement, and finalized drilldown. |
| MVP-SC-003 | Cover all mode and activity combinations, two project scopes, blank and legacy notes, missing duration, Sunday/Monday grouping, filtered paging, missing sources, stale and saved Evolution, and no resulting generation call. Open the actual source session from each evidence type. Check the current position, inspector and keyboard control across one, several, 36, and paged larger histories. |
| MVP-SC-004 | Save before and after Daily, Weekly, and Evolution with inspector closed and open. Use equivalent synthetic records and modes, wait for fonts, and record browser, device scale, viewports, theme, and state. Include 1280 × 1024 CSS pixels at device scale 1.25 for comparison to the dark Journey V2 image and 320 × 800 for narrow validation in both themes. Document edge cases, shell constraints, and significant differences for visual acceptance. |
| MVP-SC-005 | Rehearse a fresh install and an upgrade seeded before the forward migration with linked, unlinked, multi-linked, conflicting, and oversized legacy content, existing notes, provenance, and attachments. Verify exact originals, safe copies, retained export, protected history, original migration checksums, repeat migration status, and authenticated read access. Verify retired entry points and endpoints using normal navigation and direct requests. |
| MVP-SC-006 | Run backend Prisma validation, TypeScript, unit and PostgreSQL integration suites and production build. Run frontend lint, TypeScript, unit, connected Playwright, and production build. Review dependency and external AI paths, record actual results and logs without secrets, and link the before/after captures. Keep prior Phase 05 and hosted verification evidence attributable to its original checkout. |

## Phase 06 Knowledge Hub verification

Use the [README verification environment](../../README.md#verification) with distinct, isolated PostgreSQL and Chromium fixture databases. Keep production data and demo seeding outside the checks.

1. Use two fixture projects. Include a final with both fields, a learning-only final, a challenge-only final, a final with whitespace-only text, and a draft with both fields. Share a tag with different casing across entries. Verify exactly two Learning Notes and two Challenges. Verify topic frequencies count eligible entries and distinct labels once. Verify ordinary saved text and saved owner-approved suggestions appear, while a preview has no effect.
2. Seed enough test entries to cross a page boundary, including same-day entries. Combine search, project, kind, topic and inclusive dates with known matches. Test literal wildcard characters and the reversed date error. Verify both sort orders and that each entry appears once per traversal. Check requests with absent, invalid and expired authentication. Inspect the owner-only response for source-field and provenance leakage.
3. Read again after an edit, field clear, draft finalization, permitted status change and deletion. Check list, drawer, source link, counters, tags and now-empty later pages. Use existing supported writes or isolated fixtures where lifecycle rules restrict a transition.
4. Run backend `npm run db:validate`, `npm run typecheck`, `npm test`, `npm run test:db` and `npm run build`. Run frontend `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and connected `npm run test:e2e`.
5. Capture default, active-topic and open-drawer states in Chromium. Compare them with the three links in the [Phase 06 specification](spec.md#phase-06--knowledge-hub). Check three columns on wide screens, two at intermediate widths and one at 320 CSS pixels, both themes, long Markdown and tags, stable card footers, keyboard focus, Escape, close, drawer scrolling and navigation to the exact source. Exercise loading, retry and both empty states. Record actual outcomes and any skipped checks.
