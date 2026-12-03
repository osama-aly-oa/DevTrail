# DevTrail v1.0.0 · Proposed release notes

DevTrail gives one owner a private workspace to record development work, follow project progress, and find lessons and challenges in their original context.

## Highlights

- **Overview and projects.** Follow recorded time, finalized activity, and streaks. Filter the year heatmap and open the sessions behind each date. Project workspaces show progress, history, learning outcomes, and technical challenges.
- **Session Studio.** Start from a project and date, save drafts, review optional GitHub evidence and simulated AI suggestions, then finalize documented work explicitly.
- **Development Journey.** Explore daily and weekly stations, filter by activity, and follow evidence back to its source. Project Evolution offers saved stages and a chronological fallback.
- **Knowledge Hub.** Search saved learning and challenge entries from finalized sessions. Filter by topic, project, type, and date, then open the source session.
- **Historical records.** The forward upgrade preserves original reflections, challenges, attachments, GitHub provenance, and older AI records. Related details and Settings export retain access to historical evidence.

## Install or upgrade

Use Node.js 26.13.1 and PostgreSQL 18. Apply the nine Prisma migrations with `npm run db:migrate` from `backend/`. For upgrades, back up the database and rehearse the migration first. [Setup and verification](../README.md) · [Database migration and recovery](DATABASE.md)

Mock AI runs inside the backend and uses available workspace evidence. OpenAI and Ollama integration are outside this release. Private GitHub live reads, scoped branch writes, staging HTTPS and proxy behavior, and historical evidence classification remain production gates. [Verification and release gates](ROADMAP.md#v100-release-preparation)
