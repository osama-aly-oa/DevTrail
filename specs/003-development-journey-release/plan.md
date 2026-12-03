# Implementation Plan — DevTrail Development Journey Release

**Branch** · `003-development-journey-release` · **Date** · 2026-12-01 · **Status** · Ready for human review

**Input** · [Approved feature specification](spec.md) and [quality checklist](checklists/requirements.md)

**Phase 05** · [Mock AI implementation plan](#phase-05--mock-ai-implementation-plan) · Approved on 2026-12-02

**MVP finalization** · [MVP implementation plan](#mvp-finalization-implementation-plan) · Approved on 2026-12-02

The release plan below records the earlier delivery baseline. The revised Phase 05 plan supersedes its real AI transport, credentials, and AI staging requirements.

## Summary

Extend the existing two-package layered monolith so the owner can document a session with or without GitHub and AI, then review finalized activity in Overview and Journey. Keep legacy evidence accessible. Use deterministic PostgreSQL-backed activity views for Daily and Weekly and an explicit, persisted AI grouping for Project Evolution. Deliver through the existing protected REST API and frontend shell. [Requirements](../../docs/REQUIREMENTS.md) · [Architecture](../../docs/ARCHITECTURE.md) · [Database](../../docs/DATABASE.md) · [API](../../docs/API.md) · [Roadmap](../../docs/ROADMAP.md) · [Repository verification](../../README.md#verification)

## Technical Context

| Area | Verified baseline and approved direction |
| --- | --- |
| Runtime and structure | Node.js 26.13.1 and npm 10.8.3 per repository instructions, Express 5 and TypeScript 5.9, layered backend, React 19.3.1/TypeScript and Vite frontend. Continue deploying the two packages together on one HTTPS origin. |
| Dependencies | Keep Prisma, Zod, React Router, Redux Toolkit, Axios, Tailwind CSS and existing UI helpers. Add React Flow through `@xyflow/react`, with `13.0.3` selected for implementation verification. Use the existing GitHub transport. [Research](research.md) |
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
│   └── integrations/          GitHub provider boundaries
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

Evolution starts with a chronological fallback when no valid result exists, history is insufficient or AI is unavailable. The proposed initial eligibility threshold is three finalized sessions across at least two Istanbul days, each with admissible work summary or relevant notes, within the safe input budget. Group all eligible history into evidence-referenced stages, or keep fallback if safe coverage and meaningful grouping cannot be achieved. Use an explicit Generate or Refresh action. A failed refresh preserves the last successful result. A changed or moved source marks it outdated, and original IDs remain traceable even after deletion. Treat measured time, dates and session IDs as server-authored metadata. Refresh is a compare-and-replace operation on the result, and source sessions remain intact. [Fingerprint and transactions](data-model.md#project-evolution) · [Proposed Phase 05 rules](contracts/mock-ai.md#project-evolution)

## Frontend and Journey

**Shell and state.** Keep `Workspace`, `AuthGate`, route guards, theme preferences and the shared Axios/CSRF client. The four primary destinations are Overview, Projects, Sessions and Journey, with New Session visible. Keep Settings, connectivity, search and historical detail routes available in context. Reuse the existing design primitives, safe Markdown and focus helpers. Use existing Redux for auth and shared refresh signals, URL search parameters for shareable mode/project/period/station state, and local state for form drafts, proposal previews, dialogs, inspector selection and viewport position. Invalidate active project, session, Overview and Journey resources after successful relevant writes. Revalidate on route entry and window refocus for changes in other tabs. Preserve unsent edits and keep providers optional.

**Overview and Studio.** Reuse the existing summary, heatmap and loading/empty/error primitives. Render distribution using counts and distinguish unmeasured duration from zero. Studio begins with project/date and optional duration and GitHub selection. Disable only actions whose prerequisites are missing or busy. Provide explicit consent, readable proposal previews and independent field application, with visible loading, retry, manual editing, and cancellation where practical. Ignore a stale response when any captured editor input or target revision has changed. Omit obsolete fields from authoring and keep relevant saved evidence on existing detail screens.

**Unified Journey.** Use Journey V2's winding path, open station spacing, minimized controls, and collapsible inspector. Daily and Weekly offer All Projects or one project. Evolution requires a single project. Use the same typed Station Node, decorative custom Edge, inspector and viewport controls across all modes. Anchor station positions to chronological order along a monotonically increasing x-axis. Start with approximately 360 CSS pixels of horizontal center separation for a maximum 264-pixel station card width, alternating vertical bands around the visible path. Use cubic Bézier edges with horizontal tangents at station anchors. Reserve clearance for labels and use bounded card titles with full text in the inspector. Keep normal zoom readable as groups are added. Fit-to-view is an explicit operation. Preserve scroll/pan anchoring when earlier groups are inserted. Offer a viewport jump to the first or current position and page around the target rather than compressing the entire history.

**Interaction and design QA.** Provide horizontal scrolling and drag panning, zoom, labeled fit and current controls, interactive minimap, and focused viewing with Escape and focus restoration. Provide keyboard alternatives to drag/scroll and minimap interactions, chronological Tab order, visible focus, named buttons, keyboard station activation and real links to original sessions. Use a responsive inspector drawer on narrow screens and a collapsible panel on desktop. Apply the repository's light/dark theme with the React Flow CSS layer order from research. Keep edges noninteractive and preserve focus targets at the acceptance fixture scale. Compare the actual screens with the three approved references and retain the purple identity, typography, spacing and hierarchy. [Approved references](spec.md#approved-design-references) · [React Flow decisions](research.md#r3--journey-visualization-and-accessibility)

## Security, Operations and Release

Keep backend configuration out of the browser. Use the existing protected origin, session, HTTPS and trust-proxy setup. Add restricted optional provider secrets and configuration. Validate scope, refs, provider host and IDs at boundaries. All GitHub mutation follows an explicit owner action and targeted fine-grained write credentials. Send private repository content only after an applicable explicit consent and trust/evidence gate. Treat notes, returned Markdown, repository text, and provider output as untrusted. Keep prompts, notes, raw diffs, credentials and sensitive provider details out of diagnostics. Use bounded timeouts, request sizes, retries and concurrent generation. Use a stable correlation ID, sanitized category, provider status, latency and aggregate usage for operations.

Deployment keeps same-origin HTTPS, explicit trusted proxy IPs, and verified PostgreSQL backups. Keep GitHub credentials on the backend and check the configured permissions in staging. The revised Phase 05 section covers the planned changes to AI operations. [Provider contract](contracts/integrations.md) · [Release and validation guide](quickstart.md)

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

## Phase 05 — Mock AI implementation plan

**Branch** · `003-development-journey-release` · **Date** · 2026-12-02 · **Status** · Implementation authorized by the product owner

### Summary

Use the existing Express and PostgreSQL application to generate contextual, explicitly simulated documentation and development insights. Carry forward the approved UI, existing proposal and approval controls, workspace records, and independent GitHub workflows. The revised brief approved this product direction. This plan proposes the implementation choices for review. [Phase 05 specification](spec.md#phase-05--comprehensive-mock-ai-experience-and-repository-cleanup) · [Requirements](../../docs/REQUIREMENTS.md) · [Architecture](../../docs/ARCHITECTURE.md) · [Database](../../docs/DATABASE.md) · [API](../../docs/API.md) · [Roadmap](../../docs/ROADMAP.md)

### Technical context and design

| Area | Planned change |
| --- | --- |
| Mock provider | Add a small backend provider with typed inputs for proposals, Evolution, and insights. Domain services own evidence collection, factual metrics, and writes. The provider chooses from bounded, context-specific phrasings and recommendations. Inject a chooser for repeatable tests. Preserve dates, identifiers, statuses, and counts across variants. Retire transport-specific deadlines and admission policy while preserving duplicate, cancellation, and stale-write handling. |
| Session Studio | Extend proposal generation to accept bounded in-progress text and notes. Read the selected project's metadata, relevant finalized context, and eligible GitHub evidence. Use same-project persisted metadata or short-lived, server-attested commit summaries returned by independent discovery. Older selection tokens can use corroborated local evidence. Verify binding, identity, and consent locally. Use current work evidence for title and summary claims. Present unsupported personal observations as suggestions using the existing inference label. Add work focus to the existing selector and preview with explicit apply, undo, and persistence. The approved editor has no dedicated input for editing that field. |
| Project Evolution | Derive contiguous stages from a chronological snapshot of finalized sessions. Reuse eligibility, source fingerprints, revision checks, saved results, and the fallback. Derive stage dates, durations, accomplishments, and learning from the source records. Vary wording on refresh where applicable. |
| Project and workspace insights | Add a protected `GET /ai/insights` preview with optional project and period scope, finalized-session and Istanbul calendar rules, and no persistence effects. Use project metadata, recent work, learning, challenges, and records behind existing measures. Bind compact observation and recommendation text to the existing Project Insights and Overview Insights content slots. Preserve saved insights and links. The current interface has no standalone Assistant or Insights regeneration control. |
| Privacy and historical data | Keep private evidence use behind the existing project, repository, and purpose controls. Add a fresh `mock` disclosure and a forward-only provider constraint that retains prior consent rows and provenance. Keep the locally applied Ollama migration intact as history. Preserve accepted sessions, GitHub context, and Evolution stages. |
| Frontend and cleanup | Keep current CSS, layout, navigation, and visual components. Update bindings, option data, and status copy as needed. Retire legacy provider code, configuration, tests, and active instructions. Verify dependency manifests and lockfiles before changing them. Identify workspace-local provider artifacts separately from PostgreSQL data, browser evidence, and shared software before removal. Keep work on the existing release branch and preserve uncommitted UI work. |

### Constitution check

| Principle | Check after design |
| --- | --- |
| I. Meaningful simplicity and product quality | Reuse the existing controls, typed receipts, projections, analytics rules, and stage rendering. Add one provider boundary for future replacement and use the existing stack. |
| II. Architecture | Preserve the layered monolith, existing routes, and database write flows. Request approval for the additive insight and work-focus contracts, attested discovery metadata, and private grant compatibility design. |
| III. Security | Keep owner authentication, origin and CSRF controls, validation, and sanitized logging. Verify untrusted metadata, repository and project scope, grant revocation races, stale writes, and concurrent refreshes. Generation runs entirely within the application and its database. |
| IV. Verification | Compare browser screenshots under equivalent conditions. Run the real provider against isolated PostgreSQL through authenticated browser workflows, verify GitHub independently, and run the backend and frontend checks and applicable CI coverage. |
| V. Human ownership | The revised brief approves the product scope. The owner subsequently authorized implementing this plan and the linked design. |
| VI. Documentation | Preserve relevant prior evidence as history and revise active instructions and contracts as work advances. Record what was verified and any remaining staging or design limitations. |

### Planning artifacts and acceptance

- [Research and decisions](research.md#phase-05--mock-ai-research)
- [Evidence, consent, and persistence compatibility](data-model.md#phase-05--mock-ai-data-and-compatibility)
- [Mock AI contract](contracts/mock-ai.md)
- [Commands and live browser acceptance checks](quickstart.md#phase-05--mock-ai-verification)

Review the contract and data changes alongside this plan. The final delivery will include the control inventory, fixture-backed output examples, screenshots and comparison results, migration and browser results, and the branch and artifact cleanup record.

## MVP finalization implementation plan

**Branch** · `003-development-journey-release` · **Date** · 2026-12-02 · **Status** · Implementation authorized by the product owner

The product owner approved the [MVP specification and acceptance criteria](spec.md#mvp-finalization-and-product-simplification) on 2026-12-02. This increment carries forward the current working tree and the approved Phase 05 provider, consent, and Evolution behavior. Reuse the layered Express and React application, PostgreSQL migrations, protected routes, and React Flow. The change requires no runtime dependencies, infrastructure, or real AI. [Requirements](../../docs/REQUIREMENTS.md) · [Architecture](../../docs/ARCHITECTURE.md) · [Database](../../docs/DATABASE.md) · [API](../../docs/API.md) · [Roadmap](../../docs/ROADMAP.md)

### Technical design

| Area | Planned change |
| --- | --- |
| Retired workflows | Remove standalone reflection and challenge route families, Studio-adjacent entry points, project challenge management, knowledge verification, and exclusively dedicated code. Audit search, historical analytics, timeline, report generation, and export consumers. Show session-backed challenge evidence where the existing surface still needs it. Retain saved reports and independent functionality outside the approved retirement scope. |
| Historical data | Keep the original tables and links as historical storage. Use one forward, transactional migration for safe one-to-one consolidation into empty session fields with explicit historical provenance. Preserve ambiguous, oversized, multi-linked, and unlinked content in full. Use one paginated authenticated read for existing session and project detail and Settings export. Preserve project deletion protection. [Data rules](data-model.md#mvp-finalization-data-and-compatibility) |
| Studio and Mock AI | Open the metadata disclosure on create and edit. Keep the existing field styling, generated field receipts and lineage, project and repository scopes, and manual editing. Verify all current provider surfaces and tighten any uncovered Studio behavior within the existing component and provider. Label proposed learning and challenges as simulated and reviewable while retaining their evidence labels. Reuse controlled phrasing and keep recorded facts stable. |
| Overview | Centralize the existing 365-day Year default and apply it to unqualified Overview links, URL reads, and period updates. Preserve explicit `period=30` and other periods and valid date ranges, including project-tab links that intend a specific period. Cap the finalized count at level four, label all five legend levels, and size the long calendar within the existing card while keeping the existing focus and drilldown. |
| Calendar Journey | Add an optional validated activity scope to list and station reads. Apply project and activity selection to the finalized query before grouping, counting, cursor navigation, and detail pagination. Reuse the predicate for card and inspector data. Keep bounded card excerpts and add evidence per source to the paginated inspector. Use distinct, theme-compatible indicators and preserve source links. |
| Project Evolution | Use saved stage membership and the finalized sources already read for eligibility and freshness. Attach a current session evidence projection and use it to show relevant content and totals for the selected activity. Keep the original stored stage, revision, fingerprint, and source availability semantics. Retain explicit Generate and Refresh, chronological fallback, and the ability to reopen saved stages. |
| Journey fidelity | Reuse React Flow for keyboard and pointer navigation, zoom, drag, and minimap. Derive repeated route and card geometry from stable chronological station indices, with separated marker and card anchors and continuous cubic curves. Make the minimap use the same geometry. Match the reference's local composition, station proportions, path layering, toolbar and inspector placement through Journey styles. Keep the shared shell, theme tokens, existing breakpoints, and real data paging. |

### Constitution check after design

| Principle | Design check |
| --- | --- |
| I. Product quality | The existing session, Journey, Overview, and insights components carry forward. Legacy management retirement leaves saved evidence accessible. The visual work is confined to approved corrections, with Journey V2 as the authoritative local reference. |
| II. Architecture | The stack and deployment stay in place. The material public contract changes for review are removal of reflection and challenge CRUD, changes to their dependent projections, an owner-only archive read, and the additive Journey scope and evidence fields. [Contract](contracts/rest-api.md#mvp-finalization-contract) |
| III. Security | Preserve owner authentication, request origin and CSRF enforcement, input validation, project deletion safeguards, private consent, and bounded queries. Historical reads are owner-only. Filter changes cannot trigger generation, acquire new GitHub data, or include drafts in finalized analytics. |
| IV. Verification | Add targeted checks for each MVP outcome, rehearse the forward upgrade and verify legacy content and migration checksums, and run existing package commands. Compare equivalent Chromium captures with the local reference in both themes, with all three modes and realistic station counts. [Verification guide](quickstart.md#mvp-finalization-verification) |
| V. Human approval | The product owner explicitly approved the specification, then the plan and its linked data-preservation and API decisions, on 2026-12-02. |
| VI. Documentation | Preserve prior decisions and release evidence. Publish the new active behavior and actual verification status in the existing requirements, architecture, database, API, roadmap, and run instructions during delivery. |

### Delivery order and acceptance

1. Capture the dirty checkout's Journey on isolated synthetic data before changing Journey source. Retain the seed, viewport, theme, and state metadata for the comparison.
2. Rehearse historical consolidation and deploy the read-only compatibility path alongside workflow retirement. Update search, export, and other dependent consumers with their scoped replacements.
3. Complete Studio and Overview corrections against the approved layouts. Verify the existing Mock AI features against real local application data and GitHub independently.
4. Deliver the unified activity scope for calendar and Evolution modes, followed by the reference-aligned shared layout and the three-mode capture comparison.
5. Run the approved verification matrix, update the existing source-of-truth documents, and report observable results, screenshot evidence, significant visual gaps, and staging or acceptance items.

[Research](research.md#mvp-finalization-research) · [Data model](data-model.md#mvp-finalization-data-and-compatibility) · [REST and UI behavior](contracts/rest-api.md#mvp-finalization-contract) · [Verification](quickstart.md#mvp-finalization-verification)

## Phase 06 — Knowledge Hub implementation plan

**Status** · The owner approved this technical plan, including the collection API and treatment of historical Difficulties, on December 3, 2026 and authorized implementation. [Specification](spec.md#phase-06--knowledge-hub) · [Findings](research.md#phase-06-findings) · [Derived entries](data-model.md#phase-06-derived-entries) · [Read API](contracts/rest-api.md#phase-06-knowledge-hub-read) · [Verification](quickstart.md#phase-06-knowledge-hub-verification)

### Backend and data

Add one owner-authenticated collection read in the Express domain router and a focused query module. Project the two saved Studio fields into at most two entries per finalized session in PostgreSQL. Exclude whitespace-only values before any totals or pagination. Use parameterized Prisma SQL with the existing schema qualification pattern. Push project and date constraints into scoped reads. Use a consistent read snapshot for library metrics, topic counts and the result page. Sort by session date, creation timestamp and numeric session ID in the requested direction, then kind in a fixed order to stabilize same-session ties.

Return full content for only the bounded page, so selecting a card opens immediately without an additional detail endpoint. Query current records on every read. Return only the fields in the read contract. Existing owner authentication, transport and cache controls apply. Existing validation covers IDs, calendar dates, bounds and pagination. The current database schema and dependencies suffice.

### Frontend and design

Add a protected `/knowledge` route and fifth navigation item after Journey. Use the existing shell and theme tokens. Place the three metrics by the heading, followed by grouped search and type, project, date, topic and sort controls, the topic explorer and a regular responsive grid. Use visibly distinct type labels, truncated previews, aligned footers and links to `/sessions/:sessionId`. Limit styling to this page. The export's decorative header actions and example content fall outside scope.

Keep applied criteria and pagination in URL parameters. Reset the offset on criteria changes and support return to the first page when deletion empties a later one. Use shared resource, retry, date, project-option and pagination utilities. Revalidate on entry and window refocus. Key the open drawer by source ID and kind, refresh it from the current result, and dismiss it when that entry disappears. Reuse the native dialog approach, safe Markdown renderer and existing focus conventions. Ensure the drawer fits the viewport, scrolls and restores focus.

### Constitution check

The scoped API is the sole proposed public contract addition. The existing layered monolith, single-owner boundary and session lifecycle remain authoritative. Request validation and owner-only field selection cover the new read surface. The linked verification guide covers integration, production builds and the three browser states. No new persistence, migration, provider, dependency or unrelated screen work is required. Under principle V, explicit approval of this plan and its linked contract precedes task generation and implementation.
