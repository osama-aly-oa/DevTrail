# Implementation Plan — DevTrail Development Journey Release

**Branch** · `003-development-journey-release` · **Date** · 2026-12-01 · **Status** · Ready for human review

**Input** · [Approved feature specification](spec.md) and [quality checklist](checklists/requirements.md)

## Summary

Extend the existing two-package layered monolith so the owner can document a session with or without GitHub and AI, then review finalized activity in Overview and Journey. Keep legacy evidence accessible. Use deterministic PostgreSQL-backed activity views for Daily and Weekly and an explicit, persisted AI grouping for Project Evolution. Deliver through the existing protected REST API and frontend shell. [Requirements](../../docs/REQUIREMENTS.md) · [Architecture](../../docs/ARCHITECTURE.md) · [Database](../../docs/DATABASE.md) · [API](../../docs/API.md) · [Roadmap](../../docs/ROADMAP.md) · [Repository verification](../../README.md#verification)

## Technical Context

| Area | Verified baseline and approved direction |
| --- | --- |
| Runtime and structure | Node.js 26.13.1 and npm 10.8.3 per repository instructions, Express 5 and TypeScript 5.9, layered backend, React 19.3.1/TypeScript and Vite frontend. Continue deploying the two packages together on one HTTPS origin. |
| Dependencies | Keep Prisma, Zod, React Router, Redux Toolkit, Axios, Tailwind CSS and existing UI helpers. Add React Flow through `@xyflow/react`, with `13.0.3` selected for implementation verification. Use native fetch for GitHub and OpenAI. [Research](research.md) |
| Storage | PostgreSQL 18 with UTF-8 and ICU, Prisma 7, existing DATE and identity conventions, PostgreSQL-backed owner login, forward-only migrations. Use Europe/Istanbul dates and Monday-start weeks. |
| Testing | Vitest, Supertest, PostgreSQL 18 integration suite, Playwright Chromium, and existing backend and frontend GitHub Actions. Automated integration coverage uses controlled providers. |
| Operational scope | One authenticated owner, optional external integrations, synchronous explicitly initiated generation, no service or worker additions. Raw private repository payloads must stay out of logs and persistent caches. |
| Scale and performance | Retain the existing bounded request and paging practices. Use indexed SQL grouped by project/day or week and avoid loading raw history into browser analytics. Validate the 36-station fixture at 320 CSS pixels and desktop, and exercise incremental loading with a larger fixture. Use explicit provider byte, time and retry bounds. |

## Constitution Check

The product owner approved the specification, its six prior clarifications, and both December 1 final decisions. The Plan gate was checked before research and again against the completed Phase 1 design.

| Principle | Design check |
| --- | --- |
| I. Meaningful Simplicity & Product Quality | Pass. Reuse the project and session flows, application shell, heatmap and design primitives. Journey V2 governs the visual result. React Flow supplies accessible viewport interactions and removes the need for a custom engine. |
| II. Maintainable Architecture and Clean Code | Pass for review. Preserve the monolith and existing layering. Add only scoped provider adapters and models that support requirements. Document material contract changes below for explicit approval of this plan. |
| III. Security by Default | Pass for review. Enforce owner auth, origin and CSRF checks, strict DTO validation, least privilege, private consent, fixed upstream origins, bounded untrusted inputs, and confidential logging. Provider behavior and denial cases have verification coverage. |
| IV. Automated Tests and Verified Implementation | Pass for planning. Coverage maps to all eight outcomes and existing packages and CI. Runs occur during implementation and release verification. |
| V. Human-Led Engineering & AI-Assisted Implementation | Pass for planning. The specification gate is satisfied. Explicit human plan approval is required before Tasks. |
| VI. Minimal Documentation | Pass. Preserve the repository's sources of truth. Use this plan and the linked Phase 0 and Phase 1 artifacts for proposed changes. Update baseline/API/run instructions when the behavior is implemented and verified. |

## Project Structure

### Documentation

```text
specs/003-development-journey-release/
├── spec.md
├── checklists/requirements.md
├── plan.md
├── research.md
├── data-model.md
├── contracts/
│   ├── rest-api.md
│   └── integrations.md
└── quickstart.md
```

### Source code and ownership

```text
backend/
├── prisma/                    schema and forward SQL
├── src/
│   ├── app.ts                 composition and existing /api/v1 mount
│   ├── auth/, middleware/     owner session, HTTPS, CSRF, request and error policy
│   ├── domain/                canonical project/session writes, analytics, journey and evolution
│   └── integrations/          GitHub and OpenAI provider boundaries
└── test/                      unit, Supertest and PostgreSQL fixtures
frontend/
├── src/
│   ├── app/, shared/           protected shell, Redux, Axios, resource and UI utilities
│   └── features/               projects, sessions, github, overview and Journey
└── e2e/                       Playwright scenarios
.github/workflows/            existing CI
```

**Structure decision** · Keep HTTP parsing and authentication in controllers and middleware, operation and transaction rules in domain/repositories, and provider protocols in integration clients. Frontend feature modules use typed DTOs through the existing Axios transport. Keep release contract details in the [REST contract](contracts/rest-api.md), [provider contract](contracts/integrations.md) and [data model](data-model.md).

## Module Responsibilities

| Module | Reuse and extension |
| --- | --- |
| Projects | Retain repository/controller layers and `ProjectFormPage`, project details and associated sessions. Keep descriptions optional. Validate current statuses on write and display saved legacy values. Retain optional association and protect dependent history. |
| Development Sessions | Extend domain controllers/repositories and `SessionEditor`, `SessionFormPage`, history and evidence. Handle draft save, explicit finalization, version-checked edits, optional new notes and selected GitHub context atomically. Keep saved legacy text and links accessible. |
| GitHub | Extend existing `github-api.ts`, service, integration routes and selection UI. Add bounded branch/SHA discovery, consent-independent metadata reads, deterministic suggestions, and explicit branch creation through the appropriate credential. Historical snapshots survive disconnection, rebind, branch deletion and reassignment. |
| AI documentation | Validate selected evidence and compose proposal instructions in the domain. The adapter owns outbound payloads and typed provider errors. Preview and apply per field using owner review and revision checks. Keep saved records independently editable during and after a provider failure. |
| Analytics | Reuse date helpers and tested streak algorithm. Build release Overview from canonical finalized sessions using historical scope for streaks and period scope for time, counts, active projects, distribution, heatmap and recent records. Preserve the legacy analytics contract. |
| Journey and Evolution | Group Daily and Weekly from finalized records in matching scope without AI. Compute station detail and source links in the domain. Generate Evolution only on request for one project, validate and persist only a successful result, and derive freshness from canonical input. |

## Database and Compatibility

[Data model](data-model.md) defines invariants, SQL constraints, indexes, source fingerprint, migration sequence and recovery. Extend the existing project and session tables, keep the project description nullable, and enforce nonblank title and work summary for final writes without rewriting untitled finalized history. Preserve growth records, old fields, attachments, dates, IDs, and links. Protect historical project dependencies. Keep the two applied migration files and `.gitattributes` bytes intact. Use release SQL only in new migrations and verify that checksum and legacy fixtures survive on both fresh and upgraded databases.

Reuse the existing project-keyed GitHub association with stable provider ID and separate durable session snapshots. Backfill existing linked evidence locally before live references can change. For Evolution, store the latest successful result and source IDs per project. Serialize mutations with short project locks and recheck source fingerprint and result revision before storing provider output. The provider wait holds no database lock.

### Material changes for plan approval

- Session create defaults to Draft for an omitted status. Explicit Finalized writes require title and work summary. Existing read shape and explicitly requested status transitions remain supported. Integrating clients that relied on implicit finalization must supply an explicit final action and valid fields.
- New and edited project statuses are restricted to the approved three. Legacy statuses remain readable and searchable. Deletion conflicts also protect historical project associations that previously could be cleared.
- GitHub associations may share a repository. The existing read-only service gains explicit, scoped branch creation. Keep saved provenance accessible independently of current project connections and provider access.
- Additive Overview, Journey, consent, generation and finalization routes retain the baseline envelopes and resource IDs. Keep legacy detail and necessary compatibility routes available while removing independent obsolete features from target navigation and authoring. [REST changes](contracts/rest-api.md)

## Analytics and Evolution

For Overview, query period activity and historical project dates in a consistent read snapshot. Group finalized rows into Istanbul dates. Distinct dates drive streaks and active days. Count each finalized session in heatmap and project distribution. Active Projects is a distinct project count with a finalized row in period, regardless of project status. Preserve duration as missing when no value was measured. Recent sessions and day drilldown use the same filters. Yesterday's streak stays current until the next Istanbul day if today is empty.

Daily/Weekly use scoped finalized rows with stable ordering and paged station groups. Weekly boundaries start on Monday. Session changes update the views from canonical queries and UI invalidation. Apply the same deterministic time and omission rules in the Station Inspector.

Evolution starts with a chronological fallback when no valid result exists, history is insufficient or AI is unavailable. The proposed initial eligibility threshold is three finalized sessions across at least two Istanbul days, each with admissible work summary or relevant notes, within the safe input budget. Group all eligible history into evidence-referenced stages, or keep fallback if safe coverage and meaningful grouping cannot be achieved. Use an explicit Generate or Refresh action. A failed refresh preserves the last successful result. A changed or moved source marks it outdated, and original IDs remain traceable even after deletion. Treat measured time, dates and session IDs as server-authored metadata. Refresh is a compare-and-replace operation on the result, and source sessions remain intact. [Fingerprint and transactions](data-model.md#project-evolution) · [AI rules](contracts/integrations.md#openai)

## Frontend and Journey

**Shell and state.** Keep `Workspace`, `AuthGate`, route guards, theme preferences and the shared Axios/CSRF client. The four primary destinations are Overview, Projects, Sessions and Journey, with New Session visible. Keep Settings, connectivity, search and historical detail routes available in context. Reuse the existing design primitives, safe Markdown and focus helpers. Use existing Redux for auth and shared refresh signals, URL search parameters for shareable mode/project/period/station state, and local state for form drafts, proposal previews, dialogs, inspector selection and viewport position. Invalidate active project, session, Overview and Journey resources after successful relevant writes. Revalidate on route entry and window refocus for changes in other tabs. Preserve unsent edits and keep providers optional.

**Overview and Studio.** Reuse the existing summary, heatmap and loading/empty/error primitives. Render distribution using counts and distinguish unmeasured duration from zero. Studio begins with project/date and optional duration and GitHub selection. Disable only actions whose prerequisites are missing or busy. Provide explicit consent, readable proposal previews and independent field application, with visible loading, retry, manual editing, and cancellation where practical. Ignore a stale response when any captured editor input or target revision has changed. Omit obsolete fields from authoring and keep relevant saved evidence on existing detail screens.

**Unified Journey.** Use Journey V2's winding path, open station spacing, minimized controls, and collapsible inspector. Daily and Weekly offer All Projects or one project. Evolution requires a single project. Use the same typed Station Node, decorative custom Edge, inspector and viewport controls across all modes. Anchor station positions to chronological order along a monotonically increasing x-axis. Start with approximately 360 CSS pixels of horizontal center separation for a maximum 264-pixel station card width, alternating vertical bands around the visible path. Use cubic Bézier edges with horizontal tangents at station anchors. Reserve clearance for labels and use bounded card titles with full text in the inspector. Keep normal zoom readable as groups are added. Fit-to-view is an explicit operation. Preserve scroll/pan anchoring when earlier groups are inserted. Offer a viewport jump to the first or current position and page around the target rather than compressing the entire history.

**Interaction and design QA.** Provide horizontal scrolling and drag panning, zoom, labeled fit and current controls, interactive minimap, and focused viewing with Escape and focus restoration. Provide keyboard alternatives to drag/scroll and minimap interactions, chronological Tab order, visible focus, named buttons, keyboard station activation and real links to original sessions. Use a responsive inspector drawer on narrow screens and a collapsible panel on desktop. Apply the repository's light/dark theme with the React Flow CSS layer order from research. Keep edges noninteractive and preserve focus targets at the acceptance fixture scale. Compare the actual screens with the three approved references and retain the purple identity, typography, spacing and hierarchy. [Approved references](spec.md#approved-design-references) · [React Flow decisions](research.md#r3--journey-visualization-and-accessibility)

## Security, Operations and Release

Keep backend configuration out of the browser. Use the existing protected origin, session, HTTPS and trust-proxy setup. Add restricted optional provider secrets and configuration. Validate scope, refs, provider host and IDs at boundaries. All GitHub mutation follows an explicit owner action and targeted fine-grained write credentials. Send private repository content only after an applicable explicit consent and trust/evidence gate. Treat notes, returned Markdown, repository text, and provider output as untrusted. Keep prompts, notes, raw diffs, credentials and sensitive provider details out of diagnostics. Use bounded timeouts, request sizes, retries and concurrent generation. Use a stable correlation ID, sanitized category, provider status, latency and aggregate usage for operations.

Deployment keeps same-origin HTTPS and explicit trusted proxy IPs. The initial release assumes one backend process for the in-process AI admission and request replay limits. Use reverse-proxy deadlines slightly above foreground generation deadlines, PostgreSQL backup verification, safe startup with providers disabled, backend-only secret rotation, and release smoke checks specific to the configured GitHub permissions and OpenAI account. [Provider contract](contracts/integrations.md) · [Release and validation guide](quickstart.md)

## Delivery Sequence and Requirement Coverage

| Increment | Depends on | Coverage and exit condition |
| --- | --- | --- |
| 1. Compatibility and core writes | Plan approval | FR-001–FR-007, FR-022. Existing and fresh PostgreSQL upgrade fixtures pass. Optional descriptions, draft-only inputs, explicit finalization, deletion protection, and historical access work. SC-001, SC-008. |
| 2. Session GitHub context | 1 | FR-008–FR-010. Read/write paths, stable identity, selected SHAs, draft-only/same-project suggestion rules, and historical provenance pass controlled provider tests. SC-004, SC-008. |
| 3. Studio and consent | 1, 2 for GitHub-backed mode | FR-011–FR-013. Test notes-only, consent allow/deny/revoke, safe stale operation, per-field review, success/failure and manual fallback. SC-005. |
| 4. Overview and deterministic Journey | 1 | FR-014–FR-017. Fixture totals, Istanbul midnight and Monday boundaries, draft exclusion, historical streaks, day drilldown, and source-linked stations pass. SC-002, SC-003, SC-006. |
| 5. Evolution and unified workspace | 3, 4 | FR-018–FR-021. Validate persisted refresh/rollback and stale source handling. Exercise 36 stations, keyboard navigation, responsive inspector, both themes, and four primary destinations. SC-006, SC-007. |
| 6. Release verification | 1–5 | Run both CI suites, PostgreSQL migration and recovery rehearsals, and controlled live provider smoke checks. Compare approved references and evidence coverage for SC-001–SC-008. [Quickstart](quickstart.md) |

## Risks and Assumptions

| Risk or choice | Mitigation and evidence required |
| --- | --- |
| Old status/default behavior, and irreversible changes to existing data | Approve the material contract changes above. Rehearse forward upgrade and recovery. Unmodified migration checksums, preserved evidence and valid legacy reads are release gates. |
| Legacy GitHub records may lack provider IDs or branches | Preserve unknown metadata as unknown. Verify identity before treating a legacy record as a live repository or a consent scope. Affected historical commits may remain suggested pending verification. |
| PAT limits and ref write ambiguity | Verify exact fine-grained repo permissions with selected test repositories. Check confirmed, observed and uncertain outcomes without force-updates or automatic writes. |
| Private source provenance and provider retention | Apply source lineage and explicit consent gating, conservative omission, sanitized logs, and current account disclosures. Arbitrary pasted prose cannot be reliably classified by heuristics. Keep manual and chronological paths available. |
| AI generation quality and volume | Validate structured schemas and real source IDs, inspect evidence correspondence in acceptance fixtures, and require user review. Use bounded eligible input and tunable budgets. Provider model/capacity and retention settings must be verified in staging. |
| React Flow package integration and historical scale | Confirm locked build compatibility and 36-station real-browser checks. Verify paging, stable scroll and keyboard focus with a larger synthetic history. |

## Complexity Tracking

No constitutional exception is required by this design. The required provider and React Flow integrations have concrete feature coverage. Each material schema, security boundary and public contract change above is presented for human review.
