BEGIN;
ALTER TABLE development_session ADD COLUMN "generatedFields" JSONB;
CREATE TABLE private_ai_consent (
    "ownerId" SMALLINT NOT NULL REFERENCES owner_account(id) ON DELETE CASCADE,
    "projectId" BIGINT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
    "repositoryId" BIGINT NOT NULL CHECK ("repositoryId" > 0),
    provider TEXT NOT NULL CHECK (provider = 'openai'),
    purpose TEXT NOT NULL CHECK (purpose IN ('sessionDocumentation', 'projectEvolution')),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    "disclosureVersion" TEXT NOT NULL,
    "grantedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(3),
    PRIMARY KEY ("ownerId", "projectId", "repositoryId", provider, purpose)
);
CREATE INDEX "private_ai_consent_projectId_idx" ON private_ai_consent ("projectId");
COMMIT;
