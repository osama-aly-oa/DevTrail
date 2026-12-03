import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as argon2 from 'argon2';
import cookieSignature from 'cookie-signature';
import pg from 'pg';
import request from 'supertest';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.ts';
import { provisionOwner } from '../src/auth/owner.ts';
import { createSessionInfrastructure, sessionLifetimeMs } from '../src/auth/session.ts';
import { parseDatabaseUrl, readConfig } from '../src/config.ts';
import { createDatabase } from '../src/database.ts';
import type { Database } from '../src/database.ts';
import { todayInIstanbul } from '../src/domain/date.ts';
import { createMockAi } from '../src/integrations/mock-ai.ts';
import { issueReceipt } from '../src/integrations/receipt.ts';

const base = '/api/v1';
const localOrigin = 'http://localhost:3000';
const sessionSecret = randomBytes(32).toString('hex');
const credentials = { username: 'fixture-owner', password: randomBytes(24).toString('hex') };
const seedEnv = { OWNER_USERNAME: credentials.username, OWNER_PASSWORD: credentials.password };
const replacement = randomBytes(24).toString('hex');
const schema = 'test_' + randomUUID().replaceAll('-', '');
const missingId = '9223372036854775807';

let admin: pg.Pool | undefined;
let schemaCreated = false;
let database: Database;
let config: ReturnType<typeof readConfig>;
let application: ReturnType<typeof createApp>;
let seedResults: string[];
let domainAuth: { cookie: string; csrfToken: string };

function table(name: string) {
  return '"' + schema + '"."' + name + '"';
}

function cookieHeader(response: Response) {
  const cookies = response.headers['set-cookie'] as unknown;
  if (!Array.isArray(cookies) || cookies.length !== 1 || typeof cookies[0] !== 'string') {
    throw new Error('Expected exactly one session cookie.');
  }
  return cookies[0];
}

function sessionId(cookie: string) {
  const encoded = cookie.slice(cookie.indexOf('=') + 1);
  const signed = decodeURIComponent(encoded);
  const id = cookieSignature.unsign(signed.slice(2), sessionSecret);
  if (!id) throw new Error('Expected a signed session cookie.');
  return id;
}

async function login(app = application.app) {
  const response = await request(app).post(base + '/auth/login').set('Origin', localOrigin).send(credentials).expect(200);
  return { cookie: cookieHeader(response).split(';')[0], csrfToken: response.body.data.csrfToken as string, response };
}

function asOwner() {
  return { Cookie: domainAuth.cookie, Origin: localOrigin, 'X-CSRF-Token': domainAuth.csrfToken };
}

async function project(name: string) {
  const response = await request(application.app).post(base + '/projects').set(asOwner()).send({ name }).expect(201);
  return response.body.data.id as string;
}

const draft = { sessionDate: '2024-02-29', title: 'Refactor', workSummary: 'Implemented a small refactor.', status: 'final' };

function migrate(url: URL) {
  const migration = spawnSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url.href }, encoding: 'utf8', timeout: 30_000,
  });
  if (migration.status !== 0) throw new Error('Migrations failed in the PostgreSQL integration schema.');
}

beforeAll(async () => {
  const { url } = parseDatabaseUrl(process.env.TEST_DATABASE_URL);
  if (!/^\/devtrail_test_[a-z0-9_]+$/.test(url.pathname) || url.searchParams.has('schema') || url.searchParams.has('options')) {
    throw new Error('TEST_DATABASE_URL must point to a dedicated devtrail_test_* database without schema or options parameters.');
  }
  if (process.env.DATABASE_URL && parseDatabaseUrl(process.env.DATABASE_URL).url.pathname === url.pathname) {
    throw new Error('Use different database names for DATABASE_URL and TEST_DATABASE_URL.');
  }

  admin = new pg.Pool({ connectionString: url.href, connectionTimeoutMillis: 5_000 });
  const identity = await admin.query<{ name: string }>('SELECT current_database() AS name');
  if ('/' + identity.rows[0].name !== url.pathname) throw new Error('Unexpected integration database.');
  await admin.query('CREATE SCHEMA "' + schema + '"');
  schemaCreated = true;
  url.searchParams.set('schema', schema);

  migrate(url);

  config = readConfig({ APP_ORIGIN: localOrigin, DATABASE_URL: url.href, SESSION_SECRET: sessionSecret,
    NODE_ENV: 'test' });
  database = createDatabase(config.database);
  seedResults = await Promise.all([
    provisionOwner(database.prisma, seedEnv),
    provisionOwner(database.prisma, seedEnv),
  ]);
  application = createApp(config, database);
  domainAuth = await login();
}, 45_000);

afterAll(async () => {
  try {
    await Promise.all([application?.close(), database?.close()]);
  } finally {
    try {
      // The verified test database and generated schema limit cleanup to this invocation's fixtures.
      if (schemaCreated) await admin?.query('DROP SCHEMA "' + schema + '" CASCADE');
    } finally {
      await admin?.end();
    }
  }
}, 15_000);

describe('PostgreSQL migrations and constraints', () => {
  it('upgrades existing owner, project, and session rows in place', async () => {
    const upgradeSchema = 'upgrade_' + randomUUID().replaceAll('-', '');
    const connection = await database.pool.connect();
    let created = false;
    try {
      await connection.query('CREATE SCHEMA "' + upgradeSchema + '"');
      created = true;
      await connection.query('SET search_path TO "' + upgradeSchema + '"');
      const migration = (name: string) => readFileSync(new URL('../prisma/migrations/' + name + '/migration.sql', import.meta.url), 'utf8');
      await connection.query(migration('20261126000000_backend_core'));
      await connection.query("INSERT INTO owner_account (username, \"passwordHash\") VALUES ('legacy-owner', '$argon2id$fixture')");
      const project = await connection.query("INSERT INTO project (name) VALUES ('Legacy Project') RETURNING id");
      const session = await connection.query(
        'INSERT INTO development_session ("projectId", "sessionDate", "workSummary") VALUES ($1, $2, $3) RETURNING id',
        [project.rows[0].id, '2024-03-18', 'Legacy work'],
      );
      await connection.query(migration('20261127000000_developer_growth'));
      await connection.query('UPDATE project SET status = $1, technologies = $2 WHERE id = $3',
        ['archived', ['TypeScript'], project.rows[0].id]);
      await connection.query('UPDATE development_session SET "nextSteps" = $1 WHERE id = $2',
        ['Legacy next steps', session.rows[0].id]);
      const attachment = Buffer.from('legacy attachment');
      await connection.query(
        'INSERT INTO session_attachment ("sessionId", name, "mediaType", size, content) VALUES ($1, $2, $3, $4, $5)',
        [session.rows[0].id, 'legacy.txt', 'text/plain', attachment.length, attachment],
      );
      await connection.query('INSERT INTO github_repository ("projectId", owner, name) VALUES ($1, $2, $3)',
        [project.rows[0].id, 'fixture', 'legacy']);
      const activity = await connection.query(
        'INSERT INTO github_activity ("projectId", kind, "externalId", title, url, "occurredAt") VALUES ($1, $2, $3, $4, $5, now()) RETURNING id',
        [project.rows[0].id, 'commit', 'a'.repeat(40), 'Saved link', 'https://github.com/fixture/legacy/commit/' + 'a'.repeat(40)],
      );
      await connection.query('INSERT INTO github_session_link ("sessionId", "activityId") VALUES ($1, $2)',
        [session.rows[0].id, activity.rows[0].id]);
      const before = (await connection.query('SELECT * FROM development_session')).rows[0];
      for (const name of ['20261201000000_journey_compatibility', '20261201001000_journey_github',
        '20261201002000_journey_ai', '20261201003000_journey_evolution']) await connection.query(migration(name));
      const owner = (await connection.query('SELECT id FROM owner_account')).rows[0].id;
      await connection.query(
        'INSERT INTO private_ai_consent ("ownerId", "projectId", "repositoryId", provider, purpose, "disclosureVersion") VALUES ($1, $2, 73, $3, $4, $5)',
        [owner, project.rows[0].id, 'openai', 'sessionDocumentation', 'openai-private-v1'],
      );
      const oldGrant = (await connection.query('SELECT * FROM private_ai_consent')).rows[0];
      await connection.query(migration('20261202000000_phase05_ollama_consent'));
      expect((await connection.query('SELECT * FROM private_ai_consent')).rows).toEqual([oldGrant]);
      await connection.query(
        'INSERT INTO private_ai_consent ("ownerId", "projectId", "repositoryId", provider, purpose, "disclosureVersion") VALUES ($1, $2, 73, $3, $4, $5)',
        [owner, project.rows[0].id, 'ollama', 'sessionDocumentation', 'ollama-private-v1'],
      );
      const historicalGrants = (await connection.query('SELECT * FROM private_ai_consent ORDER BY provider')).rows;
      await connection.query(migration('20261202001000_phase05_mock_consent'));
      expect((await connection.query('SELECT * FROM private_ai_consent ORDER BY provider')).rows).toEqual(historicalGrants);
      await connection.query(
        'INSERT INTO private_ai_consent ("ownerId", "projectId", "repositoryId", provider, purpose, "disclosureVersion") VALUES ($1, $2, 73, $3, $4, $5)',
        [owner, project.rows[0].id, 'mock', 'sessionDocumentation', 'mock-local-v1'],
      );
      expect((await connection.query('SELECT * FROM development_session')).rows[0]).toMatchObject(before);
      expect((await connection.query('SELECT content FROM session_attachment')).rows[0].content).toEqual(attachment);
      expect((await connection.query('SELECT owner, name, branch, "repositoryId" FROM session_github_context')).rows)
        .toEqual([{ owner: 'fixture', name: 'legacy', branch: null, repositoryId: null }]);
      expect((await connection.query('SELECT sha FROM session_github_commit')).rows).toEqual([{ sha: 'a'.repeat(40) }]);
      expect((await connection.query('SELECT username FROM owner_account')).rows).toEqual([{ username: 'legacy-owner' }]);
      expect((await connection.query('SELECT id, name, status, technologies FROM project')).rows).toEqual([
        { id: project.rows[0].id, name: 'Legacy Project', status: 'archived', technologies: ['TypeScript'] },
      ]);
      expect((await connection.query(
        'SELECT id, "projectId", "sessionDate"::text, "workSummary", status, title, "durationMinutes" FROM development_session',
      )).rows).toEqual([{
        id: session.rows[0].id, projectId: project.rows[0].id, sessionDate: '2024-03-18', workSummary: 'Legacy work',
        status: 'final', title: null, durationMinutes: null,
      }]);
      const projectId = project.rows[0].id;
      const { rows: [eligible] } = await connection.query(
        'INSERT INTO development_session ("projectId", "sessionDate", "workSummary", title) ' +
        "VALUES ($1, '2024-03-18', 'Newer work', 'Documented session') RETURNING id", [projectId]);
      const { rows: [existing] } = await connection.query(
        'INSERT INTO development_session ("projectId", "sessionDate", "workSummary", title, "learningNotes", difficulties) ' +
        "VALUES ($1, '2024-03-19', 'Keep these values', 'Previously documented', 'Existing learning', 'Existing difficulty') RETURNING id",
        [projectId]);
      const { rows: [oversized] } = await connection.query(
        'INSERT INTO development_session ("projectId", "sessionDate", "workSummary", title) ' +
        "VALUES ($1, '2024-03-20', 'Oversized source', 'Notes review') RETURNING id", [projectId]);
      const original = await connection.query('SELECT * FROM development_session ORDER BY id');
      const { rows: [reflectionOne, reflectionLong, untitled, occupied] } = await connection.query(
        'INSERT INTO reflection ("projectId", question, answer, feedback) VALUES ' +
        "($1, 'Question', 'Original answer', 'Original feedback'), ($1, 'Long', repeat('x', 5000), NULL), " +
        "($1, 'Untitled legacy session', 'Retain with link', NULL), ($1, 'Occupied session', 'Avoid overwrite', NULL), " +
        "(NULL, 'Unlinked', 'Export this answer', NULL) RETURNING id", [projectId]);
      const { rows: [challengeOne, challengeMany] } = await connection.query(
        'INSERT INTO challenge ("projectId", title, description, solution) VALUES ' +
        "($1, 'Problem', 'Original description', 'Original solution'), ($1, 'Shared', 'Multiple sources', NULL) RETURNING id", [projectId]);
      await connection.query('INSERT INTO "_ReflectionSessions" ("A", "B") VALUES ($1, $2), ($3, $4), ($5, $6), ($7, $8)',
        [eligible.id, reflectionOne.id, oversized.id, reflectionLong.id, session.rows[0].id, untitled.id, existing.id, occupied.id]);
      await connection.query('INSERT INTO "_ChallengeSessions" ("A", "B") VALUES ($1, $2), ($3, $4), ($3, $5)',
        [challengeOne.id, eligible.id, challengeMany.id, existing.id, oversized.id]);
      const historicalTables = ['reflection', 'challenge', '"_ReflectionSessions"', '"_ChallengeSessions"'];
      async function historyRows() {
        const rows = [];
        for (const name of historicalTables) rows.push((await connection.query('SELECT * FROM ' + name + ' ORDER BY 1, 2')).rows);
        return rows;
      }
      const originalHistory = await historyRows();
      const consolidate = migration('20261202002000_mvp_session_history');
      await connection.query(consolidate);
      await connection.query(consolidate);
      const updated = (await connection.query('SELECT * FROM development_session ORDER BY id')).rows;
      expect(updated).toEqual([original.rows[0], { ...original.rows[1], learningNotes: 'Historical reflection\n\nOriginal answer',
        challengesNotes: 'Historical challenge\n\nProblem\n\nOriginal description', revision: 1 }, ...original.rows.slice(2)]);
      expect(await historyRows()).toEqual(originalHistory);
    } finally {
      try {
        if (created) {
          await connection.query('ROLLBACK');
          await connection.query('RESET search_path');
          await connection.query('DROP SCHEMA "' + upgradeSchema + '" CASCADE');
        }
      } finally {
        connection.release();
      }
    }
  });

  it('records the original migration checksums and creates typed columns and identity keys', async () => {
    const result = await database.pool.query(
      'SELECT migration_name, checksum, finished_at FROM ' + table('_prisma_migrations') + ' ORDER BY migration_name',
    );
    expect(result.rows.slice(0, 2)).toEqual([
      {
        migration_name: '20261126000000_backend_core',
        checksum: '7662267d28fb1da5fdc065edfdc07b07d0f8d409d9aa420f0c33bbdb735d5956',
        finished_at: expect.any(Date),
      },
      {
        migration_name: '20261127000000_developer_growth',
        checksum: '00304e897ce8d217b579b6d1871fcd501c204b4c82f2c3767f1e497ce6cd35c6',
        finished_at: expect.any(Date),
      },
    ]);
    expect(result.rows.slice(2).map(row => row.migration_name)).toEqual([
      '20261201000000_journey_compatibility', '20261201001000_journey_github',
      '20261201002000_journey_ai', '20261201003000_journey_evolution',
      '20261202000000_phase05_ollama_consent', '20261202001000_phase05_mock_consent', '20261202002000_mvp_session_history',
    ]);
    const columns = await database.pool.query(
      'SELECT table_name, column_name, data_type, identity_generation FROM information_schema.columns ' +
      "WHERE table_schema = $1 AND table_name IN ('development_session', 'owner_account', 'project') " +
      'AND column_name IN ($2, $3, $4) ORDER BY table_name, column_name',
      [schema, 'id', 'sessionDate', 'createdAt'],
    );
    expect(columns.rows).toEqual([
      { table_name: 'development_session', column_name: 'createdAt', data_type: 'timestamp with time zone', identity_generation: null },
      { table_name: 'development_session', column_name: 'id', data_type: 'bigint', identity_generation: 'ALWAYS' },
      { table_name: 'development_session', column_name: 'sessionDate', data_type: 'date', identity_generation: null },
      { table_name: 'owner_account', column_name: 'id', data_type: 'smallint', identity_generation: null },
      { table_name: 'project', column_name: 'createdAt', data_type: 'timestamp with time zone', identity_generation: null },
      { table_name: 'project', column_name: 'id', data_type: 'bigint', identity_generation: 'ALWAYS' },
    ]);
  });

  it('enforces nonblank project names, Unicode lengths, and case-insensitive uniqueness in SQL', async () => {
    const insert = 'INSERT INTO ' + table('project') + ' (name, description) VALUES ($1, $2)';
    await expect(database.pool.query(insert, [null, null])).rejects.toMatchObject({ code: '23502' });
    await expect(database.pool.query(insert, ['\t\u00A0\u2003\uFEFF', null])).rejects.toMatchObject({ code: '23514' });
    await expect(database.pool.query(insert, ['🧪'.repeat(121), null])).rejects.toMatchObject({ code: '23514' });
    await expect(database.pool.query(insert, ['description-limit', '🧪'.repeat(2001)])).rejects.toMatchObject({ code: '23514' });
    await database.pool.query(insert, ['🧪'.repeat(120), '🧪'.repeat(2000)]);
    await database.pool.query(insert, ['Écho SQL', null]);
    await expect(database.pool.query(insert, ['E\u0301CHO SQL', null])).rejects.toMatchObject({
      code: '23505', constraint: 'project_name_ci_key',
    });
    await database.pool.query(insert, ['Echo SQL', null]);
  });

  it('enforces foreign keys, restricted deletion, text lengths, and the Istanbul date on insert and update', async () => {
    const projectId = await project('SQL constraints');
    const insert = 'INSERT INTO ' + table('development_session') +
      ' ("projectId", "sessionDate", "workSummary", "workFocus", title) VALUES ($1, $2, $3, $4, $$SQL title$$) RETURNING id';
    await expect(database.pool.query(insert, [missingId, draft.sessionDate, 'notes', null])).rejects.toMatchObject({ code: '23503' });
    await expect(database.pool.query(insert, [projectId, draft.sessionDate, null, null])).rejects.toMatchObject({ code: '23502' });
    await expect(database.pool.query(insert, [projectId, draft.sessionDate, '\t\u00A0', null])).rejects.toMatchObject({ code: '23514' });
    await expect(database.pool.query(insert, [projectId, draft.sessionDate, '🧪'.repeat(5001), null])).rejects.toMatchObject({ code: '23514' });
    await expect(database.pool.query(insert, [projectId, draft.sessionDate, 'notes', '🧪'.repeat(241)])).rejects.toMatchObject({ code: '23514' });
    await expect(database.pool.query(insert, [projectId, '0001-01-01 BC', 'notes', null])).rejects.toMatchObject({ code: '23514' });

    const connection = await database.pool.connect();
    try {
      await connection.query("SET TIME ZONE 'Pacific/Honolulu'");
      const result = await connection.query<{ today: string; tomorrow: string }>(
        "SELECT ((clock_timestamp() AT TIME ZONE 'Europe/Istanbul')::date)::text AS today, " +
        "((clock_timestamp() AT TIME ZONE 'Europe/Istanbul')::date + 1)::text AS tomorrow",
      );
      const { today, tomorrow } = result.rows[0];
      expect(today).toBe(todayInIstanbul());
      const row = await connection.query(insert, [projectId, today, '🧪'.repeat(5000), '🧪'.repeat(240)]);
      const sessionId = row.rows[0].id;
      await expect(connection.query(insert, [projectId, tomorrow, 'notes', null])).rejects.toMatchObject({
        code: '23514', constraint: 'development_session_future_date_check',
      });
      await expect(connection.query(
        'UPDATE ' + table('development_session') + ' SET "sessionDate" = $1 WHERE id = $2', [tomorrow, sessionId],
      )).rejects.toMatchObject({ code: '23514', constraint: 'development_session_future_date_check' });
      for (const column of ['learningNotes', 'difficulties', 'nextSteps']) {
        await expect(connection.query(
          'UPDATE ' + table('development_session') + ' SET "' + column + '" = $1 WHERE id = $2', ['🧪'.repeat(5001), sessionId],
        )).rejects.toMatchObject({ code: '23514' });
      }
    } finally {
      try {
        await connection.query('RESET TIME ZONE');
      } finally {
        connection.release();
      }
    }
    await expect(database.pool.query('DELETE FROM ' + table('project') + ' WHERE id = $1', [projectId]))
      .rejects.toMatchObject({ code: '23001', constraint: 'development_session_projectId_fkey' });
  });

  it.each(['insert', 'delete'] as const)('preserves the relationship when a concurrent %s obtains the lock first', async first => {
    const id = await project('Race SQL ' + first);
    const insert = 'INSERT INTO ' + table('development_session') +
      ' ("projectId", "sessionDate", "workSummary", title) VALUES ($1, $2, $3, $$SQL title$$)';
    const remove = 'DELETE FROM ' + table('project') + ' WHERE id = $1';
    const winner = await database.pool.connect();
    const contender = await database.pool.connect();
    try {
      await winner.query('BEGIN');
      await contender.query("SET lock_timeout = '3s'");
      if (first === 'insert') await winner.query(insert, [id, draft.sessionDate, 'First']);
      else await winner.query(remove, [id]);
      const competingQuery = first === 'insert' ? contender.query(remove, [id]) : contender.query(insert, [id, draft.sessionDate, 'Second']);
      const outcome = competingQuery.catch((error: unknown) => error);
      await winner.query('COMMIT');
      expect(await outcome).toMatchObject({
        code: first === 'insert' ? '23001' : '23503', constraint: 'development_session_projectId_fkey',
      });
    } finally {
      try {
        await Promise.all([winner.query('ROLLBACK'), contender.query('RESET lock_timeout')]);
      } finally {
        winner.release();
        contender.release();
      }
    }
  });

  it('provisions one Argon2id owner concurrently and never changes the password on rerun', async () => {
    expect(seedResults.sort()).toEqual(['Existing owner retained. Password unchanged.', 'Owner provisioned.']);
    const owner = await database.prisma.owner.findUniqueOrThrow({ where: { id: 1 } });
    expect(owner.passwordHash).toMatch(/^\$argon2id\$/);
    expect(owner.passwordHash).not.toContain(credentials.password);
    expect(await argon2.verify(owner.passwordHash, credentials.password)).toBe(true);
    await expect(provisionOwner(database.prisma, { ...seedEnv, OWNER_PASSWORD: replacement }))
      .resolves.toBe('Existing owner retained. Password unchanged.');
    await expect(provisionOwner(database.prisma, {})).rejects.toThrow(/^Set a valid OWNER_USERNAME/);
    await expect(provisionOwner(database.prisma, { ...seedEnv, OWNER_PASSWORD: 'short' })).rejects.toThrow(/^Set a valid OWNER_USERNAME/);
    await expect(provisionOwner(database.prisma, { ...seedEnv, OWNER_USERNAME: 'different' })).rejects.toThrow(/differs/);
    expect(await database.prisma.owner.findMany()).toEqual([owner]);
    await expect(database.pool.query(
      'INSERT INTO ' + table('owner_account') + ' (id, username, "passwordHash") VALUES (2, $1, $2)',
      [owner.username, owner.passwordHash],
    )).rejects.toMatchObject({ code: '23514', constraint: 'owner_singleton_check' });
  });
});

describe('owner authentication', () => {
  it('retains migrations, the owner and an active session after deployment and restart', async () => {
    const firstDatabase = createDatabase(config.database);
    const firstApp = createApp(config, firstDatabase);
    let initial: Awaited<ReturnType<typeof login>>;
    try {
      initial = await login(firstApp.app);
    } finally {
      try {
        await firstApp.close();
      } finally {
        await firstDatabase.close();
      }
    }

    migrate(config.database.url);
    const { cookie, response } = initial;
    const reopenedDatabase = createDatabase(config.database);
    const reopened = createApp(config, reopenedDatabase);
    try {
      await request(reopened.app).get(base + '/auth/me').set('Cookie', cookie).expect(200, response.body);
      await login(reopened.app);
    } finally {
      try {
        await reopened.close();
      } finally {
        await reopenedDatabase.close();
      }
    }
  }, 35_000);

  it('protects product routes and returns the same generic error for an invalid username or password', async () => {
    for (const path of ['/auth/me', '/projects', '/sessions']) {
      await request(application.app).get(base + path).expect(401).expect('Cache-Control', 'no-store');
    }
    const expected = { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' } };
    for (const input of [{ ...credentials, username: 'unknown' }, { ...credentials, password: replacement }]) {
      const response = await request(application.app).post(base + '/auth/login').set('Origin', localOrigin).send(input).expect(401, expected);
      expect(response.headers['set-cookie']).toBeUndefined();
    }
  });

  it('delivers only public owner data, a CSRF token, and a fixed clock deadline, with a host-only cookie', async () => {
    const before = Math.floor(Date.now() / 1000) * 1000;
    const { cookie, response } = await login();
    const { data } = response.body;
    expect(data).toEqual({ owner: { username: credentials.username }, csrfToken: expect.stringMatching(/^[a-f0-9]{64}$/), expiresAt: expect.any(String) });
    const expiration = Date.parse(data.expiresAt);
    expect(expiration).toBeGreaterThanOrEqual(before + sessionLifetimeMs);
    expect(expiration).toBeLessThanOrEqual(Date.now() + sessionLifetimeMs);
    const setCookie = cookieHeader(response);
    expect(setCookie).toMatch(/^devtrail\.sid=/);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
    expect(setCookie).toContain('Expires=' + new Date(expiration).toUTCString());
    expect(setCookie).not.toMatch(/Domain=|;\s*Secure\b/);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.text).not.toContain(sessionId(cookie));
    expect(response.text).not.toContain(credentials.password);
    await request(application.app).get(base + '/auth/me').set('Cookie', cookie).expect(200, { data });
  });

  it('enforces matching Origin with a Referer fallback and session-bound CSRF for all authenticated writes', async () => {
    const { cookie, csrfToken } = await login();
    const loginPath = base + '/auth/login';
    await request(application.app).post(loginPath).send(credentials).expect(403);
    await request(application.app).post(loginPath).set({ Origin: 'null', Referer: localOrigin + '/login' }).send(credentials).expect(403);
    await request(application.app).post(loginPath).set('Referer', localOrigin + '/login').send(credentials).expect(200);
    await request(application.app).post(loginPath).set({ Origin: localOrigin, Cookie: cookie }).send(credentials).expect(403);
    const write = () => request(application.app).post(base + '/projects').set({ Origin: localOrigin, Cookie: cookie }).send({ name: 'CSRF fixture' });
    await write().expect(403);
    await write().set('X-CSRF-Token', 'a'.repeat(64)).expect(403);
    await write().set('X-CSRF-Token', domainAuth.csrfToken).expect(403);
    await write().set('X-CSRF-Token', csrfToken).set('Origin', 'http://foreign.example').expect(403);
    await write().set('X-CSRF-Token', csrfToken).expect(201);
  });

  it('regenerates the session ID on login, rejects replay, and destroys the row on logout', async () => {
    const isolated = createApp(config, database);
    try {
      const first = await login(isolated.app);
      const next = await request(isolated.app).post(base + '/auth/login')
        .set({ Cookie: first.cookie, Origin: localOrigin, 'X-CSRF-Token': first.csrfToken }).send(credentials).expect(200);
      const cookie = cookieHeader(next).split(';')[0];
      expect(sessionId(cookie)).not.toBe(sessionId(first.cookie));
      const readCookie = (value: string) => request(isolated.app).get(base + '/auth/me').set('Cookie', value);
      await readCookie(first.cookie).expect(401);
      await readCookie(cookie).expect(200);
      const logout = () => request(isolated.app).post(base + '/auth/logout').set({ Cookie: cookie, Origin: localOrigin });
      await logout().expect(403);
      await logout().set('X-CSRF-Token', first.csrfToken).expect(403);
      const response = await logout().set('X-CSRF-Token', next.body.data.csrfToken).expect(204);
      expect(cookieHeader(response)).toContain('Expires=Thu, 01 Jan 1970');
      await readCookie(cookie).expect(401);
      expect(await database.prisma.httpSession.findUnique({ where: { sid: sessionId(cookie) } })).toBeNull();
    } finally {
      await isolated.close();
    }
  });

  it('does not extend expiration on reads or writes and rejects the cookie at the server deadline', async () => {
    const isolated = createApp(config, database);
    try {
      const { cookie, csrfToken, response } = await login(isolated.app);
      const sid = sessionId(cookie);
      const expiry = Date.parse(response.body.data.expiresAt);
      const stored = () => database.prisma.httpSession.findUniqueOrThrow({ where: { sid } });
      expect((await stored()).expire.valueOf()).toBe(expiry);
      const clock = vi.spyOn(Date, 'now').mockReturnValue(expiry - 1000);
      try {
        const check = await request(isolated.app).get(base + '/auth/me').set('Cookie', cookie).expect(200);
        expect(check.headers['set-cookie']).toBeUndefined();
        const write = await request(isolated.app).post(base + '/projects')
          .set({ Origin: localOrigin, Cookie: cookie, 'X-CSRF-Token': csrfToken }).send({ name: 'Fixed deadline fixture' }).expect(201);
        expect(write.headers['set-cookie']).toBeUndefined();
        expect((await stored()).expire.valueOf()).toBe(expiry);
        clock.mockReturnValue(expiry);
        await request(isolated.app).get(base + '/auth/me').set('Cookie', cookie).expect(401);
        clock.mockReturnValue(expiry + 1000);
        await request(isolated.app).get(base + '/projects').set('Cookie', cookie).expect(401);
      } finally {
        clock.mockRestore();
      }
    } finally {
      await isolated.close();
    }
  });

  it('prunes expired rows without removing active sessions', async () => {
    const { cookie } = await login();
    const sid = sessionId(cookie);
    await database.prisma.httpSession.update({ where: { sid }, data: { expire: new Date(0) } });
    const { store } = createSessionInfrastructure(config, database);
    try {
      await new Promise<void>((resolve, reject) => store.pruneSessions(error => error ? reject(error) : resolve()));
      expect(await database.prisma.httpSession.findUnique({ where: { sid } })).toBeNull();
      await request(application.app).get(base + '/auth/me').set('Cookie', domainAuth.cookie).expect(200);
    } finally {
      await store.close();
    }
  });

  it('requires HTTPS with Secure cookies and ignores TLS forwarding from an untrusted peer', async () => {
    const origin = 'https://devtrail.example';
    const secure = createApp({ ...config, origin, secureCookies: true }, database);
    const proxy = createApp({ ...config, origin, secureCookies: true, trustedProxies: ['127.0.0.1', '::1'] }, database);
    try {
      const headers = { Origin: origin, 'X-Forwarded-Proto': 'https' };
      await request(secure.app).post(base + '/auth/login').set(headers).send(credentials).expect(403);
      await request(proxy.app).post(base + '/auth/login').set('Origin', origin).send(credentials).expect(403);
      const response = await request(proxy.app).post(base + '/auth/login').set(headers).send(credentials).expect(200);
      const cookie = cookieHeader(response);
      expect(cookie).toMatch(/^__Host-devtrail\.sid=/);
      expect(cookie).toContain('; Secure');
      expect(cookie).toContain('; HttpOnly');
      expect(cookie).toContain('; SameSite=Lax');
      expect(cookie).not.toContain('Domain=');
      await request(proxy.app).get(base + '/auth/me').set({ ...headers, Cookie: cookie.split(';')[0] }).expect(200);
      await request(secure.app).get(base + '/health').expect(200, { status: 'ok' });
    } finally {
      await Promise.all([secure.close(), proxy.close()]);
    }
  });

  it('rate-limits credential guessing even with spoofed forwarding addresses', async () => {
    const isolated = createApp(config, database);
    try {
      for (let attempt = 1; attempt <= 10; attempt++) {
        await request(isolated.app).post(base + '/auth/login')
          .set({ Origin: localOrigin, 'X-Forwarded-For': '192.0.2.' + attempt })
          .send({ ...credentials, password: replacement }).expect(401);
      }
      const response = await request(isolated.app).post(base + '/auth/login').set('Origin', localOrigin).send(credentials).expect(429);
      expect(response.body.error.code).toBe('LOGIN_RATE_LIMITED');
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    } finally {
      await isolated.close();
    }
  });

  it('redacts malformed credential bodies and database failures from responses and logs', async () => {
    const isolated = createApp(config, { ...database, schema: schema + '_missing' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const badBody = await request(isolated.app).post(base + '/auth/login').set('Origin', localOrigin)
        .set('Content-Type', 'application/json').send('{"password":"' + credentials.password + '",').expect(400);
      expect(badBody.text).not.toContain(credentials.password);
      const failure = await request(isolated.app).get(base + '/auth/me').set('Cookie', domainAuth.cookie).expect(500, {
        error: { code: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred.' },
      });
      expect(failure.text).not.toContain(schema);
      expect(failure.text).not.toContain(domainAuth.csrfToken);
      expect(log).toHaveBeenCalledExactlyOnceWith('Unhandled request error.');
    } finally {
      log.mockRestore();
      await isolated.close();
    }
  });
});

describe('Projects API', () => {
  it('allows optional descriptions, preserves legacy status reads and protects associated history', async () => {
    const id = await project('Release project compatibility');
    const path = base + '/projects/' + id;
    const patch = (data: object) => request(application.app).patch(path).set(asOwner()).send(data);
    const saved = await patch({ description: 'Description' }).expect(200);
    expect(saved.body.data.description).toBe('Description');
    const blank = await patch({ description: '  ' }).expect(200);
    expect(blank.body.data.description).toBeNull();
    await patch({ status: 'planned' }).expect(400);
    await database.prisma.project.update({ where: { id: BigInt(id) }, data: { status: 'archived' } });
    const legacy = await request(application.app).get(path).set(asOwner()).expect(200);
    expect(legacy.body.data.status).toBe('archived');
    await patch({ description: 'Legacy edit' }).expect(400);
    await patch({ status: 'completed' }).expect(200);
    await database.prisma.report.create({ data: { projectId: BigInt(id), title: 'Historical report', kind: 'project', content: 'Saved report' } });
    const deletion = await request(application.app).delete(path).set(asOwner()).expect(409);
    expect(deletion.body.error.code).toBe('PROJECT_HAS_HISTORY');
  });
  it('creates, retrieves, partially updates, clears optional text, and deletes a project', async () => {
    const created = await request(application.app).post(base + '/projects').set(asOwner())
      .send({ name: '  API CRUD  ', description: '\u2003' }).expect(201);
    const { data } = created.body;
    const path = base + '/projects/' + data.id;
    expect(created.headers.location).toBe(path);
    expect(data).toEqual({
      id: expect.stringMatching(/^[1-9]\d*$/), name: 'API CRUD', description: null,
      status: 'active', repositoryUrl: null, technologies: [],
      createdAt: expect.any(String), updatedAt: expect.any(String),
    });
    await request(application.app).get(path).set(asOwner()).expect(200, { data });
    const updated = await request(application.app).patch(path).set(asOwner()).send({ description: ' A description ' }).expect(200);
    expect(updated.body.data).toMatchObject({ name: data.name, description: 'A description', createdAt: data.createdAt });
    expect(Date.parse(updated.body.data.updatedAt)).toBeGreaterThan(Date.parse(data.updatedAt));
    const cleared = await request(application.app).patch(path).set(asOwner()).send({ description: null }).expect(200);
    expect(cleared.body.data.description).toBeNull();
    await request(application.app).delete(path).set(asOwner()).expect(204);
    await request(application.app).get(path).set(asOwner()).expect(404);
    await request(application.app).patch(path).set(asOwner()).send({ name: 'Missing' }).expect(404);
    await request(application.app).delete(path).set(asOwner()).expect(404);
  });

  it('validates payloads, canonical IDs, queries, content type, and Unicode code points', async () => {
    const write = () => request(application.app).post(base + '/projects').set(asOwner());
    for (const body of [{}, { name: 2 }, { name: ' \t\u2003' }, { name: 'a', createdAt: 0 }, { name: '📚'.repeat(121) },
      { name: 'a', description: '📚'.repeat(2001) }, { name: 'a\ud800' }, { name: 'a\u0000' }, ['a']]) {
      await write().send(body).expect(400);
    }
    await write().send({ name: '📚'.repeat(120), description: '📚'.repeat(2000) }).expect(201);
    await write().set('Content-Type', 'text/plain').send('text').expect(415);
    await write().send({ name: 'Oversize', description: 'a'.repeat(280_000) }).expect(413);
    for (const suffix of ['/0', '/01', '/-1', '/1.0', '/9223372036854775808', '/%zz',
      '?limit=101', '?limit=1&limit=2', '?limit[x]=1', '?offset=-1', '?offset=2147483648', '?unknown=1']) {
      await request(application.app).get(base + '/projects' + suffix).set(asOwner()).expect(400);
    }
    const id = await project('Strict PATCH');
    const path = base + '/projects/' + id;
    await request(application.app).patch(path).set(asOwner()).send({}).expect(400);
    await request(application.app).patch(path).set(asOwner()).send({ name: null }).expect(400);
    await request(application.app).get(path + '?limit=1').set(asOwner()).expect(400);
    await request(application.app).delete(path).set(asOwner()).send({ extra: true }).expect(400);
    await request(application.app).get(base + '/projects/' + missingId).set(asOwner()).expect(404);
  });

  it('returns 409 for case-insensitive collisions on concurrent create and on update', async () => {
    const make = (name: string) => request(application.app).post(base + '/projects').set(asOwner()).send({ name });
    const responses = await Promise.all([make('API RACE'), make('api race'), make('Api Race')]);
    expect(responses.map(response => response.status).sort()).toEqual([201, 409, 409]);
    for (const response of responses.filter(response => response.status === 409)) {
      expect(response.body.error.code).toBe('PROJECT_NAME_TAKEN');
    }
    const id = await project('Name before update');
    const response = await request(application.app).patch(base + '/projects/' + id).set(asOwner())
      .send({ name: 'API race' }).expect(409);
    expect(response.body.error.code).toBe('PROJECT_NAME_TAKEN');
  });

  it('pages projects by creation time with descending ID as a tie-breaker', async () => {
    const ordered = await database.pool.query(
      'INSERT INTO ' + table('project') + ' (name, "createdAt") VALUES ' +
      "('project tie first', '2090-01-02'), ('project tie second', '2090-01-02'), ('project older', '2090-01-01') RETURNING id",
    );
    const [first, second, older] = ordered.rows.map(row => row.id);
    const list = (query = '') => request(application.app).get(base + '/projects' + query).set(asOwner()).expect(200);
    const page = await list('?offset=0&limit=2');
    expect(page.body.data.map((row: { id: string }) => row.id)).toEqual([second, first]);
    expect(page.body.pagination).toEqual({ offset: 0, limit: 2, hasMore: true });
    const next = await list('?offset=2&limit=1');
    expect(next.body.data[0].id).toBe(older);
    expect((await list()).body.pagination).toMatchObject({ offset: 0, limit: 20 });
    expect((await list('?offset=2147483647&limit=100')).body).toEqual({
      data: [], pagination: { offset: 2147483647, limit: 100, hasMore: false },
    });
  });

  it('protects project deletion under a concurrent development session write', async () => {
    const id = await project('Delete/create race API');
    const [remove, create] = await Promise.all([
      request(application.app).delete(base + '/projects/' + id).set(asOwner()),
      request(application.app).post(base + '/sessions').set(asOwner()).send({ ...draft, projectId: id }),
    ]);
    expect([[204, 404], [409, 201]]).toContainEqual([remove.status, create.status]);
    const sessions = await database.prisma.developmentSession.findMany({ where: { projectId: BigInt(id) } });
    expect(sessions).toHaveLength(remove.status === 204 ? 0 : 1);
    if (remove.status === 409) expect(remove.body.error.code).toBe('PROJECT_HAS_SESSIONS');
    else expect(create.body.error).toEqual({ code: 'NOT_FOUND', message: 'Project not found.' });
  });
});

describe('Development Sessions API', () => {
  it('computes finalized Overview activity, preserving historical streaks across period filters', async () => {
    const projectId = await project('Overview calendar fixture');
    for (const [sessionDate, status, durationMinutes] of [
      ['2024-06-02', 'final', 30], ['2024-06-02', 'final', 60], ['2024-06-03', 'final', null], ['2024-06-04', 'draft', 120],
    ]) await request(application.app).post(base + '/sessions').set(asOwner())
      .send({ ...draft, projectId, sessionDate, status, durationMinutes }).expect(201);
    const overview = (from: string, to: string) => request(application.app).get(base + '/analytics/overview')
      .query({ projectId, from, to }).set(asOwner()).expect(200);
    const full = (await overview('2024-06-01', '2024-06-05')).body.data;
    expect(full.totals).toMatchObject({ recordedMinutes: 90, timedSessionCount: 2,
      finalizedSessionCount: 3, activeDays: 2, activeProjects: 1, longestStreak: 2 });
    expect(full.days).toEqual([{ date: '2024-06-02', sessionCount: 2 }, { date: '2024-06-03', sessionCount: 1 }]);
    const narrowed = (await overview('2024-06-03', '2024-06-04')).body.data;
    expect(narrowed.totals).toMatchObject({ recordedMinutes: null, finalizedSessionCount: 1, longestStreak: 2 });
  });
  it('returns scoped Daily and Monday-start Weekly stations with finalized source links', async () => {
    const projectId = await project('Journey calendar fixture');
    const emptyProject = await project('Empty Journey scope');
    for (const [sessionDate, status] of [['2024-06-02', 'final'], ['2024-06-03', 'final'], ['2024-06-04', 'draft']]) {
      await request(application.app).post(base + '/sessions').set(asOwner())
        .send({ ...draft, projectId, sessionDate, status }).expect(201);
    }
    const prefix = base + '/journey';
    const latest = await request(application.app).get(prefix).query({ projectId, mode: 'weekly', limit: 1 }).set(asOwner()).expect(200);
    expect(latest.body.data).toMatchObject({ firstStationKey: '2024-05-27', currentStationKey: '2024-06-03',
      nextBefore: '2024-06-03', stations: [{ key: '2024-06-03', finalizedSessionCount: 1, recordedMinutes: null }] });
    const previous = await request(application.app).get(prefix).query({ projectId, mode: 'weekly', limit: 1, before: '2024-06-03' })
      .set(asOwner()).expect(200);
    expect(previous.body.data).toMatchObject({ nextBefore: null, nextAfter: '2024-05-27', stations: [{ key: '2024-05-27' }] });
    const next = await request(application.app).get(prefix).query({ projectId, mode: 'weekly', after: '2024-05-27' })
      .set(asOwner()).expect(200);
    expect(next.body.data.stations).toEqual(latest.body.data.stations);
    const empty = await request(application.app).get(prefix).query({ projectId: emptyProject, mode: 'daily' }).set(asOwner()).expect(200);
    expect(empty.body.data).toMatchObject({ firstStationKey: null, currentStationKey: null, stations: [] });
    const station = await request(application.app).get(prefix + '/stations/2024-06-02')
      .query({ projectId, mode: 'daily' }).set(asOwner()).expect(200);
    expect(station.body.data.items).toMatchObject([{ sessionDate: '2024-06-02', projectId }]);
  });
  it('applies one Journey activity scope to boundaries, totals and paged evidence', async () => {
    const projectId = await project('Filtered Journey calendar fixture');
    const other = await project('Other activity scope');
    const add = (data: object) => request(application.app).post(base + '/sessions').set(asOwner())
      .send({ ...draft, projectId, ...data }).expect(201);
    await add({ sessionDate: '2024-05-31', durationMinutes: 400 });
    const mixed = await add({ sessionDate: '2024-06-02', learningNotes: 'Checked Unicode', challenges: 'Modern difficulty',
      difficulties: 'Legacy difficulty', durationMinutes: 10 });
    await add({ sessionDate: '2024-06-02', difficulties: 'Older issue', durationMinutes: 20 });
    await add({ sessionDate: '2024-06-03', learningNotes: 'Created fixtures', durationMinutes: 30 });
    await add({ sessionDate: '2024-06-04', learningNotes: 'Draft-only note', challenges: 'Draft-only challenge', status: 'draft' });
    await add({ projectId: other, sessionDate: '2024-06-05', challenges: 'Another project' });
    const prefix = base + '/journey';
    const calendar = (activity: string, extra = {}) => request(application.app).get(prefix).set(asOwner())
      .query({ projectId, mode: 'weekly', activity, ...extra });
    const learning = await calendar('learning', { limit: 1 }).expect(200);
    expect(learning.body.data).toMatchObject({ firstStationKey: '2024-05-27', currentStationKey: '2024-06-03',
      nextBefore: '2024-06-03', stations: [{ key: '2024-06-03', recordedMinutes: 30,
        highlights: [{ kind: 'learning', text: 'Created fixtures' }] }] });
    const challenges = await calendar('challenges').expect(200);
    expect(challenges.body.data).toMatchObject({ firstStationKey: '2024-05-27', currentStationKey: '2024-05-27',
      stations: [{ finalizedSessionCount: 2, recordedMinutes: 30 }] });
    const details = await request(application.app).get(prefix + '/stations/2024-05-27').set(asOwner())
      .query({ projectId, mode: 'weekly', activity: 'challenges', limit: 1 }).expect(200);
    expect(details.body).toMatchObject({ pagination: { hasMore: true }, data: { items: [{ id: mixed.body.data.id,
      challenges: ['Modern difficulty', 'Legacy difficulty'] }] } });
    await calendar('wrong').expect(400);
  });
  it('saves a minimal draft, replays a create, and requires explicit revision-checked finalization', async () => {
    const projectId = await project('Minimal release draft');
    const payload = { projectId, sessionDate: '2025-01-04', clientRequestId: randomUUID() };
    const create = () => request(application.app).post(base + '/sessions').set(asOwner());
    const initial = await create().send(payload).expect(201);
    expect(initial.body.data).toMatchObject({ status: 'draft', title: null, workSummary: '', revision: 0 });
    await create().send(payload).expect(200, initial.body);
    await create().send({ ...payload, title: 'Different' }).expect(409);
    await create().send({ projectId, sessionDate: payload.sessionDate, status: 'final', workSummary: 'No title' }).expect(400);
    const finalize = initial.headers.location + '/finalize';
    await request(application.app).post(finalize).set('Origin', localOrigin).send({ expectedRevision: 0 }).expect(401);
    await request(application.app).post(finalize).set({ ...asOwner(), 'X-CSRF-Token': 'invalid' }).send({ expectedRevision: 0 }).expect(403);
    const saveFinal = () => request(application.app).post(finalize).set(asOwner());
    await saveFinal().send({ expectedRevision: 0, changes: { title: ' ', workSummary: 'Work' } }).expect(400);
    await saveFinal().send({ expectedRevision: 0, changes: { title: 'Documented work', workSummary: 'Work' } }).expect(200);
    await saveFinal().send({ expectedRevision: 0 }).expect(409);
    const record = await request(application.app).get(initial.headers.location).set(asOwner()).expect(200);
    expect(record.body.data).toMatchObject({ status: 'final', title: 'Documented work', revision: 1 });
  });
  it('creates, reads, reassigns, updates, and deletes a session with nullable text', async () => {
    const source = await project('Session CRUD source');
    const destination = await project('Session CRUD destination');
    const created = await request(application.app).post(base + '/sessions').set(asOwner()).send({
      ...draft, projectId: source, learningNotes: '\t', difficulties: null,
    }).expect(201);
    const { data } = created.body;
    const path = base + '/sessions/' + data.id;
    expect(created.headers.location).toBe(path);
    expect(data).toEqual({
      ...draft, id: expect.stringMatching(/^[1-9]\d*$/), projectId: source,
      learningNotes: null, difficulties: null, nextSteps: null, solutions: null, durationMinutes: null,
      technicalDecisions: null, challenges: null, revision: 0,
      status: 'final', technologies: [], categories: [], tags: [], references: [],
      createdAt: expect.any(String), updatedAt: expect.any(String),
    });
    const restriction = await request(application.app).delete(base + '/projects/' + source).set(asOwner()).expect(409);
    expect(restriction.body.error.code).toBe('PROJECT_HAS_SESSIONS');
    await request(application.app).get(path).set(asOwner()).expect(200, { data });
    const updated = await request(application.app).patch(path).set(asOwner()).send({
      projectId: destination, nextSteps: '  Follow up  ', sessionDate: '2024-03-01',
    }).expect(200);
    expect(updated.body.data).toMatchObject({
      projectId: destination, nextSteps: 'Follow up', sessionDate: '2024-03-01', workSummary: draft.workSummary,
    });
    await request(application.app).delete(base + '/projects/' + source).set(asOwner()).expect(204);
    await request(application.app).delete(base + '/projects/' + destination).set(asOwner()).expect(409);
    await request(application.app).delete(path).set(asOwner()).expect(204);
    await request(application.app).get(path).set(asOwner()).expect(404);
    await request(application.app).patch(path).set(asOwner()).send({ nextSteps: null }).expect(404);
    await request(application.app).delete(path).set(asOwner()).expect(404);
    await request(application.app).delete(base + '/projects/' + destination).set(asOwner()).expect(204);
  });

  it('preserves historical focus and its lineage without exposing them through sessions', async () => {
    const projectId = await project('Historical focus fixture');
    const focus = 'Historical focus fixture text';
    const lineage = { workFocus: { repositoryIds: [], edited: true } };
    const legacy = await database.prisma.developmentSession.create({ data: {
      projectId: BigInt(projectId), sessionDate: new Date('2024-02-29'), title: 'Original title', workSummary: 'Original summary',
      workFocus: focus, generatedFields: lineage,
    } });
    const path = base + '/sessions/' + legacy.id;
    const read = (await request(application.app).get(path).set(asOwner()).expect(200)).body.data;
    expect(read).toMatchObject({ title: 'Original title', workSummary: 'Original summary' });
    expect(read).not.toHaveProperty('workFocus');
    expect(read).not.toHaveProperty('generatedFields');
    const search = await request(application.app).get(base + '/sessions').set(asOwner()).query({ projectId, q: focus }).expect(200);
    expect(search.body.data).toEqual([]);
    const globalSearch = await request(application.app).get(base + '/search').set(asOwner()).query({ projectId, q: focus, type: 'sessions' }).expect(200);
    expect(globalSearch.body.data.sessions).toEqual([]);
    const update = (body: object) => request(application.app).patch(path).set(asOwner()).send(body);
    await update({ workFocus: null }).expect(400);
    await update({ title: 'Reviewed history', workSummary: 'Updated summary', expectedRevision: 0 }).expect(200);
    expect(await database.prisma.developmentSession.findUnique({ where: { id: legacy.id } })).toMatchObject({
      workFocus: focus, generatedFields: lineage, workSummary: 'Updated summary',
    });
  });

  it('validates new and patched dates, project relationships, and text', async () => {
    const projectId = await project('Session validation');
    const create = (body: object) => request(application.app).post(base + '/sessions').set(asOwner()).send(body);
    for (const fields of [{ projectId: Number(projectId) }, { projectId: '01' }, { sessionDate: '2024-02-30' },
      { sessionDate: '2024-02-29T00:00:00Z' }, { sessionDate: '0000-01-01' }, { workSummary: '\u00A0' },
      { workSummary: null }, { workSummary: '🐢'.repeat(5001) }, { workFocus: 'Obsolete input' }, { unknown: true }]) {
      await create({ ...draft, projectId, ...fields }).expect(400);
    }
    const future = await create({ ...draft, projectId, sessionDate: '9999-01-01' }).expect(400);
    expect(future.body.error.message).toBe('Session date cannot be in the future.');
    await create({ ...draft, projectId: missingId }).expect(404);

    const today = todayInIstanbul();
    const created = await create({ ...draft, projectId, sessionDate: today, workSummary: '🐢'.repeat(5000) }).expect(201);
    expect(created.body.data.sessionDate).toBe(today);
    const path = base + '/sessions/' + created.body.data.id;
    const patch = (body: object) => request(application.app).patch(path).set(asOwner()).send(body);
    await patch({}).expect(400);
    await patch({ workSummary: ' ' }).expect(400);
    await patch({ projectId: missingId }).expect(404);
    await patch({ sessionDate: '9999-01-01' }).expect(400);
    expect((await request(application.app).get(path).set(asOwner()).expect(200)).body.data).toMatchObject({ projectId, sessionDate: today });
  });

  it('changes the API date at Istanbul midnight and maps the database date guard safely', async () => {
    const projectId = await project('Istanbul boundary');
    const create = (sessionDate: string) => request(application.app).post(base + '/sessions')
      .set(asOwner()).send({ ...draft, projectId, sessionDate });

    const tomorrow = new Date(Date.parse(todayInIstanbul()) + 86_400_000).toISOString().slice(0, 10);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2025-02-11T20:59:59.999Z'));
      await create('2025-02-12').expect(400);
      vi.setSystemTime(new Date('2025-02-11T21:00:00.000Z'));
      const original = await create('2025-02-12').expect(201);
      const path = base + '/sessions/' + original.body.data.id;
      vi.setSystemTime(new Date(tomorrow + 'T12:00:00Z'));
      const expected = {
        error: { code: 'CONSTRAINT_VIOLATION', message: 'The data does not satisfy a database constraint.' },
      };
      await create(tomorrow).expect(400, expected);
      await request(application.app).patch(path).set(asOwner())
        .send({ sessionDate: tomorrow, workSummary: 'Rejected change' }).expect(400, expected);
      await request(application.app).get(path).set(asOwner()).expect(200, original.body);
      expect(await database.prisma.developmentSession.count({ where: { projectId: BigInt(projectId) } })).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('filters by project and inclusive dates and uses all three ordering keys across pages', async () => {
    const projectId = await project('Session list filter');
    const otherProject = await project('Other list project');
    const created = await database.pool.query(
      'INSERT INTO ' + table('development_session') +
      ' ("projectId", "sessionDate", "createdAt", "workSummary", title) VALUES ' +
      "($1, '2023-04-01', '2023-04-03T10:00:00Z', 'First date', 'SQL title'), " +
      "($1, '2023-04-02', '2023-04-02T10:00:00Z', 'First created', 'SQL title'), " +
      "($1, '2023-04-02', '2023-04-02T11:00:00Z', 'Second created', 'SQL title'), " +
      "($1, '2023-04-02', '2023-04-02T11:00:00Z', 'Higher ID', 'SQL title'), " +
      "($2, '2023-04-02', '2023-04-02T12:00:00Z', 'Other project', 'SQL title') RETURNING id",
      [projectId, otherProject],
    );
    const [firstDate, firstCreated, secondCreated, higherId, other] = created.rows.map(row => row.id);
    const list = (query: string) => request(application.app).get(base + '/sessions?' + query).set(asOwner()).expect(200);
    const ids = (response: Response) => response.body.data.map((row: { id: string }) => row.id);
    const query = 'projectId=' + projectId + '&from=2023-04-01&to=2023-04-02';
    const first = await list(query + '&limit=2');
    expect(ids(first)).toEqual([higherId, secondCreated]);
    expect(first.body.pagination).toEqual({ offset: 0, limit: 2, hasMore: true });
    const second = await list(query + '&offset=2&limit=2');
    expect(ids(second)).toEqual([firstCreated, firstDate]);
    expect(second.body.pagination).toEqual({ offset: 2, limit: 2, hasMore: false });
    const sameDate = await list('from=2023-04-02&to=2023-04-02');
    expect(ids(sameDate)).toEqual([other, higherId, secondCreated, firstCreated]);
    expect(sameDate.body.data.every((row: { sessionDate: string }) => row.sessionDate === '2023-04-02')).toBe(true);
    expect(ids(await list('projectId=' + projectId + '&from=2023-04-02'))).toEqual([higherId, secondCreated, firstCreated]);
    expect(ids(await list('projectId=' + projectId + '&to=2023-04-01'))).toEqual([firstDate]);
    expect(ids(await list('projectId=' + missingId))).toEqual([]);
    for (const invalid of ['from=2024-04-01&to=2024-03-01', 'projectId=+1', 'to=2024-02-30', 'from=2024-01-01&from=2024-01-02']) {
      await request(application.app).get(base + '/sessions?' + invalid).set(asOwner()).expect(400);
    }
  });

  it('reads and writes IDs beyond JavaScript safe integers without truncation', async () => {
    const projectId = '9007199254740993';
    const sessionId = '9007199254740995';
    await database.pool.query(
      'INSERT INTO ' + table('project') + ' (id, name) OVERRIDING SYSTEM VALUE VALUES ($1, $2)', [projectId, 'Large ID fixture'],
    );
    await database.pool.query(
      'INSERT INTO ' + table('development_session') + ' (id, "projectId", "sessionDate", "workSummary", title) ' +
      "OVERRIDING SYSTEM VALUE VALUES ($1, $2, '2024-01-02', 'Large ID', 'SQL title')", [sessionId, projectId],
    );
    const result = await request(application.app).get(base + '/projects/' + projectId).set(asOwner()).expect(200);
    expect(result.body.data.id).toBe(projectId);
    const response = await request(application.app).patch(base + '/sessions/' + sessionId).set(asOwner()).send({ projectId }).expect(200);
    expect(response.body.data).toMatchObject({ id: sessionId, projectId });
    const filtered = await request(application.app).get(base + '/sessions?projectId=' + projectId).set(asOwner()).expect(200);
    expect(filtered.body.data.map((row: { id: string }) => row.id)).toEqual([sessionId]);
  });
});

describe('Integrations with PostgreSQL and an authenticated owner', () => {
  it('previews Studio text and metadata, enforces exact approvals, and rejects stale or replayed requests', async () => {
    const projectId = await project('Notes-only proposal fixture');
    const created = await request(application.app).post(base + '/sessions').set(asOwner())
      .send({ projectId, sessionDate: '2025-01-04', durationMinutes: 45, tags: ['manual'], references: ['https://example.com/manual'] }).expect(201);
    await database.prisma.developmentSession.update({ where: { id: BigInt(created.body.data.id) },
      data: { generatedFields: { tags: { repositoryIds: ['301'] } } } });
    const before = (await request(application.app).get(created.headers.location).set(asOwner()).expect(200)).body;
    const input = { requestId: randomUUID(), projectId, sessionDate: '2025-01-04', sessionId: created.body.data.id,
      expectedRevision: 0, notes: 'Added TypeScript parser tests\nDecision: Kept local checks\nLearning: Practiced date handling\nChallenge: Ambiguous inputs' };
    const send = (body: object) => request(application.app).post(base + '/ai/session-proposals').set(asOwner()).send(body);
    const result = (await send(input).expect(200)).body.data;
    expect(Object.keys(result.proposals).sort()).toEqual(['categories', 'challenges', 'learningNotes', 'tags', 'technicalDecisions',
      'technologies', 'title', 'workSummary']);
    expect(result.proposals).toMatchObject({ learningNotes: { text: 'Practiced date handling', basis: 'observed' },
      challenges: { text: 'Ambiguous inputs' }, technologies: { items: ['TypeScript'], basis: 'inferred' },
      tags: { items: expect.arrayContaining(['parser', 'testing']) }, categories: { items: expect.arrayContaining(['Testing']) } });
    await request(application.app).get(created.headers.location).set(asOwner()).expect(200, before);
    await send(input).expect(409);
    const single = (await send({ ...input, requestId: randomUUID(), notes: null, field: 'workSummary',
      currentValues: { workSummary: 'Reviewed the compiler offsets' } }).expect(200)).body.data;
    expect(Object.keys(single.proposals)).toEqual(['workSummary']);
    expect(single.proposals.workSummary).toMatchObject({ text: expect.stringContaining('Reviewed the compiler offsets'),
      evidenceIds: ['current-workSummary'] });
    const patch = (body: object) => request(application.app).patch(created.headers.location).set(asOwner()).send({ expectedRevision: 0, ...body });
    await patch({ title: 'Undisclosed edit', generatedFields: { receipt: result.receipt, keys: ['title'] } }).expect(400);
    await send({ ...input, requestId: randomUUID(), field: 'workFocus' }).expect(400);
    await send({ ...input, requestId: randomUUID(), currentValues: { references: ['https://example.com/manual'] } }).expect(400);
    await patch({ technologies: ['Wrong'], generatedFields: { receipt: result.receipt, keys: ['technologies'] } }).expect(400);
    await patch({ categories: ['Invented'], generatedFields: { receipt: result.receipt, keys: [], editedKeys: ['categories'] } }).expect(400);
    const laterTags = (await send({ ...input, requestId: randomUUID(), field: 'tags', variant: 1, notes: null,
      currentValues: { title: 'Implemented API authentication', tags: result.proposals.tags.items } }).expect(200)).body.data;
    const tags = ['manual', ...result.proposals.tags.items, ...laterTags.proposals.tags.items];
    const generatedFields = { receipt: result.receipt, keys: ['technologies', 'categories'], editedKeys: ['title', 'tags'],
      additional: [{ receipt: single.receipt, keys: ['workSummary'] }, { receipt: laterTags.receipt, keys: [], editedKeys: ['tags'] }] };
    const write = { title: 'Reviewed fixture title', workSummary: single.proposals.workSummary.text,
      technologies: result.proposals.technologies.items, categories: result.proposals.categories.items, tags, generatedFields };
    await patch({ ...write, workSummary: 'Tampered regeneration' }).expect(400);
    await patch({ ...write, generatedFields: { ...generatedFields, additional: [{ receipt: single.receipt, keys: ['title'] }] } }).expect(400);
    const saved = (await patch(write).expect(200)).body.data;
    expect(saved).toMatchObject({ durationMinutes: 45, title: 'Reviewed fixture title', references: ['https://example.com/manual'],
      workSummary: single.proposals.workSummary.text, technologies: ['TypeScript'], categories: result.proposals.categories.items, tags,
      generatedFields: { title: { edited: true }, technologies: { model: 'devtrail-mock-v1', edited: false },
        categories: { edited: false }, workSummary: { edited: false, generationId: single.requestId },
        tags: { edited: true, repositoryIds: ['301'], evidenceIds: ['note-1', 'current-title'], generationId: laterTags.requestId } } });
    await send({ ...input, requestId: randomUUID() }).expect(409);
  });

  it('uses server-attested selected GitHub summaries without a live generation request', async () => {
    const projectId = await project('Offline GitHub proposals');
    const other = await project('Unrelated evidence scope');
    const first = 'a'.repeat(40);
    const second = 'b'.repeat(40);
    const third = 'c'.repeat(40);
    const fetcher = vi.fn<typeof fetch>(async input => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/branches/main')) return Response.json({ name: 'main', commit: { sha: first } });
      if (path.endsWith('/commits')) return Response.json([first, second, third].map((sha, index) => ({
        sha, commit: { message: ['Test parser boundaries', 'API_KEY=discard-this', 'Unselected change'][index],
          committer: { date: '2025-01-04T12:00:00Z' } }, author: null,
      })));
      return Response.json({ id: 74, name: 'offline-fixture', owner: { login: 'devtrail' }, default_branch: 'main',
        description: null, private: false });
    });
    vi.stubGlobal('fetch', fetcher);
    const app = createApp(config, database, createMockAi(() => 0));
    try {
      await request(app.app).post(base + '/github/repositories').set(asOwner()).send({
        projectId, owner: 'devtrail', name: 'offline-fixture',
      }).expect(201);
      const path = base + '/github/repositories/' + projectId + '/commits?branch=main';
      const discovery = (await request(app.app).get(path).set(asOwner()).expect(200)).body.data;
      const active = { scopeToken: discovery.scopeToken, commitShas: [first] };
      const saved = (await request(app.app).post(base + '/sessions').set(asOwner()).send({ projectId, sessionDate: '2025-01-04',
        githubSelection: active }).expect(201)).body.data;
      fetcher.mockClear();
      fetcher.mockRejectedValue(new Error('Outbound network is disabled for generation'));
      const proposal = (overrides: object = {}) => request(app.app).post(base + '/ai/session-proposals').set(asOwner()).send({
        requestId: randomUUID(), projectId, sessionDate: '2025-01-04', field: 'workSummary',
        githubSelection: { scopeToken: discovery.scopeToken, commitShas: [first, second] }, ...overrides,
      });
      const data = (await proposal().expect(200)).body.data;
      expect(data.proposals.workSummary).toMatchObject({ text: expect.stringContaining('Test parser boundaries'), evidenceIds: ['commit-1'] });
      expect(JSON.stringify(data.proposals)).not.toMatch(/Unselected change|discard-this/);
      expect(data.contextWarnings[0]).toContain('available local summary');
      const commitCategories = (await proposal({ field: 'categories' }).expect(200)).body.data;
      expect(commitCategories.proposals.categories).toMatchObject({ items: ['Testing'], evidenceIds: ['commit-1'] });
      const fromSaved = (await proposal({ sessionId: saved.id, expectedRevision: saved.revision, useSavedGithub: true,
        githubSelection: undefined }).expect(200)).body.data;
      expect(fromSaved.proposals.workSummary.text).toContain('Test parser boundaries');
      const legacyScope = issueReceipt(config.sessionSecret, 'github-discovery', { projectId, repositoryId: '74',
        bindingRevision: discovery.bindingRevision, branch: 'main', headSha: first, throughPage: 1, seen: [first] }, 15_000);
      const fromLegacyScope = (await proposal({ githubSelection: { scopeToken: legacyScope, commitShas: [first] } }).expect(200)).body.data;
      expect(fromLegacyScope.proposals.workSummary.text).toContain('Test parser boundaries');
      const branchScope = issueReceipt(config.sessionSecret, 'github-discovery', { projectId, repositoryId: '74',
        bindingRevision: discovery.bindingRevision, branch: 'docs/parser', headSha: first, throughPage: 1, seen: [first] }, 15_000);
      const branchCategories = (await proposal({ field: 'categories', githubSelection: { scopeToken: branchScope, commitShas: [] } }).expect(200)).body.data;
      expect(branchCategories.proposals.categories).toMatchObject({ items: ['Documentation'], evidenceIds: ['branch'] });
      await proposal({ projectId: other }).expect(409);
      expect(fetcher).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); await app.close(); }
  });
  it('keeps draft-only commits suggestible and preserves branch receipts and saved context', async () => {
    const first = await project('Release GitHub first project');
    const other = await project('Release GitHub second project');
    const sha = 'b'.repeat(40);
    const legacySha = 'c'.repeat(40);
    let exactRefAvailable = false;
    const fetcher = vi.fn<typeof fetch>(async (input, options) => {
      const url = new URL(String(input));
      if (options?.method === 'POST') {
        expect(new Headers(options.headers).get('Authorization')).toBe('Bearer fixture-writer');
        const ref = JSON.parse(String(options.body));
        if (ref.ref === 'refs/heads/uncertain-docs') {
          expect(ref.sha).toBe(legacySha);
          return Response.json({}, { status: 502 });
        }
        expect(ref).toEqual({ ref: 'refs/heads/new-docs', sha });
        return Response.json({ ref: 'refs/heads/new-docs', object: { sha } }, { status: 201 });
      }
      if (url.pathname.endsWith('/branches/new-docs')) return Response.json({}, { status: 404 });
      if (url.pathname.endsWith('/branches/uncertain-docs')) return exactRefAvailable
        ? Response.json({ name: 'uncertain-docs', commit: { sha: legacySha } }) : Response.json({}, { status: 404 });
      if (url.pathname.endsWith('/branches/alternate')) return Response.json({ name: 'alternate', commit: { sha: legacySha } });
      if (url.pathname.endsWith('/branches/main')) return Response.json({ name: 'main', commit: { sha } });
      if (url.pathname.endsWith('/commits')) {
        expect(url.searchParams.get('sha')).toBe(sha);
        return Response.json([sha, legacySha].map(candidate => ({ sha: candidate,
          commit: { message: 'Record release work', committer: { date: '2025-01-04T10:00:00Z' } } })));
      }
      return Response.json({ id: 72, name: 'fixture', owner: { login: 'devtrail' }, default_branch: 'main', description: null, private: false });
    });
    vi.stubGlobal('fetch', fetcher);
    const app = createApp({ ...config, githubBranchWriteToken: 'fixture-writer' }, database);
    try {
      const connect = (projectId: string) => request(app.app).post(base + '/github/repositories').set(asOwner())
        .send({ owner: 'devtrail', name: 'fixture', projectId }).expect(201);
      const binding = (await connect(first)).body.data;
      await connect(other);
      const discover = async (projectId: string) => (await request(app.app).get(base + '/github/repositories/' + projectId + '/commits')
        .query({ branch: 'main' }).set(asOwner()).expect(200)).body.data;
      const initial = await discover(first);
      expect(initial.commits[0]).toMatchObject({ sha, suggested: true });
      const record = await request(app.app).post(base + '/sessions').set(asOwner()).send({ projectId: first,
        sessionDate: '2025-01-04', githubSelection: { scopeToken: initial.scopeToken, commitShas: [sha] } }).expect(201);
      expect((await discover(first)).commits[0].suggested).toBe(true);
      await request(app.app).post(record.headers.location + '/finalize').set(asOwner())
        .send({ expectedRevision: 0, changes: { title: 'GitHub context', workSummary: 'Saved git evidence' } }).expect(200);
      expect((await discover(first)).commits[0].suggested).toBe(false);
      expect((await discover(other)).commits[0].suggested).toBe(true);
      await database.prisma.sessionGithubContext.create({ data: { sessionId: BigInt(record.body.data.id), sourceProjectId: BigInt(first),
        owner: 'devtrail', name: 'fixture', visibility: 'unknown', archivedAt: new Date(),
        commits: { create: [{ sha: legacySha, position: 0, subject: 'Legacy commit', authoredAt: new Date('2025-01-04') }] } } });
      expect((await discover(first)).commits).toContainEqual(expect.objectContaining({ sha: legacySha, suggested: true, unverifiedHistory: true }));
      const key = randomUUID();
      const create = () => request(app.app).post(base + '/github/repositories/' + first + '/branches')
        .set({ ...asOwner(), 'Idempotency-Key': key }).send({ name: 'new-docs', repositoryId: '72',
          expectedBindingRevision: binding.bindingRevision });
      await create().expect(201);
      await create().expect(200);
      expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(1);
      const uncertainKey = randomUUID();
      const uncertain = (application: ReturnType<typeof createApp>) => request(application.app)
        .post(base + '/github/repositories/' + first + '/branches').set({ ...asOwner(), 'Idempotency-Key': uncertainKey })
        .send({ name: 'uncertain-docs', startBranch: 'alternate', repositoryId: '72', expectedBindingRevision: binding.bindingRevision });
      await uncertain(app).expect(503);
      exactRefAvailable = true;
      const restarted = createApp({ ...config, githubBranchWriteToken: 'fixture-writer' }, database);
      try {
        const reconciled = await uncertain(restarted).expect(200);
        expect(reconciled.body.data).toMatchObject({ created: false, outcome: 'observed', headSha: legacySha });
      } finally { await restarted.close(); }
      expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(2);
      await request(app.app).patch(record.headers.location).set(asOwner()).send({ projectId: other }).expect(200);
      expect((await discover(first)).commits[0].suggested).toBe(true);
      expect((await discover(other)).commits[0].suggested).toBe(false);
      await request(app.app).delete(base + '/github/repositories/' + first).set(asOwner()).expect(204);
      const kept = await request(app.app).get(record.headers.location).set(asOwner()).expect(200);
      expect(kept.body.data.githubContexts).toContainEqual(expect.objectContaining({ repositoryId: '72', branch: 'main',
        commits: [expect.objectContaining({ sha })] }));
    } finally { vi.unstubAllGlobals(); await app.close(); }
  });

  it('keeps refreshed GitHub evidence private after a repository changes visibility and is disconnected', async () => {
    const projectId = await project('GitHub visibility transition');
    const publicSha = 'a'.repeat(40);
    const privateSha = 'b'.repeat(40);
    let isPrivate = false;
    const fetcher = vi.fn<typeof fetch>(async input => {
      const path = new URL(String(input)).pathname;
      const sha = isPrivate ? privateSha : publicSha;
      if (path.endsWith('/branches/main')) return Response.json({ name: 'main', commit: { sha } });
      if (path.endsWith('/commits')) return Response.json([{ sha, commit: {
        message: isPrivate ? 'Private parser fixture' : 'Public parser fixture', committer: { date: '2025-01-04T12:00:00Z' },
      } }]);
      return Response.json({ id: 75, name: 'visibility-fixture', owner: { login: 'devtrail' }, default_branch: 'main',
        description: null, private: isPrivate });
    });
    vi.stubGlobal('fetch', fetcher);
    const app = createApp(config, database);
    try {
      const repository = base + '/github/repositories/' + projectId;
      await request(app.app).post(base + '/github/repositories').set(asOwner())
        .send({ projectId, owner: 'devtrail', name: 'visibility-fixture' }).expect(201);
      async function discover(sha: string) {
        const response = await request(app.app).get(repository + '/commits').query({ branch: 'main' }).set(asOwner()).expect(200);
        return { scopeToken: response.body.data.scopeToken, commitShas: [sha] };
      }
      const sessionDate = '2025-01-04';
      const created = await request(app.app).post(base + '/sessions').set(asOwner()).send({
        projectId, sessionDate, githubSelection: await discover(publicSha),
      }).expect(201);
      isPrivate = true;
      const updated = await request(app.app).patch(created.headers.location).set(asOwner())
        .send({ expectedRevision: 0, githubSelection: await discover(privateSha) }).expect(200);
      await request(app.app).delete(repository).set(asOwner()).expect(204);
      const saved = (await request(app.app).get(created.headers.location).set(asOwner()).expect(200)).body.data;
      expect(saved.githubContexts).toMatchObject([{ visibility: 'private', commits: [{ sha: privateSha }] }]);
      fetcher.mockClear();
      await request(app.app).post(base + '/ai/session-proposals').set(asOwner()).send({
        requestId: randomUUID(), projectId, sessionId: saved.id, sessionDate, expectedRevision: updated.body.data.revision,
        useSavedGithub: true,
      }).expect(403);
      expect(fetcher).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); await app.close(); }
  });

  it('rejects a manual lineage update when accepting it would discard private source identifiers', async () => {
    const projectId = await project('Private lineage limit');
    const priorScopes = Array.from({ length: 20 }, (_, index) => String(100 + index));
    const generatedFields = { learningNotes: { repositoryIds: priorScopes } };
    const session = await database.prisma.developmentSession.create({ data: {
      projectId: BigInt(projectId), sessionDate: new Date('2025-01-04'), status: 'draft',
      workSummary: '', learningNotes: 'Original notes', generatedFields,
    } });
    await database.prisma.githubRepository.create({ data: { projectId: BigInt(projectId), repositoryId: 300n,
      owner: 'devtrail', name: 'private-lineage', defaultBranch: 'main', isPrivate: true } });
    await request(application.app).patch(base + '/sessions/' + session.id).set(asOwner()).send({
      learningNotes: 'Edited notes with a new source', privateSourceRepoIdsByField: { learningNotes: ['300'] },
    }).expect(400);
    expect(await database.prisma.developmentSession.findUnique({ where: { id: session.id } })).toMatchObject({
      learningNotes: 'Original notes', revision: 0, generatedFields,
    });
  });

  it('keeps consent local and scoped, including revocation between preview and acceptance', async () => {
    const projectId = await project('Private AI fixture');
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('External services unavailable'));
    vi.stubGlobal('fetch', fetcher);
    const app = createApp(config, database, createMockAi(() => 0));
    try {
      await database.prisma.githubRepository.create({ data: { projectId: BigInt(projectId), repositoryId: 73n,
        owner: 'devtrail', name: 'private-fixture', defaultBranch: 'main', isPrivate: true } });
      await database.prisma.privateAiConsent.create({ data: { ownerId: 1, projectId: BigInt(projectId), repositoryId: 73n,
        provider: 'openai', purpose: 'sessionDocumentation', disclosureVersion: 'openai-private-v1' } });
      const path = base + '/projects/' + projectId + '/ai-consents';
      const consent = path + '/73/sessionDocumentation';
      const post = (path: string, body: object) => request(app.app).post(base + path).set(asOwner()).send(body);
      const propose = () => post('/ai/session-proposals', { requestId: randomUUID(), projectId, field: 'title',
        sessionDate: '2025-01-04', notes: 'Private fixture evidence\nAPI_KEY = synthetic', privateSourceRepoIds: ['73'] });
      const approve = (receipt: string) => post('/sessions', { projectId, sessionDate: '2025-01-04', title: 'Private fixture evidence',
        generatedFields: { receipt, keys: ['title'] } });
      const authorize = () => request(app.app).put(consent).set(asOwner())
        .send({ confirmed: true, disclosureVersion: 'mock-local-v1' }).expect(200);
      await propose().expect(403);
      await request(app.app).put(path + '/73/projectEvolution').set(asOwner())
        .send({ confirmed: true, disclosureVersion: 'mock-local-v1' }).expect(200);
      await propose().expect(403);
      await authorize();
      const preview = (await propose().expect(200)).body.data;
      expect(preview.proposals.title).toEqual({ text: 'Private fixture evidence', evidenceIds: ['note-1'], basis: 'observed' });
      const saved = await approve(preview.receipt).expect(201);
      expect(saved.body.data.generatedFields.title).toMatchObject({ repositoryIds: ['73'], edited: false });
      const edited = await request(app.app).patch(saved.headers.location).set(asOwner()).send({ title: 'Owner revised the proposal' }).expect(200);
      expect(edited.body.data.generatedFields.title).toMatchObject({ repositoryIds: ['73'], edited: true });
      const grants = (await request(app.app).get(path).set(asOwner()).expect(200)).body.data;
      expect(grants).toEqual(expect.arrayContaining([expect.objectContaining({ provider: 'mock' }), expect.objectContaining({ provider: 'openai' })]));
      const toRevoke = (await propose().expect(200)).body.data;
      await request(app.app).delete(consent).set(asOwner()).expect(204);
      await approve(toRevoke.receipt).expect(403);
      await propose().expect(403);
      expect(fetcher).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); await app.close(); }
  });

  it('groups finalized Evolution evidence, preserves failures, and rejects changing sources', async () => {
    const projectId = await project('Evolution release fixture');
    const sourceIds: string[] = [];
    for (let index = 1; index <= 3; index++) {
      const response = await request(application.app).post(base + '/sessions').set(asOwner()).send({ ...draft, projectId,
        sessionDate: '2025-01-0' + index, durationMinutes: index === 1 ? 40 : null, workSummary: 'Parser work ' + index,
        technologies: ['PostgreSQL'], learningNotes: 'Safer migrations', challenges: 'Fixture drift' }).expect(201);
      sourceIds.push(response.body.data.id);
    }
    const mock = createMockAi(() => 0);
    const stages = mock.stages;
    let beforeStages: (() => Promise<void>) | undefined;
    let invalidStages = false;
    mock.stages = async sources => {
      await beforeStages?.();
      return invalidStages ? [] : stages(sources);
    };
    const app = createApp(config, database, mock);
    const path = base + '/projects/' + projectId + '/evolution';
    const get = () => request(app.app).get(path).set(asOwner()).expect(200);
    const generate = (revision: number | null, requestId = randomUUID()) => request(app.app).post(path + '/generate').set(asOwner())
      .send({ requestId, expectedRevision: revision });
    try {
      expect((await get()).body.data.status).toBe('empty');
      const requestId = randomUUID();
      const generated = (await generate(null, requestId).expect(200)).body.data;
      expect(generated).toMatchObject({ status: 'current', revision: 1, stages: [
        { startDate: '2025-01-01', endDate: '2025-01-01', recordedMinutes: 40 },
        { startDate: '2025-01-02', endDate: '2025-01-03', recordedMinutes: null },
      ] });
      expect(generated.stages.flatMap((stage: { sources: { sessionId: string }[] }) => stage.sources.map(source => source.sessionId))).toEqual(sourceIds);
      expect(generated.stages[1].summary).toContain('Recurring recorded challenge');
      const savedStages = () => database.prisma.projectEvolution.findUniqueOrThrow({ where: { projectId: BigInt(projectId) }, select: { stages: true } });
      const persisted = await savedStages();
      await generate(1, requestId).expect(409);
      const patch = (id: string, data: object) => request(app.app).patch(base + '/sessions/' + id).set(asOwner()).send(data).expect(200);
      await patch(sourceIds[0], { nextSteps: 'Outside the source projection' });
      expect((await get()).body.data.status).toBe('current');
      await patch(sourceIds[0], { workSummary: 'Changed source' });
      expect((await get()).body.data.status).toBe('outdated');
      invalidStages = true;
      await generate(1).expect(502);
      expect(await savedStages()).toEqual(persisted);
      expect((await get()).body.data.stages[0].currentSources[0]).toMatchObject({ work: 'Changed source' });
      invalidStages = false;
      beforeStages = async () => { await patch(sourceIds[1], { workSummary: 'Edited during generation' }); };
      const conflict = await generate(1).expect(409);
      expect(conflict.body.error.code).toBe('EVOLUTION_SOURCE_CHANGED');
      beforeStages = undefined;
      await generate(1).expect(200);
      expect((await get()).body.data).toMatchObject({ status: 'current', revision: 2 });
      const other = await project('Moved Evolution source');
      await patch(sourceIds[0], { projectId: other });
      await request(app.app).delete(base + '/sessions/' + sourceIds[1]).set(asOwner()).expect(204);
      const data = (await get()).body.data;
      expect(data).toMatchObject({ status: 'outdated', eligibility: { eligible: false, reason: 'INSUFFICIENT_HISTORY' } });
      expect(data.stages.flatMap((stage: { sources: object[] }) => stage.sources)).toEqual(expect.arrayContaining([
        { sessionId: sourceIds[0], state: 'moved' }, { sessionId: sourceIds[1], state: 'unavailable' },
      ]));
      expect(data.stages.flatMap((stage: { currentSources: { id: string }[] }) => stage.currentSources.map(source => source.id)))
        .toEqual([sourceIds[2]]);
    } finally { await app.close(); }
  });

  it('returns different project insights, exact finalized facts, and meaningful empty guidance', async () => {
    const compiler = await project('Compiler learning insights');
    const service = await project('Service reliability insights');
    const empty = await project('Empty insights');
    for (const [id, title, challenge] of [[compiler, 'Token scanner', 'Ambiguous tokens'], [service, 'Retry boundary', 'Pool saturation']]) {
      for (let index = 1; index <= 2; index++) await request(application.app).post(base + '/sessions').set(asOwner())
        .send({ ...draft, projectId: id, title, challenges: challenge, sessionDate: '2025-01-0' + index, durationMinutes: 23 }).expect(201);
      await request(application.app).post(base + '/sessions').set(asOwner()).send({ ...draft, status: 'draft',
        projectId: id, sessionDate: '2025-01-02', durationMinutes: 100 }).expect(201);
    }
    const query = (projectId: string) => request(application.app).get(base + '/ai/insights').set(asOwner())
      .query({ projectId, from: '2025-01-01', to: '2025-01-03' }).expect(200);
    await request(application.app).get(base + '/ai/insights').expect(401);
    const first = (await query(compiler)).body.data;
    const second = (await query(service)).body.data;
    expect(first.observation).toContain('2 finalized sessions on 2 active days · 46 recorded minutes');
    expect(first.recommendation).toContain('Ambiguous tokens');
    expect(second.recommendation).toContain('Pool saturation');
    expect((await query(empty)).body.data).toMatchObject({ status: 'empty', observation: null, sourceSessionIds: [] });
  });
  it('reports simulated AI alongside independent GitHub configuration to the owner', async () => {
    await request(application.app).get(base + '/integrations/status').expect(401);
    const status = await request(application.app).get(base + '/integrations/status').set(asOwner()).expect(200);
    expect(status.body.data).toEqual({ github: { authenticated: Boolean(config.githubToken), branchWritesConfigured: false },
      ai: { configured: true, mode: 'simulated' } });

    for (const path of ['/ai/context', '/ai/generate']) {
      await request(application.app).post(base + path).set(asOwner()).send({}).expect(404);
    }
  });

  it('imports without duplicating activity, links same-project sessions, and preserves the last successful sync after failure', async () => {
    const projectId = await project('GitHub sync fixture');
    const secondProjectId = await project('GitHub unconnected fixture');
    const session = await request(application.app).post(base + '/sessions').set(asOwner()).send({ ...draft, projectId }).expect(201);
    const sessionId = session.body.data.id as string;
    const sha = 'a'.repeat(40);
    let rateLimited = false;
    const fetcher = vi.fn<typeof fetch>(async url => {
      const path = new URL(String(url)).pathname;
      if (rateLimited) return Response.json({}, { status: 429, headers: { 'Retry-After': '45' } });
      if (path.endsWith('/commits')) return Response.json([{
        sha, commit: { message: 'Add test coverage', committer: { date: '2025-02-03T21:10:00Z' } }, author: null,
      }]);
      if (path.endsWith('/pulls')) return Response.json([{
        number: 7, title: 'Improve reports', state: 'open', created_at: '2025-02-03T18:00:00Z', user: null,
      }]);
      return Response.json({ id: 71, name: 'fixture', owner: { login: 'devtrail' }, default_branch: 'main', description: null, private: false });
    });
    vi.stubGlobal('fetch', fetcher);
    const githubApp = createApp(config, database);
    const repositoryPath = `${base}/github/repositories/${projectId}`;
    try {
      await request(githubApp.app).post(base + '/github/repositories').set(asOwner())
        .send({ projectId, owner: 'devtrail', name: 'fixture' }).expect(201);
      const duplicate = await request(githubApp.app).post(base + '/github/repositories').set(asOwner())
        .send({ projectId: secondProjectId, owner: 'DEVTRAIL', name: 'fixture' }).expect(201);
      expect(duplicate.body.data.repositoryId).toBe('71');
      const initial = await request(githubApp.app).get(repositoryPath).set(asOwner()).expect(200);
      expect(initial.body.data).toMatchObject({ projectId, syncStatus: 'idle', lastSyncAt: null });
      let lastSyncAt: string | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        const synced = await request(githubApp.app).post(`${repositoryPath}/sync`).set(asOwner()).expect(200);
        expect(synced.body.data).toMatchObject({ syncStatus: 'synced', lastSyncAt: expect.any(String) });
        lastSyncAt = synced.body.data.lastSyncAt as string;
      }
      const all = await request(githubApp.app).get(`${base}/github/activity?projectId=${projectId}`).set(asOwner()).expect(200);
      expect(all.body.pagination).toEqual({ offset: 0, limit: 20, total: 2, hasMore: false });
      const commitId = all.body.data[0].id as string;
      expect(all.body.data[0]).toMatchObject({ kind: 'commit', externalId: sha });
      await request(githubApp.app).get(`${base}/github/activity/${commitId}`).set(asOwner()).expect(200, { data: all.body.data[0] });
      const localDay = await request(githubApp.app).get(`${base}/github/activity?projectId=${projectId}&from=2025-02-04&to=2025-02-04`)
        .set(asOwner()).expect(200);
      expect(localDay.body.data).toHaveLength(1);
      expect(localDay.body.data[0].id).toBe(commitId);

      const linkedPath = `${base}/github/sessions/${sessionId}/activity`;
      const linked = await request(githubApp.app).put(linkedPath).set(asOwner()).send({ activityIds: [commitId, commitId] }).expect(200);
      expect(linked.body.data).toHaveLength(1);
      await request(githubApp.app).get(linkedPath).set(asOwner()).expect(200, { data: linked.body.data });
      await request(githubApp.app).patch(`${base}/sessions/${sessionId}`).set(asOwner()).send({ projectId: secondProjectId }).expect(200);
      await request(githubApp.app).get(linkedPath).set(asOwner()).expect(200, { data: [] });
      await request(githubApp.app).put(linkedPath).set(asOwner()).send({ activityIds: [commitId] }).expect(400);

      rateLimited = true;
      await request(githubApp.app).post(`${repositoryPath}/sync`).set(asOwner()).expect(429).expect('Retry-After', '45');
      const failure = await request(githubApp.app).get(repositoryPath).set(asOwner()).expect(200);
      expect(failure.body.data).toMatchObject({ lastSyncAt, syncStatus: 'failed' });
      await request(githubApp.app).delete(repositoryPath).set(asOwner()).expect(204);
      await request(githubApp.app).get(repositoryPath).set(asOwner()).expect(200, { data: null });
    } finally {
      vi.unstubAllGlobals();
      await githubApp.close();
    }
  });
});

describe('Knowledge Hub', () => {
  const path = base + '/knowledge';
  function read(filters: Record<string, string> = {}) {
    return request(application.app).get(path).set(asOwner()).query(filters).expect(200);
  }

  it('protects the owner collection and validates combined criteria', async () => {
    await request(application.app).get(path).expect(401);
    await request(application.app).get(path).set('Cookie', 'devtrail.sid=invalid').expect(401);
    const auth = await login();
    await request(application.app).post(base + '/auth/logout')
      .set({ Cookie: auth.cookie, Origin: localOrigin, 'X-CSRF-Token': auth.csrfToken }).expect(204);
    await request(application.app).get(path).set('Cookie', auth.cookie).expect(401);
    for (const query of ['kind=draft', 'offset=-1', 'limit=101', 'projectId=0', 'q=x&q=y', 'other=true',
      'from=2024-10-11&to=2024-10-10']) {
      await request(application.app).get(path + '?' + query).set(asOwner()).expect(400);
    }
  });

  it('derives counts, tag facets and stable pages from eligible source fields and follows edits', async () => {
    const before = (await read()).body.summary;
    const first = await project('Knowledge fixture');
    const second = await project('Other knowledge fixture');
    const label = 'P06-ÉSQL';
    const create = async (fields: Record<string, unknown>) => {
      const response = await request(application.app).post(base + '/sessions').set(asOwner())
        .send({ ...draft, projectId: first, tags: [label], ...fields }).expect(201);
      return response.body.data.id as string;
    };
    const both = await create({ learningNotes: 'Index scans\nFull note', challenges: 'Index 100%_ literal' });
    const older = await create({ learningNotes: 'Old index', sessionDate: '2024-02-28', tags: [label.toLowerCase()] });
    const other = await create({ challenges: 'Index on another project', projectId: second });
    const pending = await create({ status: 'draft', learningNotes: 'Pending index', tags: ['draft-only-p06'] });
    const blank = await create({ difficulties: 'Historical difficulty only', tags: ['empty-only-p06'] });
    await admin!.query('UPDATE ' + table('development_session') + ' SET "learningNotes" = $1 WHERE id = $2', [' \t\n\u00a0 ', blank]);
    const library = (await read({ topic: label })).body;
    expect(library.summary).toEqual({ learningNotes: before.learningNotes + 2, challenges: before.challenges + 2, topics: before.topics + 1 });
    expect(library.total).toBe(4);
    expect(library.topics).toContainEqual({ label, count: 4 });
    const filters = { projectId: first, topic: label.toLowerCase(), from: '2024-02-29', to: '2024-02-29', kind: 'challenge', q: '%_' };
    const match = (await read(filters)).body;
    expect(match.data).toHaveLength(1);
    expect(match.data[0]).toEqual({ sessionId: both, kind: 'challenge', projectId: first, projectName: 'Knowledge fixture',
      sessionDate: '2024-02-29', sessionTitle: draft.title, heading: 'Index 100%_ literal', content: 'Index 100%_ literal', tags: [label] });
    expect((await read({ ...filters, q: 'Full note' })).body.total).toBe(0);
    expect((await read({ projectId: first, q: label.toLowerCase() })).body.total).toBe(3);
    for (const sort of ['oldest', 'newest']) {
      const results = await Promise.all([0, 1, 2].map(offset => read({ projectId: first, sort, limit: '1', offset: String(offset) })));
      expect(results.map(result => result.body.pagination.hasMore)).toEqual([true, true, false]);
      expect(results.map(result => result.body.data[0].sessionId)).toEqual(sort === 'oldest' ? [older, both, both] : [both, both, older]);
      expect(new Set(results.map(result => result.body.data[0].sessionId + result.body.data[0].kind)).size).toBe(3);
    }
    await request(application.app).patch(base + '/sessions/' + both).set(asOwner())
      .send({ learningNotes: null, challenges: 'Updated challenge', tags: ['revised-p06'] }).expect(200);
    expect((await read({ projectId: first, q: 'updated' })).body.data[0].content).toBe('Updated challenge');
    expect((await read({ topic: label })).body.total).toBe(2);
    await request(application.app).post(base + '/sessions/' + pending + '/finalize').set(asOwner()).send({ expectedRevision: 0 }).expect(200);
    expect((await read({ topic: 'draft-only-p06' })).body.total).toBe(1);
    await request(application.app).delete(base + '/sessions/' + other).set(asOwner()).expect(204);
    expect((await read({ topic: label })).body.total).toBe(1);
    const finalSummary = (await read()).body.summary;
    expect(finalSummary.learningNotes).toBe(before.learningNotes + 2);
    expect(finalSummary.challenges).toBe(before.challenges + 1);
    await request(application.app).patch(base + '/sessions/' + both).set(asOwner()).send({ status: 'draft' }).expect(200);
    expect((await read({ topic: 'revised-p06' })).body.total).toBe(0);
  });

  it('publishes an AI-assisted note only after the owner saves the approved field', async () => {
    const projectId = await project('Knowledge approval');
    const session = (await request(application.app).post(base + '/sessions').set(asOwner())
      .send({ ...draft, projectId }).expect(201)).body.data;
    const preview = (await request(application.app).post(base + '/ai/session-proposals').set(asOwner()).send({
      projectId, sessionId: session.id, sessionDate: session.sessionDate, expectedRevision: session.revision,
      requestId: randomUUID(), field: 'learningNotes', notes: 'Learning: Trace the normalized labels',
    }).expect(200)).body.data;
    expect((await read({ projectId })).body.data).toEqual([]);
    const learningNotes = preview.proposals.learningNotes.text;
    await request(application.app).patch(base + '/sessions/' + session.id).set(asOwner()).send({
      expectedRevision: session.revision, learningNotes, generatedFields: { receipt: preview.receipt, keys: ['learningNotes'] },
    }).expect(200);
    const page = (await read({ projectId })).body;
    expect(page.total).toBe(1);
    expect(page.data[0].content).toBe(learningNotes);
    expect(page.data[0]).not.toHaveProperty('generatedFields');
  });
});

describe('V2 developer growth workflows', () => {
  it('stores session drafts and fields, filters them, and requires a summary to finalize', async () => {
    const projectId = await project('Draft workflow');
    const draft = await request(application.app).post(base + '/sessions').set(asOwner())
      .send({
        projectId, sessionDate: '2025-01-04', status: 'draft', title: 'Inspect asynchronous jobs',
        durationMinutes: 47, technologies: ['TypeScript', 'typescript', 'PostgreSQL'], categories: ['Learning', 'Testing'],
        tags: ['Jobs'], references: ['https://example.com/reference'], solutions: 'Use a bounded queue.',
      }).expect(201);
    const id = draft.body.data.id;
    expect(draft.body.data).toMatchObject({
      status: 'draft', workSummary: '', durationMinutes: 47, technologies: ['TypeScript', 'PostgreSQL'],
      references: ['https://example.com/reference'], solutions: 'Use a bounded queue.',
    });
    const filtered = await request(application.app)
      .get(base + '/sessions?projectId=' + projectId + '&status=draft&technology=typescript&tag=jobs&category=Learning&q=bounded')
      .set(asOwner()).expect(200);
    expect(filtered.body.data.map((row: { id: string }) => row.id)).toEqual([id]);
    await request(application.app).patch(base + '/sessions/' + id).set(asOwner()).send({ status: 'final' }).expect(400);
    await request(application.app).patch(base + '/sessions/' + id).set(asOwner())
      .send({ status: 'final', workSummary: 'Recorded queue behavior.' }).expect(200);
    await request(application.app).patch(base + '/sessions/' + id).set(asOwner())
      .send({ references: ['javascript:void(0)'] }).expect(400);
    const final = await request(application.app).get(base + '/sessions/' + id).set(asOwner()).expect(200);
    expect(final.body.data).toMatchObject({ status: 'final', workSummary: 'Recorded queue behavior.' });
  });

  it('round trips a bounded attachment securely and enforces quota on concurrent requests', async () => {
    const projectId = await project('Attachment workflow');
    const session = await request(application.app).post(base + '/sessions').set(asOwner()).send({ ...draft, projectId }).expect(201);
    const path = base + '/sessions/' + session.body.data.id + '/attachments';
    const file = { name: 'review.md', mediaType: 'text/markdown', content: Buffer.from('# Notes').toString('base64') };
    await request(application.app).post(path).set(asOwner()).send({ ...file, name: '../review.md' }).expect(400);
    await request(application.app).post(path).set(asOwner()).send({ ...file, mediaType: 'text/html' }).expect(400);
    await request(application.app).post(path).set(asOwner()).send({ ...file, mediaType: 'image/png' }).expect(400);
    const created = await request(application.app).post(path).set(asOwner()).send(file).expect(201);
    const download = path + '/' + created.body.data.id;
    expect(created.headers.location).toBe(download);
    expect(created.body.data).not.toHaveProperty('content');
    await request(application.app).get(download).expect(401);
    await request(application.app).get(download).set(asOwner()).expect(200)
      .expect('Content-Disposition', /^attachment; filename="?review\.md"?$/).expect('X-Content-Type-Options', 'nosniff')
      .expect('# Notes');
    const uploads = await Promise.all(Array.from({ length: 5 }, () => request(application.app).post(path).set(asOwner()).send(file)));
    expect(uploads.map(upload => upload.status).sort()).toEqual([201, 201, 201, 201, 409]);
    const list = await request(application.app).get(path).set(asOwner()).expect(200);
    expect(list.body.data).toHaveLength(5);
    await request(application.app).delete(download).set(asOwner()).expect(204);
    await request(application.app).get(download).set(asOwner()).expect(404);
  });

  it('persists supported records and exposes historical challenge and reflection evidence read-only', async () => {
    const projectId = await project('Growth records 100% reliable');
    const session = await request(application.app).post(base + '/sessions').set(asOwner()).send({
      ...draft, projectId, learningNotes: 'Practice Node.js error handling in sessions.',
    }).expect(201);
    const sessionId = session.body.data.id as string;
    const add = (route: string, body: object) => request(application.app).post(base + '/' + route).set(asOwner()).send(body);
    const milestone = await add('milestones', {
      projectId, title: 'Ship the release', status: 'completed', completedDate: '2024-03-02', criteria: 'Complete the release.',
      sessionIds: [sessionId, sessionId],
    }).expect(201);
    expect(milestone.body.data).toMatchObject({ projectId, sessionIds: [sessionId], completedDate: '2024-03-02' });
    await request(application.app).delete(base + '/projects/' + projectId).set(asOwner()).expect(409);
    const reopened = await request(application.app).patch(milestone.headers.location).set(asOwner()).send({ status: 'active' }).expect(200);
    expect(reopened.body.data.completedDate).toBeNull();
    await add('milestones', { projectId, title: 'Missing parent', sessionIds: [missingId] }).expect(404);
    const challenge = await database.prisma.challenge.create({ data: {
      projectId: BigInt(projectId), title: 'Archived async worker issue', description: 'A timing issue in developer fixtures.',
      solution: 'Use a shared callback.', sessions: { connect: [{ id: BigInt(sessionId) }] },
    } });
    await add('challenges', { projectId, title: 'Retired', description: 'Retired' }).expect(404);
    const goal = await add('learning-goals', {
      projectId, title: 'Practice Node.js error handling', technology: 'Node.js', understanding: 'practicing', sessionIds: [sessionId],
    }).expect(201);
    expect(goal.body.data).toMatchObject({ understanding: 'practicing', sessionIds: [sessionId] });
    await request(application.app).patch(goal.headers.location).set(asOwner()).send({ sessionIds: [missingId] }).expect(404);
    const goalAfterRejectedUpdate = await request(application.app).get(goal.headers.location).set(asOwner()).expect(200);
    expect(goalAfterRejectedUpdate.body.data.sessionIds).toEqual([sessionId]);
    const learning = await request(application.app).get(base + '/search')
      .query({ q: 'Node.js error handling', type: 'learning', projectId }).set(asOwner()).expect(200);
    expect(learning.body.data.learning).toMatchObject([{ id: sessionId, url: '/sessions/' + sessionId }]);
    await add('insights', { projectId, title: 'Worker review', kind: 'project', content: 'Progress on the worker.', sessionIds: [sessionId] }).expect(201);
    await database.prisma.reflection.create({ data: { question: 'Unlinked reflection?', answer: 'Retained for export.' } });
    await add('reflections', { projectId, question: 'Retired', answer: 'Retired' }).expect(404);
    const archive = base + '/historical-session-evidence';
    await request(application.app).get(archive).expect(401);
    const archived = await request(application.app).get(archive).query({ projectId, sessionId }).set(asOwner()).expect(200);
    expect(archived.body.data).toMatchObject([{ recordKind: 'challenge', id: String(challenge.id), sessionIds: [sessionId], solution: 'Use a shared callback.' }]);
    const unlinked = await request(application.app).get(archive).query({ kind: 'reflection' }).set(asOwner()).expect(200);
    expect(unlinked.body.data).toEqual(expect.arrayContaining([expect.objectContaining({ answer: 'Retained for export.', sessionIds: [] })]));
    await request(application.app).get(base + '/challenges/' + challenge.id).set(asOwner()).expect(404);
    await request(application.app).patch(archive).set(asOwner()).send({}).expect(404);
    await add('reports', { projectId, title: '100% progress review', kind: 'weekly', content: '# Review', from: '2024-04-04', to: '2024-04-01' }).expect(400);
    await add('reports', { projectId, title: '100% progress review', kind: 'weekly', content: '# Review', from: '2024-04-01', to: '2024-04-04' }).expect(201);
    const search = await request(application.app).get(base + '/search').query({ q: '%', projectId }).set(asOwner()).expect(200);
    expect(search.body.data.projects.map((row: { id: string }) => row.id)).toEqual([projectId]);
    expect(search.body.data.reports).toHaveLength(1);
    expect(search.body.data.challenges).toHaveLength(0);
    const technology = await request(application.app).get(base + '/search')
      .query({ q: 'node', type: 'technologies', projectId }).set(asOwner()).expect(200);
    expect(technology.body.data.technologies).toMatchObject([{ title: 'Node.js' }]);
    await request(application.app).delete(base + '/sessions/' + sessionId).set(asOwner()).expect(204);
    const remaining = await request(application.app).get(archive).query({ projectId }).set(asOwner()).expect(200);
    expect(remaining.body.data).toMatchObject([{ id: String(challenge.id), sessionIds: [] }]);
    const restricted = await request(application.app).delete(base + '/projects/' + projectId).set(asOwner()).expect(409);
    expect(restricted.body.error.code).toBe('PROJECT_HAS_GROWTH_RECORDS');
  });

  it('calculates period comparisons and time breakdowns from finalized stored sessions', async () => {
    const projectId = await project('Analytics canonical records');
    const write = (route: string, data: object) => request(application.app).post(base + '/' + route).set(asOwner())
      .send({ projectId, ...data }).expect(201);
    await write('sessions', { ...draft, sessionDate: '2024-01-02', durationMinutes: 30 });
    await write('sessions', {
      ...draft, sessionDate: '2024-01-03', durationMinutes: 61, technologies: ['PostgreSQL', 'TypeScript'],
      categories: ['Learning', 'Testing'],
    });
    await write('sessions', { ...draft, sessionDate: '2024-01-04', durationMinutes: null, technologies: ['typescript'] });
    await write('sessions', { ...draft, sessionDate: '2024-01-04', durationMinutes: 240, status: 'draft' });
    await write('milestones', { title: ' milestone ', status: 'completed', completedDate: '2024-01-04' });
    const response = await request(application.app).get(base + '/analytics')
      .query({ projectId, from: '2024-01-03', to: '2024-01-04' }).set(asOwner()).expect(200);
    expect(response.body.data).toMatchObject({
      totals: { sessions: 2, durationMinutes: 61, longestStreak: 2, currentStreak: 0, technologies: 2 },
      previous: { sessions: 1, durationMinutes: 30 },
      days: [{ date: '2024-01-03', sessions: 1, durationMinutes: 61 }, { date: '2024-01-04', sessions: 1, durationMinutes: 0 }],
      learningDays: [{ date: '2024-01-03', sessions: 1, durationMinutes: 61 }],
      milestones: { planned: 0, active: 0, completed: 1 },
    });
    expect(response.body.data).not.toHaveProperty('challengeDays');
    const slices = response.body.data.byTechnology as { durationMinutes: number }[];
    expect(slices.map(slice => slice.durationMinutes)).toEqual([31, 30]);
  });
});
