# Project Workspace Contract — Challenges

Open `/projects/:projectId?tab=challenges` directly or select Challenges after Learning Outcomes in the project navigation. The active link receives `aria-current="page"`.

The panel shows “Technical challenges”, a short subtitle, and the related sessions list or an empty state. Each row links its title to `/sessions/:sessionId`, then shows the date and recorded challenge text. The existing [session API](../../../docs/API.md#projects-and-sessions) supplies authenticated, paginated records.
