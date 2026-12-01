# Quickstart and Release Verification

Run this guide after implementation approval and implementation. Use the existing [repository instructions](../../README.md#verification) and [CI workflows](../../.github/workflows/backend-ci.yml) · [Frontend CI](../../.github/workflows/frontend-ci.yml). No application tests or database migrations ran during Plan.

## Prerequisites

- Use Node.js 26.13.1, npm 10.8.3, and PostgreSQL 18 with UTF-8 and ICU. Use separate disposable `devtrail_test_*` databases for PostgreSQL integration and browser verification. Do not point either suite at the application database.
- Configure the existing backend settings through safe local environment storage. Keep database URLs, session secrets, and passwords out of the command log and test evidence. Set `TEST_DATABASE_URL` without schema/options parameters for the integration suite. For browsers, provide `E2E_DATABASE_URL`, `E2E_OWNER_USERNAME` and `E2E_OWNER_PASSWORD`. Seed the browser database with the same owner credentials using `OWNER_USERNAME` and `OWNER_PASSWORD`.
- Use local mocks for all automated GitHub and OpenAI tests. Exercise the running UI with controlled fixture responses. Keep real provider credentials absent from CI and default development validation.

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
| SC-001, SC-008 | Supertest, real PostgreSQL and browser manual workflow | Providers disabled. Project creates with omitted description, retains it on an unrelated edit, and allows explicit clearing. Verify name uniqueness and current status checks, project-and-date-only draft, whitespace finalization rejection, review and finalization, date guard, history search, reassignment and deletion. Attempts to delete projects with drafts, finalized sessions or protected historical associations preserve every record. |
| SC-002, SC-003 | Analytics unit fixtures, PostgreSQL queries and Overview browser | Three finalized sessions on two consecutive days with durations 30, 60 and null plus a 120-minute draft produce 90 minutes, three finals, two active days, counts 2 and 1. Heatmap links use the same project/date. Verify null displayed time for zero measured durations, distribution by count, Active Projects based on period activity, no period impact on full-history project streaks, and midnight before/after behavior with an empty today. Confirm Overview presents all six measures and record the first-look elapsed time for recorded time and current activity. |
| SC-004, SC-008 | Mocked GitHub and PostgreSQL, then UI and limited live smoke | Two projects can connect one repository. A commit linked only to a draft or another project's finalized session is suggested when relevant. A same-project finalized link suppresses it from suggestions. Manual reuse and project/session reassignment update the scope correctly. Test default and alternate branch heads, already-existing ref, duplicate key, lost response, provider throttle, empty repository, deleted ref, account permission change, and disconnected/replaced repository. Confirm preserved source context and no automatic writes. |
| SC-005 | AI adapter unit tests, Supertest, PostgreSQL and Playwright | All five proposals in one request when supported by evidence. A single-field request leaves the other four fields and duration untouched. No automatic overwrite/finalization. Notes-only and manual paths work. Inspect mock dispatch counts and data for missing/revoked/wrong-project/wrong-purpose consent and repository identity mismatch. Test applicable reusable consent and scoped private lineage after manual edits. Exercise prompt injection, accidental credentials, stale results, duplicate requests, malformed schema, unrecognized evidence, refusal, file/body size, timeout, rate limits, cancellation, and retry. Verify reviewed fixture claims against source evidence and inspect sanitized logs. |
| SC-006, SC-007 | Grouping and fingerprint unit tests, real PostgreSQL concurrency, Playwright | Sunday and Monday split weekly stations in Istanbul. Both deterministic modes update after relevant writes and work with AI disabled. Generating Evolution requires an explicit action. Saved output reloads without a provider call. A fingerprint change makes it outdated. Fresh, deleted, moved, stale and failed-refresh sources remain traceable as applicable. Verify no source mutation, atomic replacement, previous result preserved, and fallback before initialization, when offline or with insufficient history. |
| SC-006, SC-007 | Real-browser design comparison | Verify 36 stations with realistic labels and a larger paged history. Reach first, interior and current positions with no overlap at reading scale. Exercise scrolling, drag, zoom, fit, minimap, focused view, narrow inspector and Escape/focus restoration. Verify chronological keyboard selection, visible focus, pan alternatives, accessible names and real source links at desktop and 320 CSS pixels in both themes. Compare the Overview, Session Studio and Journey views against [approved references](spec.md#approved-design-references). |

Also run existing signed-out, origin, CSRF, cookie, search, attachment, history, and build checks. Verify a trusted proxy can terminate HTTPS while untrusted forwarded headers cannot bypass transport checks. Inspect successful and failed response envelopes, HTTP cache headers, and privacy-safe logs. Assert no live provider request can start in the ordinary automated test environment.

## Migration and recovery rehearsal

1. Use a fresh PostgreSQL 18 instance and a protected upgrade fixture with both applied migration records. Include legitimate untitled finals, description-less projects, old statuses, saved Technologies and Next Steps, growth records and attachment bytes, legacy repository URLs and session links, durations and missing time.
2. Verify the exact existing SQL checksums and Prisma metadata, then deploy only the new migrations. Verify project/session data counts and IDs, historical timestamps, contents and attachment hashes, link snapshots, schema checks, and successful fresh and upgrade test outcomes. Re-run migration deploy to prove no repeated work and check migration status.
3. Rehearse loss of GitHub connection during a save, concurrent finalization/reassignment during generation, and cancellation during provider waits. Observe no partial local writes. Run branch and Evolution retry scenarios around process restarts.
4. Rehearse backup restoration in an isolated database. Check authentication, historic evidence, row counts, checksums, and post-restore read checks. Record maintenance time, backup verification, a forward-fix procedure, and circumstances requiring an authorized restore. [Forward migration and recovery](data-model.md#forward-migration-and-recovery)

Run the historical browser check against a disposable restore with `E2E_MIGRATED_HISTORY=1` and `npm run test:e2e -- workspace.spec.ts --grep "reopens migrated history"`. The pre-upgrade fixture uses project `1` named `Migrated review project` with status `archived`, technology `TypeScript`, and the `Historical milestone` record. Untitled finalized session `1` contains `Historical finalized work` and `Historical next steps`, links `Historical commit` from `fixture/legacy-review`, and has `legacy-review.txt` containing `fixture attachment`. Seed the test owner in the restore. The check verifies validation feedback, search, the attachment digest, and evidence after reassignment. Start each run from a fresh restore.

## Controlled live provider smoke tests

Use staging with test repositories, non-sensitive fixture history, and provider secrets supplied through the backend only. Verify configuration flags and safe failure with both providers disabled before enabling them. Confirm same-origin HTTPS, trusted proxy settings, process secrets, outbound deadlines, and structured safe logging.

- **GitHub** · Use public anonymous discovery, then one selected private fixture repository with a read-scoped fine-grained PAT. Confirm read/selection without branch writes. With the separate write token, create one uniquely named test branch through the explicit action and check its exact starting SHA. Test that the read token alone cannot write. Use a repository where the owner has approved this operation. Redact repository-sensitive values and record safe error categories and results.
- **OpenAI** · Use the configured model and staged disclosure/account data controls. Generate notes-only proposals and a small evidence-backed Evolution result. Check strict schema, input/output usage, absence of unsupported retention claims, and graceful refusal or failure. Exercise denied and authorized fixture consent, using synthetic content only. Capture model ID, duration, aggregate usage and pass/fail without prompts or repository patches. [Provider contract](contracts/integrations.md)

The release evidence is complete when both CI jobs pass, SC-001 through SC-008 have recorded evidence, protected migration checksums and history survive both installation paths, and the controlled smoke results and any remaining deployment limits are documented for human release review.
