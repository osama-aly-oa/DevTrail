import { Router } from 'express';
import { z } from 'zod';
import type { ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { SessionInfrastructure } from '../auth/session.ts';
import type { Config } from '../config.ts';
import type { Database } from '../database.ts';
import { HttpError } from '../middleware/error-handler.ts';
import {
  noStore, parseJson, rejectBody, requireAuthentication, requireCsrf, requireHttps, requireJson, requireOrigin,
} from '../middleware/security.ts';
import { emptyObject, id, idPath, parse } from '../validation.ts';
import { GithubRateLimitError } from './github-api.ts';
import type { GithubClient } from './github-api.ts';
import { branchBody, branchQuery, commitQuery } from './github-context.ts';
import type { GithubContext } from './github-context.ts';
import { activityQuery, connectionBody, createGithubWorkspace, linkBody, repositoryPath, sessionPath } from './github.ts';
import { aiSignal, consentBody, proposalBody, purpose } from '../domain/ai.ts';
import type { Ai } from '../domain/ai.ts';
import { getInsights, insightsQuery } from '../domain/ai-insights.ts';

function integrationLimit(identifier: string, limit: number, windowMs: number) {
  return rateLimit({
    identifier, limit, windowMs, keyGenerator: request => request.session.login?.username ?? 'owner',
    standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_request, _response, next) => next(new HttpError(429, 'INTEGRATION_RATE_LIMITED', 'Too many integration requests. Wait before retrying.')),
  });
}

export function createIntegrationRouter(config: Config, database: Database, sessions: Pick<SessionInfrastructure, 'middleware'>,
  client: GithubClient, context: GithubContext, ai: Ai) {
  const router = Router();
  const github = createGithubWorkspace(database, client);
  const transport = config.secureCookies ? [noStore, requireHttps] : [noStore];
  const read = [...transport, sessions.middleware, requireAuthentication, rejectBody];
  const write = [...transport, requireOrigin(config.origin), sessions.middleware, requireAuthentication, requireCsrf];
  const writeJson = [...write, requireJson, parseJson];
  const limitGithub = integrationLimit('github-per-owner', 8, 60_000);

  router.get('/integrations/status', ...read, (request, response) => {
    parse(emptyObject, request.query, 'query');
    response.json({ data: {
      github: { authenticated: Boolean(config.githubToken), branchWritesConfigured: Boolean(config.githubBranchWriteToken) },
      ai: { configured: ai.configured, mode: 'simulated' },
    } });
  });

  router.get('/github/repositories', ...read, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    response.json({ data: await github.listRepositories() });
  });
  router.get('/github/repositories/:projectId', ...read, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { projectId } = parse(repositoryPath, request.params, 'path');
    response.json({ data: await github.getRepository(projectId) });
  });
  router.post('/github/repositories', ...writeJson, limitGithub, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const repository = await github.connect(parse(connectionBody, request.body, 'body'));
    response.status(201).location(`/api/v1/github/repositories/${repository.projectId}`).json({ data: repository });
  });
  router.delete('/github/repositories/:projectId', ...write, rejectBody, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { projectId } = parse(repositoryPath, request.params, 'path');
    await github.disconnect(projectId);
    response.status(204).end();
  });
  router.post('/github/repositories/:projectId/sync', ...write, rejectBody, limitGithub, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { projectId } = parse(repositoryPath, request.params, 'path');
    response.json({ data: await github.synchronize(projectId) });
  });
  router.get('/github/repositories/:projectId/branches', ...read, async (request, response) => {
    const { projectId } = parse(repositoryPath, request.params, 'path');
    const { page } = parse(branchQuery, request.query, 'query');
    response.json({ data: await context.listBranches(projectId, page) });
  });
  router.get('/github/repositories/:projectId/commits', ...read, async (request, response) => {
    const { projectId } = parse(repositoryPath, request.params, 'path');
    response.json({ data: await context.discover(projectId, parse(commitQuery, request.query, 'query')) });
  });
  router.post('/github/repositories/:projectId/branches', ...writeJson, limitGithub, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { projectId } = parse(repositoryPath, request.params, 'path');
    const key = parse(z.uuid(), request.get('Idempotency-Key'), 'body');
    const { status, ...data } = await context.createBranch(projectId, key, parse(branchBody, request.body, 'body'));
    response.status(status).json({ data });
  });
  router.get('/github/activity', ...read, async (request, response) => {
    response.json(await github.listActivity(parse(activityQuery, request.query, 'query')));
  });
  router.get('/github/activity/:id', ...read, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { id } = parse(idPath, request.params, 'path');
    response.json({ data: await github.getActivity(id) });
  });
  router.get('/github/sessions/:sessionId/activity', ...read, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { sessionId } = parse(sessionPath, request.params, 'path');
    response.json({ data: await github.activityForSession(sessionId) });
  });
  router.put('/github/sessions/:sessionId/activity', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { sessionId } = parse(sessionPath, request.params, 'path');
    const { activityIds } = parse(linkBody, request.body, 'body');
    response.json({ data: await github.replaceSessionActivity(sessionId, activityIds) });
  });
  const consentPath = z.strictObject({ projectId: id, repositoryId: id, purpose });
  router.get('/projects/:projectId/ai-consents', ...read, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { projectId } = parse(repositoryPath, request.params, 'path');
    response.json({ data: await ai.consents(projectId) });
  });
  router.put('/projects/:projectId/ai-consents/:repositoryId/:purpose', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    parse(consentBody, request.body, 'body');
    const { projectId, repositoryId, purpose } = parse(consentPath, request.params, 'path');
    response.json({ data: await ai.grant(projectId, repositoryId, purpose) });
  });
  router.delete('/projects/:projectId/ai-consents/:repositoryId/:purpose', ...write, rejectBody, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { projectId, repositoryId, purpose } = parse(consentPath, request.params, 'path');
    await ai.revoke(projectId, repositoryId, purpose);
    response.status(204).end();
  });
  router.post('/ai/session-proposals', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    response.json({ data: await ai.proposals(parse(proposalBody, request.body, 'body'), aiSignal(request, response)) });
  });
  router.get('/ai/insights', ...read, async (request, response) => {
    response.json({ data: await getInsights(database, ai.mock, parse(insightsQuery, request.query, 'query')) });
  });

  const githubRetryHeader: ErrorRequestHandler = (error: unknown, _request, response, next) => {
    if (error instanceof GithubRateLimitError) response.set('Retry-After', String(error.retryAfter));
    else if (error instanceof HttpError && error.code === 'AI_RATE_LIMITED') response.set('Retry-After', '600');
    next(error);
  };
  router.use(githubRetryHeader);
  return router;
}
