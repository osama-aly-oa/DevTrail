<div align="center">

# DevTrail

**A private developer journal that connects coding sessions, GitHub commits and lessons learned.**

![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Express](docs/badges/express-5.svg)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)

[![DevTrail walkthrough showing the project timeline, coding sessions, activity and Knowledge Hub](docs/demo/DevTrail_Preview.gif)](https://cdn.jsdelivr.net/gh/osama-aly-oa/DevTrail@8466c59f3b3cfb03f20f26fb2fa4cdf0280f051b/docs/demo/DevTrail_Walkthrough.mp4)

[**Watch demo**](https://cdn.jsdelivr.net/gh/osama-aly-oa/DevTrail@8466c59f3b3cfb03f20f26fb2fa4cdf0280f051b/docs/demo/DevTrail_Walkthrough.mp4) (1:03) · [Engineering decisions](#engineering-decisions) · [Run locally](#local-setup) · [Run tests](#verification)

</div>

A month after fixing a sync bug, can you remember how you verified the fix? In DevTrail, search for the challenge, open the original session and revisit the notes and commits you saved together.

<a href="docs/screenshots/journey.png"><img src="docs/screenshots/journey.png" width="100%" alt="Development Journey showing weekly milestones along a project timeline"></a>

| Overview · Activity calendar | Knowledge Hub · Notes and challenges |
| :---: | :---: |
| [![Recorded time, streaks and a calendar of finalized sessions](docs/screenshots/overview.png)](docs/screenshots/overview.png) | [![Searchable notes and challenges with links to the original sessions](docs/screenshots/knowledge-hub.png)](docs/screenshots/knowledge-hub.png) |

[View Session Studio](docs/screenshots/session-studio.png) · *The walkthrough and screenshots use sample data.*

## How DevTrail works

1. **Record a session.** Choose a project and date, describe what changed and attach relevant GitHub commits. Optional AI suggestions are simulated and require your review.
2. **Track progress.** Finalize the session to update your activity calendar, recorded time and streaks. Select a day to see the work behind its count.
3. **Explore the journey.** Switch between daily and weekly views, or open Project Evolution to see how the project developed across stages.
4. **Find a lesson.** Filter the Knowledge Hub by topic, project or date. Open a note or challenge to return to its source session.

## Engineering decisions

| Decision | Why it matters |
| --- | --- |
| Count only finalized sessions | A draft can stay open across several days without inflating activity totals. |
| Preserve selected GitHub commits with each session | Earlier work stays traceable even if the project later points to another repository. |
| Group sessions by Istanbul calendar dates | The activity calendar and weekly timeline agree on when a day ends. [Calendar tests](backend/test/journey.test.ts) cover the Sunday-to-Monday boundary. |
| Keep timeline positions stable as history grows | Adding a session keeps earlier milestones in place. [Layout tests](frontend/src/features/journey/layout.test.ts) check spacing and connections. |

## Stack and architecture

DevTrail serves one owner. The React app and Express API share an origin. The server manages the owner session in PostgreSQL and handles GitHub requests.

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, Redux Toolkit, React Flow |
| Backend | Node.js, Express, Zod |
| Database | PostgreSQL, Prisma |
| Testing | Vitest, Supertest, Playwright |

[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Database](docs/DATABASE.md)

<a name="backend-setup-and-development"></a>

## Local setup

Use Node.js 26.13.1, npm 10.8.3, and PostgreSQL 18 with UTF-8 and ICU support. Create a local PostgreSQL database and a role that can run migrations in its schema. Copy `backend/.env.example` to `backend/.env` and fill in the following values. [Environment example](backend/.env.example)

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL for the local database |
| `SESSION_SECRET` | 32 random bytes encoded as 64 hexadecimal characters. The environment example includes a generation command. |
| `APP_ORIGIN` | `http://127.0.0.1:5173` for the default Vite server |
| `OWNER_USERNAME`, `OWNER_PASSWORD` | Initial owner credentials. Use a nonblank password of 12–256 Unicode code points. |
| `PORT` | Backend listener port, defaulting to 3000 |
| `GITHUB_TOKEN`, `GITHUB_BRANCH_WRITE_TOKEN` | Optional server-side credentials, scoped as described below |
| `TRUSTED_PROXY_IPS` | Comma-separated, explicitly trusted proxy IP addresses for upstream TLS termination |

Run from `backend/`. The seed retains the existing owner credentials on repeat runs.

```sh
npm ci
npm run db:migrate
npm run db:seed
npm run dev
```

<a name="frontend-setup-and-development"></a>

In a second terminal, run from `frontend/`.

```sh
npm ci
npm run dev
```

Open [the local workspace](http://127.0.0.1:5173) and sign in as the provisioned owner. The browser origin must match `APP_ORIGIN` exactly. Vite proxies `/api` to the backend on port 3000. Set the frontend process variable `DEVTRAIL_API_PORT` if you change that port.

For an existing database, back up and rehearse the upgrade before running `npm run db:migrate` from `backend/`. Run `npm run db:status` to check the applied migrations. The forward migrations preserve legacy sessions and evidence. [Database migration and recovery](docs/DATABASE.md)

## GitHub setup

Connect a repository in the project's **GitHub** tab, then review and select commits in Session Studio. Public repositories support anonymous reads within GitHub's rate limits. For private repositories, set `GITHUB_TOKEN` to a fine-grained personal access token scoped to the selected repositories with Contents read. Legacy sync additionally uses Pull requests read. To enable explicit branch creation, set a separate `GITHUB_BRANCH_WRITE_TOKEN` with Contents write for the selected repositories. [GitHub integration contract](specs/003-development-journey-release/contracts/integrations.md)

## AI assistance

The release ships **Mock AI**, an in-process simulator that uses session notes, workspace history, and eligible GitHub summaries already available to DevTrail. It powers Studio proposals, Project Evolution stages, and project and workspace insights. Studio proposals require owner review before they can change a session. Owner authorization governs private evidence within each supported scope. Generation requires no AI credentials or network calls. Historical provider records are preserved. OpenAI, Ollama, and other real inference providers are outside v1.0.0 scope. [Mock AI verification](specs/003-development-journey-release/quickstart.md#phase-05--mock-ai-verification)

<a name="frontend-verification"></a>
<a name="testing-and-build"></a>

## Verification

Run the backend checks from `backend/` and frontend checks from `frontend/`.

| Backend | Frontend |
| --- | --- |
| `npm run db:validate` | `npm run lint` |
| `npm run typecheck` | `npm run typecheck` |
| `npm test` | `npm test` |
| `npm run test:db` | `npm run test:e2e` |
| `npm run build` | `npm run build` |

GitHub Actions runs these checks on pull requests targeting `main` and on pushes to `main`, using PostgreSQL 18. [Backend CI](.github/workflows/backend-ci.yml) · [Frontend CI](.github/workflows/frontend-ci.yml)

Set `TEST_DATABASE_URL` to a dedicated `devtrail_test_*` database, separate from the application database. The PostgreSQL suite applies all migrations in an isolated fixture schema and cleans up that schema when finished.

For browser tests, migrate and seed a dedicated `devtrail_test_*` database with fixture credentials. Build both packages, provide `E2E_DATABASE_URL`, `E2E_OWNER_USERNAME`, and `E2E_OWNER_PASSWORD`, then run `npx playwright install chromium` and `npm run test:e2e` from `frontend/`. Set `E2E_CHROMIUM_PATH` to use an installed Chromium browser and `E2E_CAPTURE=1` to save screenshots in `frontend/test-results/`. The suite starts the API on port 3102 and Vite preview on port 5174. Override the defaults with `E2E_API_PORT` and `E2E_BROWSER_PORT`. [MVP local verification and release status](docs/ROADMAP.md#mvp-finalization-verification)

## Spec-driven development

The [DevTrail Constitution](.specify/memory/constitution.md) governs feature work and
material changes. Humans own requirements, specifications, architecture, technical
planning, and acceptance criteria. AI agents assist throughout the process and
primarily implement and verify approved decisions. [Engineering instructions](AGENTS.md)

Use Python 3.11 or newer as `python` with the checked-in skills. For Spec Kit CLI maintenance, install the pinned release with `python -m pip install specify-cli==1.4.5` in an isolated Python environment and confirm it with `specify version`. [Upstream license](.specify/LICENSE)

1. In Spec Kit, document the outcome, compatibility boundaries, acceptance criteria,
   and applicable test requirements in the feature specification. Obtain explicit
   human approval of the specification before advancing.
2. If open questions require clarification, obtain explicit human approval of the
   clarification artifacts before planning.
3. In the plan's Constitution Check, explain how the design preserves useful
   functionality, visual quality, usability, and product value where applicable.
   Identify reused components, justify new abstractions and dependencies through
   concrete requirements, and include verification commands. Obtain explicit human
   approval of the planning artifacts before generating tasks.
4. Generate tasks from the approved plan. Implement and verify the approved decisions.

## Deployment and known limitations

The deployment target serves `frontend/dist/` and the built Express API under one HTTPS origin. Forward `/api/*` to Express and serve the SPA entry point for browser routes. Set `NODE_ENV=production`, `APP_ORIGIN` to the HTTPS origin, and `TRUSTED_PROXY_IPS` to the explicitly trusted addresses when TLS terminates upstream. Apply migrations and provision the owner as needed before `npm start`. `GET /api/v1/health` provides HTTP liveness.

Production deployment remains gated on staging HTTPS and proxy validation, scoped private GitHub reads and branch writes, and review of historical GitHub evidence whose stored visibility may be stale. Use synthetic or independently verified public evidence for demonstrations. [Release gates and technical debt](docs/ROADMAP.md#v100-release-preparation) · [v1.0.0 release notes](docs/RELEASE_NOTES.md)

[Requirements](docs/REQUIREMENTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Database](docs/DATABASE.md) · [API](docs/API.md) · [Roadmap](docs/ROADMAP.md)
