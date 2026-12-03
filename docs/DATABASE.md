# DevTrail Database Design

DevTrail uses PostgreSQL and Prisma Migrate. Use UTF-8 with ICU support for normalized, case-insensitive project and challenge name comparisons.

<a name="approved-decisions"></a>

## Migrations

| Migration | Effect |
| --- | --- |
| `20261126000000_backend_core` | Creates the project, development session, owner account, and HTTP session tables, indexes, and constraints. |
| `20261127000000_developer_growth` | Adds project and session fields, new growth and integration tables, foreign keys, checks, and indexes. Existing projects receive `active`, existing sessions receive `final`, and new label arrays are empty. Optional duration, title, and other new text are nullable. |
| `20261201000000_journey_compatibility` | Adds session revision and documentation fields, restores historical deletion protection, indexes finalized dates, and snapshots legacy GitHub links. |
| `20261201001000_journey_github` | Allows repository sharing between projects and adds binding revisions and branch creation receipts. |
| `20261201002000_journey_ai` | Adds per-field provenance and purpose-scoped private repository consent. |
| `20261201003000_journey_evolution` | Persists one versioned Evolution result and source fingerprint per project. |
| `20261202000000_phase05_ollama_consent` | Applied historical migration. It widened the provider constraint to allow Ollama grants alongside OpenAI grants. |
| `20261202001000_phase05_mock_consent` | Adds `mock` to the consent provider constraint. Existing grants and provenance retain their original identities. |
| `20261202002000_mvp_session_history` | Copies unambiguous linked historical evidence into empty session fields. Original records and links remain available through read-only history and export. |

Apply pending migrations with `npm run db:migrate` from `backend/`. Versioned SQL carries checks, triggers, and expression indexes that Prisma model definitions alone cannot represent. Apply migrations to the configured database and keep deployed migration files immutable.

The v1.0.0 candidate has nine migrations. The Prisma relation and sequence definitions align with the existing database. Fresh and restored PostgreSQL fixtures matched all nine applied SQL checksums, and the fresh database reported no Prisma schema drift. [Final migration verification](ROADMAP.md#v100-release-preparation)

Mock AI uses existing project, session, GitHub, consent, and Evolution tables. Historical grants, session provenance, and saved Evolution results remain readable. [Data compatibility](../specs/003-development-journey-release/data-model.md#phase-05--mock-ai-data-and-compatibility)

The MVP migration preserves reflection and challenge records and their joins. It copies eligible text once, retains session timestamps, and increments revision for affected sessions. Existing notes, untitled finalized sessions, and ambiguous or oversized sources are preserved through their original records. [Historical data rules](../specs/003-development-journey-release/data-model.md#mvp-finalization-data-and-compatibility)

The `workFocus` column and any associated proposal lineage are retained as historical storage. Session writes leave both intact. Studio metadata and its approval lineage use the existing session columns and JSON field, with no migration required.

## Relationships and deletion

- `development_session` requires a project. Projects with sessions, milestones, or challenges are protected by restricting foreign keys.
- Attachments use bounded `BYTEA` rows and cascade with a deleted session. Five attachments are allowed per session. The API locks the parent session before testing that quota.
- Milestones, challenges, learning goals, insights, and reflections can link to multiple sessions. Deleting a session removes links while preserving the other records. Challenges have a project-scoped, case-insensitive name constraint.
- Learning goals, reports, insights, and reflections may have no project. When linked, they protect the project from deletion. Saved Evolution also protects its project.
- Each project can connect one GitHub repository. Several projects can share a verified repository ID. Live import links are scoped by project, while saved session contexts and commit SHAs survive disconnection and reassignment.

<a name="selected-text-limits"></a>
<a name="package-01-design-work"></a>

## Data conventions

- Domain IDs use `BIGINT` identity values and serialize as decimal strings. Event timestamps use `TIMESTAMPTZ(3)`. Record calendar dates use PostgreSQL `DATE`.
- Session date validation retains the Istanbul-calendar database trigger. Completed milestones and archived resolved challenges retain their matching dates. Finalized writes require a title and summary. Historical untitled finals remain readable. Recorded duration is nullable or 1–1,440 minutes.
- Project names are limited to 120 characters and descriptions to 2,000. Session titles are limited to 160 and the summary and longer session notes to 5,000 each. Reports and insights can hold 30,000 characters.
- Text limits count Unicode code points. Project-name uniqueness uses NFC normalization and an ICU collation that ignores case and preserves accent distinctions.
- Technologies and tags accept 24 labels of up to 80 code points. References accept up to 24 HTTP(S) links. Optional empty text is generally stored as null.
- Queries use the project and session ordering indexes, project and milestone date lookups, challenge resolution dates, GitHub activity order and date indexes, and foreign-key indexes where needed. Analytics come from original records without materialized counters.

[Prisma schema](../backend/prisma/schema.prisma) · [API contract](API.md) · [Migration rehearsal and recovery](../specs/003-development-journey-release/data-model.md#forward-migration-and-recovery)
