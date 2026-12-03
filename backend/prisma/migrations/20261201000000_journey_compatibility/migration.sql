BEGIN;

ALTER TABLE development_session
    ADD COLUMN "technicalDecisions" TEXT,
    ADD COLUMN "challengesNotes" TEXT,
    ADD COLUMN revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
    ADD COLUMN "clientRequestId" UUID,
    ADD COLUMN "createRequestDigest" TEXT,
    ADD CONSTRAINT development_session_decisions_check CHECK (char_length("technicalDecisions") <= 5000),
    ADD CONSTRAINT development_session_challenges_notes_check CHECK (char_length("challengesNotes") <= 5000);

CREATE UNIQUE INDEX development_session_client_request_id_key ON development_session ("clientRequestId");
CREATE INDEX development_session_final_project_date_idx ON development_session ("projectId", "sessionDate", id) WHERE status = 'final';
CREATE INDEX development_session_final_date_idx ON development_session ("sessionDate", id) WHERE status = 'final';

-- Existing untitled finals remain valid historical reads until a new finalized write.
CREATE FUNCTION devtrail_final_title_guard() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    IF NEW.status = 'final' AND NOT COALESCE(devtrail_nonblank(NEW.title), FALSE) THEN
        RAISE EXCEPTION USING ERRCODE = '23514',
            CONSTRAINT = 'development_session_final_title_check',
            MESSAGE = 'A finalized session requires a title.';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER development_session_final_title
    BEFORE INSERT OR UPDATE ON development_session
    FOR EACH ROW EXECUTE FUNCTION devtrail_final_title_guard();

ALTER TABLE learning_goal DROP CONSTRAINT "learning_goal_projectId_fkey",
    ADD CONSTRAINT "learning_goal_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE report DROP CONSTRAINT "report_projectId_fkey",
    ADD CONSTRAINT "report_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE insight DROP CONSTRAINT "insight_projectId_fkey",
    ADD CONSTRAINT "insight_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE reflection DROP CONSTRAINT "reflection_projectId_fkey",
    ADD CONSTRAINT "reflection_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES project(id) ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE github_repository ADD COLUMN "repositoryId" BIGINT,
    ADD COLUMN "bindingRevision" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "github_repository_repositoryId_idx" ON github_repository ("repositoryId");

CREATE TABLE session_github_context (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "sessionId" BIGINT NOT NULL REFERENCES development_session(id) ON DELETE CASCADE ON UPDATE RESTRICT,
    "sourceProjectId" BIGINT NOT NULL,
    "repositoryId" BIGINT,
    owner TEXT NOT NULL,
    name TEXT NOT NULL,
    visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private', 'unknown')),
    branch TEXT,
    "headSha" TEXT CHECK ("headSha" ~ '^[0-9a-f]{40}$'),
    "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMPTZ(3),
    "legacyActivity" JSONB
);
CREATE UNIQUE INDEX session_github_context_active_key ON session_github_context ("sessionId") WHERE "archivedAt" IS NULL;
CREATE INDEX "session_github_context_sessionId_idx" ON session_github_context ("sessionId");
CREATE INDEX "session_github_context_repositoryId_sessionId_idx" ON session_github_context ("repositoryId", "sessionId");

CREATE TABLE session_github_commit (
    "contextId" BIGINT NOT NULL REFERENCES session_github_context(id) ON DELETE CASCADE ON UPDATE RESTRICT,
    sha TEXT NOT NULL CHECK (sha ~ '^[0-9a-f]{40}$'),
    position INTEGER NOT NULL CHECK (position >= 0),
    subject TEXT NOT NULL,
    "authoredAt" TIMESTAMPTZ(3) NOT NULL,
    PRIMARY KEY ("contextId", sha)
);
CREATE INDEX "session_github_commit_sha_contextId_idx" ON session_github_commit (sha, "contextId");

-- Snapshot owner-linked evidence without inferring old branch names or repository IDs.
INSERT INTO session_github_context ("sessionId", "sourceProjectId", owner, name, visibility, "recordedAt", "archivedAt", "legacyActivity")
SELECT link."sessionId", repo."projectId", repo.owner, repo.name,
       CASE repo."isPrivate" WHEN TRUE THEN 'private' WHEN FALSE THEN 'public' ELSE 'unknown' END,
       session."createdAt", CURRENT_TIMESTAMP,
       jsonb_agg(jsonb_build_object('id', activity.id::text, 'kind', activity.kind,
           'externalId', activity."externalId", 'title', activity.title, 'url', activity.url,
           'author', activity.author, 'occurredAt', activity."occurredAt") ORDER BY activity.id)
FROM github_session_link link
JOIN development_session session ON session.id = link."sessionId"
JOIN github_activity activity ON activity.id = link."activityId"
JOIN github_repository repo ON repo."projectId" = activity."projectId"
GROUP BY link."sessionId", repo."projectId", repo.owner, repo.name, repo."isPrivate", session."createdAt";

INSERT INTO session_github_commit ("contextId", sha, position, subject, "authoredAt")
SELECT context.id, activity."externalId", (row_number() OVER (PARTITION BY context.id ORDER BY activity.id) - 1)::integer,
       activity.title, activity."occurredAt"
FROM session_github_context context
JOIN github_session_link link ON link."sessionId" = context."sessionId"
JOIN github_activity activity ON activity.id = link."activityId" AND activity."projectId" = context."sourceProjectId"
WHERE activity.kind = 'commit' AND activity."externalId" ~ '^[0-9a-f]{40}$';

COMMIT;
