BEGIN;
ALTER TABLE private_ai_consent
    DROP CONSTRAINT private_ai_consent_provider_check,
    ADD CONSTRAINT private_ai_consent_provider_check CHECK (provider IN ('openai', 'ollama', 'mock'));
COMMIT;
