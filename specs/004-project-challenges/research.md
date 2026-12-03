# Research — Project Workspace Challenges

Use the [existing session listing](../../docs/API.md#projects-and-sessions). Learning Outcomes already uses `getAllSessions` with a project and finalized status. The helper follows offset pages and preserves the API's descending session date, creation date, and ID order. Filtering blank challenge text after reading those pages retains qualifying sessions beyond the first page.

The knowledge listing can also return challenge records. The session client is the direct source and uses the same retrieval path as Learning Outcomes. Returning from a session remounts the Challenges panel and reads the current data through `useResource`.
