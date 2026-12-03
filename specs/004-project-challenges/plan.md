# Implementation Plan — Project Workspace Challenges

- **Date** 2026-12-03
- **Checkout** `003-development-journey-release`
- **Status** Approved in conversation on 2026-12-03
- **Specification** [Project Workspace Challenges](spec.md), approved in conversation on 2026-12-03.

## Summary

Append Challenges to the existing workspace navigation. Render a read-only, project-scoped session list using the Learning Outcomes panel and row styles.

## Technical Context

The application uses React, TypeScript, React Router, Express, and PostgreSQL. The Challenges panel will use the frontend's existing session API client. Playwright covers the browser workflow.

- Add the `challenges` key to the workspace navigation, using the established `?tab=challenges` route.
- Load records with `useResource` and `getAllSessions({ projectId, status: 'final', sort: 'newest' })`. Exclude blank challenge text after the paginated session request. Reload when the owner opens or returns to the tab.
- Reuse the existing panel, title, help-text, list, link, and note styles, along with shared loading and failure components. Give challenge text the existing note typography and allow it to expand beyond the preview clamp.
- Use the existing session title and date formatters. Use the source session link on each row.
- Update the existing workspace navigation expectation, add focused browser coverage, and update the Project Workspace paragraph in the product requirements.

## Constitution Check

| Principle | Application |
| --- | --- |
| Simplicity and product quality | Reuse the existing panel and session conventions with a read-only view. |
| Maintainable architecture | Keep the addition inside the existing project feature. Reuse the existing session endpoint, response fields, ordering, and storage. |
| Security by default | Request data through the authenticated client, passing the current project and finalized status. Render recorded text using React's escaping. |
| Verified implementation | Verify the workspace behavior and adjacent regressions with the [validation guide](quickstart.md). |
| Human-led engineering | The owner approved the specification. There are no clarification artifacts. Obtain plan approval before generating tasks and implementing. |
| Minimal documentation | Keep source documentation edits to the Project Workspace requirements paragraph. |

## Project Structure

- `frontend/src/features/projects/ProjectPage.tsx` and `projects.css` for the tab and panel.
- `frontend/e2e/overview.spec.ts` for the existing navigation assertion and a focused Challenges regression test.
- `docs/REQUIREMENTS.md` for the project tab order and behavior.

Design references: [research](research.md), [data model](data-model.md), [workspace contract](contracts/workspace.md), and [validation guide](quickstart.md).
