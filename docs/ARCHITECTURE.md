# DevTrail Architecture

## Application structure

DevTrail is a layered monolith in a two-package monorepo. `backend/src/app.ts` constructs Express and mounts the REST routers independently of server startup. Authentication lives in `auth/`, canonical records and read models in `domain/`, and external provider clients and integration routes in `integrations/`. Zod validates external input, Prisma manages persistence and transactions, and the shared error handler returns JSON errors without provider responses, credentials, or request body details.

The Vite frontend uses React, TypeScript, Tailwind CSS, React Router, Axios, and Redux Toolkit. React Router owns workspace navigation and Redux keeps the owner session available to the transport layer. The browser stores the theme and sidebar preferences. The command palette opens with Ctrl+K or Cmd+K, and workspace pages use the shared shell, type, semantic color, form, and status components.

Frontend and API share a browser origin. Vite proxies API requests in development. In production the host serves the frontend assets and forwards `/api/*` to Express under the same HTTPS origin. [Local and production setup](../README.md)

<a name="approved-authentication-design"></a>
<a name="selected-session-and-csrf-settings"></a>

## Authentication and request protection

The PostgreSQL-backed owner session expires seven days after login. The server and cookie enforce the same deadline, and the session store periodically prunes expired rows. Logins regenerate the session ID, and logout destroys its server-side record and clears the cookie. Provisioning stores an Argon2id password hash. The session cookie is host-only, HTTP-only, `SameSite=Lax`, uses `Path=/`, and sets `Secure` on HTTPS. Local loopback HTTP is permitted in development and tests. TLS termination requires explicit trusted proxy configuration.

Protected routes require an active owner session. Writes validate the browser `Origin` or the origin of `Referer` when `Origin` is absent. Authenticated writes also require the session-bound `X-CSRF-Token` header. Login is rate-limited and returns generic invalid-credential errors. A frontend request rejected for a rotated CSRF token can obtain the new owner session and retry once.

React Router waits for `GET /auth/me` before opening the workspace. Redux Toolkit keeps session state in page memory with DevTools disabled. The browser manages the session cookie, and an ended session returns the owner to sign-in.

The Markdown renderer escapes content and validates supported link protocols. Attachments are authenticated downloads with type and size checks, `Content-Disposition: attachment`, `nosniff`, and a sandbox policy. File signatures validate the declared image and PDF types.

## External integrations

**GitHub.** The server uses a fixed GitHub REST origin and bounded read requests. Multiple projects can bind the same repository ID. The session editor pins a branch head, scopes selected commits and retains saved provenance independently of the active binding. Explicit branch creation uses a separate write PAT and a durable request receipt. Legacy synchronization retains its lease and retry behavior.

## Assisted documentation and insights

The in-process Mock AI provider generates Studio proposals, Evolution stages, and insight previews from typed, bounded workspace evidence. Scoped authorization, proposal digests, and deterministic dates and durations remain in the domain services. Studio requires owner approval for proposals. Evolution checks source and result revisions before replacing saved stages. The separate GitHub integration handles discovery and writes. [Mock AI contract](../specs/003-development-journey-release/contracts/mock-ai.md)

Private-evidence checks use stored repository visibility, the current binding where available, and per-field lineage. Older snapshots marked public may carry an incorrect classification even after the write-path fix. The release gate documents the remaining risk and the limits of the owner-only and in-process safeguards. [Historical GitHub evidence](ROADMAP.md#historical-github-evidence)

## Query and reporting design

Knowledge Hub projects Learning Notes and Challenges into distinct entries identified by source session ID and content kind. PostgreSQL filters finalized records, counts entries and tags, and pages the ordered results in a repeatable-read transaction. React renders one bounded page and uses its saved content in the drawer. The protected route revalidates on entry and window focus. The database schema and session authoring paths are shared with the existing workspace. [Knowledge Hub plan](../specs/003-development-journey-release/plan.md#phase-06--knowledge-hub-implementation-plan)

Analytics read a consistent snapshot of canonical records. Session time comes from recorded, finalized sessions. Projects with work can be compared without storing aggregate counters. When several technologies or categories share a session, minutes are split evenly within each breakdown and integer remainder minutes go to the earliest labels. Each matching label still counts that session. Learning activity derives from learning notes and the Learning category. Date-only and timestamp events group in the Istanbul calendar. Search uses bounded database queries.

Overview uses scoped finalized counts and full-history streaks. Daily and Weekly Journey apply project and activity predicates before aggregation and cursor paging. Project Evolution projects current source evidence onto saved stages and keeps regeneration explicit. React Flow renders the shared canvas with the same geometry in the minimap. Historical standalone reflection and challenge rows stay in the original tables, with owner-only reads in existing detail and export workflows. [MVP plan](../specs/003-development-journey-release/plan.md#mvp-finalization-implementation-plan)

Reports are stored as reviewed Markdown snapshots. The frontend renders the report and can download Markdown or hand its print layout to the browser for PDF. Settings export a JSON snapshot of workspace records and integration metadata. Binary attachments are available from their sessions. [Database design](DATABASE.md)
