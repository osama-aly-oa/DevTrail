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

**OpenAI.** Synchronous structured requests pass through server-side evidence validation and fixed-origin transport. Project, verified repository, purpose and disclosure version scope private consent. Dispatch checks and revocation use the same project lock. Provider calls are bounded and raw inputs stay out of diagnostics. Applying proposals requires an owner action. Evolution compares source and result versions before replacing saved stages. [Provider contracts](../specs/003-development-journey-release/contracts/integrations.md)

## Query and reporting design

Analytics read a consistent snapshot of canonical records. Session time comes from recorded, finalized sessions. Projects with work can be compared without storing aggregate counters. When several technologies or categories share a session, minutes are split evenly within each breakdown and integer remainder minutes go to the earliest labels. Each matching label still counts that session. Learning activity derives from learning notes and the Learning category. Date-only and timestamp events group in the Istanbul calendar. Search uses bounded database queries.

The release Overview uses period-based finalized counts and full-history streaks in the selected project scope. Daily and Weekly Journey group finalized dates without calling an AI provider. React Flow renders a shared canvas for those modes and persisted Evolution stages. [Release plan](../specs/003-development-journey-release/plan.md)

Reports are stored as reviewed Markdown snapshots. The frontend renders the report and can download Markdown or hand its print layout to the browser for PDF. Settings export a JSON snapshot of workspace records and integration metadata. Binary attachments are available from their sessions. [Database design](DATABASE.md)
