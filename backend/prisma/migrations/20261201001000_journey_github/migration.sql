BEGIN;
DROP INDEX github_repository_identity_ci_key;
CREATE SEQUENCE github_repository_binding_revision_seq AS INTEGER;
ALTER TABLE github_repository ALTER COLUMN "bindingRevision" SET DEFAULT nextval('github_repository_binding_revision_seq');
ALTER SEQUENCE github_repository_binding_revision_seq OWNED BY github_repository."bindingRevision";
CREATE TABLE branch_creation_receipt (
  "ownerId" SMALLINT NOT NULL,
  "idempotencyKey" UUID NOT NULL,
  "requestDigest" TEXT NOT NULL,
  "projectId" BIGINT NOT NULL,
  "repositoryId" BIGINT NOT NULL,
  ref TEXT NOT NULL,
  "startSha" TEXT NOT NULL CHECK ("startSha" ~ '^[0-9a-f]{40}$'),
  status TEXT NOT NULL CHECK (status IN ('reserved', 'confirmed', 'uncertain', 'failed')),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("ownerId", "idempotencyKey")
);
CREATE INDEX "branch_creation_receipt_status_updatedAt_idx" ON branch_creation_receipt (status, "updatedAt");
COMMIT;
