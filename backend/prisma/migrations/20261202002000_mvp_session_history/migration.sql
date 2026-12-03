BEGIN;

WITH reflection_links AS (
    SELECT "A" AS session_id, "B" AS record_id,
        count(*) OVER (PARTITION BY "A") AS session_links,
        count(*) OVER (PARTITION BY "B") AS record_links
    FROM "_ReflectionSessions"
), challenge_links AS (
    SELECT "B" AS session_id, "A" AS record_id,
        count(*) OVER (PARTITION BY "B") AS session_links,
        count(*) OVER (PARTITION BY "A") AS record_links
    FROM "_ChallengeSessions"
), copies AS (
    SELECT session.id,
        CASE WHEN reflection_links.session_links = 1 AND reflection_links.record_links = 1
            AND (reflection."projectId" IS NULL OR reflection."projectId" = session."projectId")
            AND COALESCE(session."learningNotes", '') !~ '[^[:space:]]'
            AND NOT COALESCE(session."generatedFields" ? 'learningNotes', false)
            AND reflection.answer ~ '[^[:space:]]' AND char_length(E'Historical reflection\n\n' || reflection.answer) <= 5000
            THEN E'Historical reflection\n\n' || reflection.answer END AS learning,
        CASE WHEN challenge_links.session_links = 1 AND challenge_links.record_links = 1
            AND challenge."projectId" = session."projectId"
            AND COALESCE(session."challengesNotes", '') !~ '[^[:space:]]'
            AND COALESCE(session.difficulties, '') !~ '[^[:space:]]'
            AND NOT COALESCE(session."generatedFields" ? 'challenges', false)
            AND challenge.description ~ '[^[:space:]]'
            AND char_length(E'Historical challenge\n\n' || challenge.title || E'\n\n' || challenge.description) <= 5000
            THEN E'Historical challenge\n\n' || challenge.title || E'\n\n' || challenge.description END AS challenge
    FROM development_session AS session
    LEFT JOIN reflection_links ON reflection_links.session_id = session.id AND reflection_links.session_links = 1
    LEFT JOIN reflection ON reflection.id = reflection_links.record_id
    LEFT JOIN challenge_links ON challenge_links.session_id = session.id AND challenge_links.session_links = 1
    LEFT JOIN challenge ON challenge.id = challenge_links.record_id
    WHERE (reflection_links.record_id IS NOT NULL OR challenge_links.record_id IS NOT NULL)
        AND (session.status <> 'final' OR COALESCE(devtrail_nonblank(session.title), false))
)
UPDATE development_session AS session
SET "learningNotes" = COALESCE(copies.learning, session."learningNotes"),
    "challengesNotes" = COALESCE(copies.challenge, session."challengesNotes"),
    revision = session.revision + 1
FROM copies
WHERE session.id = copies.id AND (copies.learning IS NOT NULL OR copies.challenge IS NOT NULL);

COMMIT;
