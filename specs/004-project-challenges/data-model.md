# Data Model — Project Workspace Challenges

Use the existing [DevelopmentSession](../../docs/DATABASE.md) record. `projectId` associates it with the selected project. `status` must be `final`, and `challenges` must contain text after trimming. Render the same session's `title`, `sessionDate`, and recorded `challenges`, and use `id` for the source link. The view performs reads only.
