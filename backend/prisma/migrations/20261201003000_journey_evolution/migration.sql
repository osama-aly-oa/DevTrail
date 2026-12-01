CREATE TABLE project_evolution (
    "projectId" BIGINT PRIMARY KEY REFERENCES project(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    revision INTEGER NOT NULL CHECK (revision > 0),
    "algorithmVersion" INTEGER NOT NULL CHECK ("algorithmVersion" > 0),
    "schemaVersion" INTEGER NOT NULL CHECK ("schemaVersion" > 0),
    "sourceFingerprint" TEXT NOT NULL CHECK ("sourceFingerprint" ~ '^[0-9a-f]{64}$'),
    "generatedAt" TIMESTAMPTZ(3) NOT NULL,
    model TEXT NOT NULL,
    stages JSONB NOT NULL CHECK (jsonb_typeof(stages) = 'array'),
    "sourceSessionIds" TEXT[] NOT NULL
);
