# Feature Specification — Project Workspace Challenges

- **Created** 2026-12-03
- **Status** Approved in conversation on 2026-12-03

This addition extends the [Project Workspace requirements](../../docs/REQUIREMENTS.md#project-workspace) within the existing [architecture](../../docs/ARCHITECTURE.md), [data model](../../docs/DATABASE.md), and [API contracts](../../docs/API.md). See the [delivery roadmap](../../docs/ROADMAP.md) and [verification commands](../../README.md#verification).

## User Scenarios & Testing

### Review technical challenges for a project (P1)

As the DevTrail owner, I can review the challenges recorded during a project and open each source session for context.

Verify this independently with two projects, multiple finalized sessions with challenges on different dates, a draft with a challenge, and finalized sessions with blank challenge content.

1. Given an open project, the workspace navigation shows Project Overview, Analytics, GitHub, Learning Outcomes, and Challenges in that order.
2. When the owner opens Challenges, the panel shows the heading “Technical challenges” and a short subtitle. Its layout, typography, spacing, colors, borders, and list styling match Learning Outcomes.
3. Given the mixed sessions above, opening Challenges shows only the current project's finalized sessions with recorded challenge text, in descending session date order. Each row shows the session title, date, and recorded challenge content.
4. Selecting a session title opens that original session. Returning to Challenges after saving a source edit shows the updated content. Clearing the challenge or deleting the source session removes its row on return.
5. A project with no qualifying sessions shows an empty state styled like Learning Outcomes.

### Edge Cases

- Missing, empty, and whitespace-only challenge content count as blank.
- Sessions on the same date follow the existing newest-first session order. Qualifying entries remain available across existing session page boundaries.

## Requirements

### Functional Requirements

- **FR-001** Add Challenges immediately after Learning Outcomes in the Project Workspace navigation.
- **FR-002** Use the existing Learning Outcomes visual structure for the Challenges heading, subtitle, related-session list, and empty state.
- **FR-003** Display only finalized sessions for the current project with non-blank recorded challenge text, newest first. Each row shows its title, date, and challenge content. The title opens the original session.
- **FR-004** Show the latest source session data when the owner opens or returns to Challenges.

### Scope

The addition is read-only and project-scoped. Search, extra filters, statistics, charts, new cards, dropdowns, independent challenge authoring, storage changes, and AI changes are out of scope. Learning Outcomes, Knowledge Hub, and the other existing features are outside the change scope.

### Key Entities

- **Project** owns the development sessions considered by its Challenges tab.
- **Development session** provides its finalized status, title, date, challenge content, and source link.

## Success Criteria

- **SC-001** An automated workspace test verifies the exact navigation order, inclusion and exclusion rules, newest-first order, visible row content, source link, source edit refresh, and empty state.
- **SC-002** Compare the Challenges and Learning Outcomes panels for visual consistency and verify existing workspace behavior with the relevant regression tests. Run the relevant tests, type checks, linting, and build before handoff.
