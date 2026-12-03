# Tasks — Project Workspace Challenges

The approved [plan](plan.md) reuses the existing session endpoint and frontend setup.

## Review technical challenges (P1)

- [x] T001 [US1] Add browser regression coverage for navigation, filtering, ordering, pagination, source updates, and the empty state in `frontend/e2e/overview.spec.ts`.
- [x] T002 [US1] Add the tab and session panel in `frontend/src/features/projects/ProjectPage.tsx` using the existing [session fields](data-model.md) and [workspace contract](contracts/workspace.md).
- [x] T003 [US1] Preserve the existing note styling and show the full challenge in `frontend/src/features/projects/projects.css`.

## Verification and documentation

- [x] T004 [P] Record the tab order and behavior in `docs/REQUIREMENTS.md`.
- [x] T005 Run the `specs/004-project-challenges/quickstart.md` verification and record the results.

T001 defines the regression before T002 and T003. T004 can proceed independently. T005 follows the workspace changes.

## Verification on 2026-12-03

- Frontend lint, type check, build, and all 14 unit tests passed. Vite reported a module directive warning in `react-compiler-runtime`.
- Backend type check, build, all 26 unit tests, and all 48 PostgreSQL integration tests passed.
- All 4 focused Playwright tests and all 30 tests in the full browser suite passed. The focused test covers the source link and refresh, project and status filtering, blank content, ordering across pages, and the empty state.
- Compared Learning Outcomes and Challenges in Chromium at 1280 px and 320 px. The panel and row styles matched, and the full multiline challenge was visible.
