# DevTrail Requirements

DevTrail helps a single owner record, understand, and improve their software engineering practice. Development sessions remain the source of development activity. Public registration, multiple owners, collaboration, and general task management are outside the V2 baseline.

Phase 06 adds Knowledge Hub as the fifth primary destination. The owner can search saved Learning Notes and Challenges from finalized sessions, explore their session tags, read entries, and reopen the source session. The approved scope and design references are recorded in the [Knowledge Hub specification](../specs/003-development-journey-release/spec.md#phase-06--knowledge-hub).

The approved Phase 05 demonstration uses contextual, simulated AI grounded in DevTrail records without external inference. It preserves the approved interface, manual workflows, and independent GitHub integration. [Phase 05 requirements and acceptance criteria](../specs/003-development-journey-release/spec.md#phase-05--comprehensive-mock-ai-experience-and-repository-cleanup)

The approved MVP finalization makes Development Sessions the source of learning and challenges. It retires standalone reflection, challenge, resolution, and knowledge verification workflows while preserving historical evidence. Overview defaults to Year and uses fixed finalized-session heatmap levels of 0, 1, 2, 3, and 4 or more. One Journey offers Daily, Weekly, and Project Evolution with four activity scopes and source-session access. Journey V2 governs the Journey design. [MVP acceptance criteria](../specs/003-development-journey-release/spec.md#mvp-finalization-and-product-simplification) · [Reference index](https://github.com/osama-aly-oa/DevTrail/blob/aa2ce6c19f264c22b7935a4b3142e8fcd9192922/docs/DevTrail-design-references/docs/design/README.md)

## Project Workspace

The Project Workspace provides five direct tabs ordered as Project Overview, Analytics, GitHub, Learning Outcomes, and Challenges. Learning Outcomes shows Technology Exposure and Related Sessions. Challenges shows non-blank challenge content from the project's finalized sessions, newest first, with links to the source sessions. The workspace retires its Insights and Roadmap views, including Milestones, and retires Learning Trend and Learning Goals. Existing records remain in storage and are available through Settings export. Standalone Insights and Roadmap remain available where other workspace views use them.

## Preserved V2 baseline under review

The table and business rules below record the V2 baseline. The approved Development Journey Release supersedes the affected authoring, navigation, analytics, and GitHub rules. Existing records stay accessible. [Release requirements and acceptance criteria](../specs/003-development-journey-release/spec.md) · [Spec-driven development](../README.md#spec-driven-development)

| Area | Implemented behavior |
| --- | --- |
| Overview and analytics | Date- and project-scoped activity, counts, time trends, streaks, contribution heatmap, breakdowns, recent sessions, milestones, and saved insights |
| Sessions | Manual editing, draft and final states, activity classification, search and filters, Markdown and code blocks, references, attachments, and GitHub links |
| Projects and timeline | Project status and stack, journey review, chronological events, date and event filters, contextual details, and milestone progress |
| Learning, challenges, and roadmap | Session-based practice history, learning goals and self-assessment, reusable technical challenges, and milestone completion criteria |
| Insights and reflection | Manually written observations, retrospectives, engineering questions, personal answers, and review notes with optional links to related sessions |
| Reports and tools | Manually written reports or editable summaries from stored records, Markdown export, browser Print/Save as PDF, GitHub sync, grouped search, and workspace settings |

<a name="business-rules"></a>

## Baseline business rules

- Projects have case-insensitively unique names. Their statuses are Planned, Active, On Hold, Completed, and Archived.
- Every session belongs to an existing project. The date can be today or earlier in `Europe/Istanbul`. Multiple sessions can share a date.
- Final sessions require a nonblank summary. Drafts allow incomplete details and are excluded from session analytics and report activity totals.
- Duration is optional and measures recorded activity. Learning evidence and self-assessed understanding are recorded separately.
- Milestone progress counts expressly completed milestones and completion criteria recorded by the owner. Challenge records can link to multiple sessions.
- GitHub connections are one per project and one per repository. Imported activity retains its source identity and can be linked to sessions in that project.
- Projects with development sessions, milestones, or challenges are protected from deletion. Destructive workspace actions require confirmation in the interface.

## Approved domain model

The original MVP model included a project with a name, optional description, and creation and update timestamps. A development session included a project, date, work summary, optional focus, learning notes, difficulties and next steps, and creation and update timestamps. V2 extends those records with the fields described in the API contract.

Work Summary is the primary record of completed work. Studio retires Work Focus and preserves its historical values in storage. Mock AI supports proposals for title, work summary, learning notes, challenges, technologies, tags, and existing activity categories, alongside the existing technical decisions proposal. Technologies, tags, and categories are optional and approved suggestions add to manual values. Reference links are entered manually.

[API contracts](API.md) · [Release verification and limitations](ROADMAP.md)
