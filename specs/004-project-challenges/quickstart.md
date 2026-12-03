# Validation — Project Workspace Challenges

Use the repository's [verification setup](../../README.md#verification), including a dedicated fixture database for browser tests.

1. In `frontend/`, run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`.
2. With both packages built and the browser fixture configured, run `npm run test:e2e` in `frontend/`. The workspace tests cover the exact tab order, two projects, draft and blank challenge exclusions, date order, content, navigation, source edits, and the empty state. Run the full suite to check adjacent features.
3. Compare Challenges and Learning Outcomes at a desktop and a narrow viewport. Check heading, subtitle, panel and row styling, readable multi-line content, and workspace navigation fit.
