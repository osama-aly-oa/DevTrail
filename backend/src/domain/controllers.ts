import { Router } from 'express';
import { z } from 'zod';
import type { SessionInfrastructure } from '../auth/session.ts';
import type { Config } from '../config.ts';
import type { Database } from '../database.ts';
import {
  noStore, parseJson, rejectBody, requireAuthentication, requireCsrf, requireHttps, requireJson, requireOrigin,
} from '../middleware/security.ts';
import { activityCategories, boundedText, calendarDate, emptyObject, id, idPath, labels, links, optionalText, pageFields, parse, requiredText, webUrl } from '../validation.ts';
import { sessionDateForWrite } from './date.ts';
import { createDevelopmentSessionRepository, createProjectRepository, domainOperation, projectDto, sessionDto } from './repositories.ts';
import { mountAttachments } from './attachments.ts';
import { mountGrowth } from './growth.ts';
import { mountViews } from './views.ts';
import { createJourney, journeyActivity, stationKey } from './journey.ts';
import { getOverview } from './analytics.ts';
import { getKnowledge, knowledgeQuery } from './knowledge.ts';
import { contextDto, githubSelection } from '../integrations/github-context.ts';
import type { GithubContext } from '../integrations/github-context.ts';
import { aiSignal, generatedFields, repoIdsByField } from './ai.ts';
import type { Ai } from './ai.ts';
import { createEvolution, evolutionBody } from './evolution.ts';

const projectStatus = z.enum(['planned', 'active', 'on_hold', 'completed', 'archived']);
const sessionStatus = z.enum(['draft', 'final']);
const projectBody = z.strictObject({
  name: requiredText(120), description: optionalText(2_000).optional(),
  status: z.enum(['active', 'on_hold', 'completed']).optional(),
  repositoryUrl: webUrl.nullable().optional(), technologies: labels.optional(),
});
const projectPatch = projectBody.partial().refine(value => Object.keys(value).length > 0);
const projectList = z.strictObject({ ...pageFields, q: requiredText(160).optional(), status: projectStatus.optional() });

const sessionBody = z.strictObject({
  projectId: id,
  sessionDate: calendarDate,
  title: optionalText(160).optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  status: sessionStatus.optional(),
  workSummary: boundedText(5_000),
  learningNotes: optionalText(5_000).optional(),
  technicalDecisions: optionalText(5_000).optional(),
  challenges: optionalText(5_000).optional(),
  githubSelection: githubSelection.optional(),
  generatedFields: generatedFields.optional(),
  privateSourceRepoIdsByField: repoIdsByField.optional(),
  difficulties: optionalText(5_000).optional(),
  solutions: optionalText(5_000).optional(),
  nextSteps: optionalText(5_000).optional(),
  technologies: labels.optional(),
  tags: labels.optional(),
  categories: z.array(activityCategories).max(9).transform(values => [...new Set(values)]).optional(),
  references: links.optional(),
});
const revision = z.number().int().min(0).max(2_147_483_647);
const sessionPatch = sessionBody.partial().extend({ expectedRevision: revision.optional() })
  .refine(value => Object.keys(value).some(key => key !== 'expectedRevision'));
const sessionCreate = sessionBody.extend({
  workSummary: sessionBody.shape.workSummary.default(''), status: sessionStatus.default('draft'),
  clientRequestId: z.uuid().optional(),
});
const finalizeBody = z.strictObject({
  expectedRevision: revision,
  changes: sessionBody.omit({ projectId: true, status: true }).partial().optional(),
});
function sessionFields<T extends { sessionDate?: string; challenges?: string | null }>(payload: T) {
  const { sessionDate, challenges, ...fields } = payload;
  return { ...fields, sessionDate: sessionDate && sessionDateForWrite(sessionDate), challengesNotes: challenges };
}
const sessionList = z.strictObject({
  ...pageFields, projectId: id.optional(), from: calendarDate.optional(), to: calendarDate.optional(),
  q: requiredText(160).optional(), status: sessionStatus.optional(), technology: requiredText(80).optional(),
  category: activityCategories.optional(), tag: requiredText(80).optional(), sort: z.enum(['newest', 'oldest']).optional(),
}).refine(({ from, to }) => !from || !to || from <= to);

export function createDomainRouter(config: Config, database: Database, sessions: SessionInfrastructure, githubContext: GithubContext, ai: Ai) {
  const router = Router();
  const projects = createProjectRepository(database);
  const developmentSessions = createDevelopmentSessionRepository(database, githubContext, ai);
  const journey = createJourney(database);
  const evolution = createEvolution(database, ai);
  const transport = config.secureCookies ? [noStore, requireHttps] : [noStore];
  const read = [...transport, sessions.middleware, requireAuthentication, rejectBody];
  const write = [...transport, requireOrigin(config.origin), sessions.middleware, requireAuthentication, requireCsrf];
  const writeJson = [...write, requireJson, parseJson];

  router.get('/knowledge', ...read, async (request, response) => {
    response.json(await getKnowledge(database, parse(knowledgeQuery, request.query, 'query')));
  });

  router.get('/projects', ...read, async (request, response) => {
    response.json(await projects.list(parse(projectList, request.query, 'query')));
  });
  router.post('/projects', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const data = parse(projectBody, request.body, 'body');
    const project = await domainOperation(() => projects.create(data), 'project', 'write');
    response.status(201).location('/api/v1/projects/' + project.id).json({ data: projectDto(project) });
  });
  router.get('/projects/:id', ...read, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { id } = parse(idPath, request.params, 'path');
    const project = await domainOperation(() => projects.get(id), 'project', 'read');
    response.json({ data: projectDto(project) });
  });
  router.patch('/projects/:id', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { id } = parse(idPath, request.params, 'path');
    const data = parse(projectPatch, request.body, 'body');
    const project = await domainOperation(() => projects.update(id, data), 'project', 'write');
    response.json({ data: projectDto(project) });
  });
  router.delete('/projects/:id', ...write, rejectBody, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { id } = parse(idPath, request.params, 'path');
    await domainOperation(() => projects.delete(id), 'project', 'delete');
    response.status(204).end();
  });

  router.get('/sessions', ...read, async (request, response) => {
    response.json(await developmentSessions.list(parse(sessionList, request.query, 'query')));
  });
  router.post('/sessions', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { githubSelection, generatedFields, privateSourceRepoIdsByField, ...input } = parse(sessionCreate, request.body, 'body');
    const data = { ...sessionFields(input), sessionDate: sessionDateForWrite(input.sessionDate) };
    const { session, replayed } = await domainOperation(() => developmentSessions.create(data, githubSelection,
      { generated: generatedFields, declared: privateSourceRepoIdsByField }), 'session', 'write');
    response.status(replayed ? 200 : 201).location('/api/v1/sessions/' + session.id).json({ data: sessionDto(session) });
  });
  router.get('/sessions/:id', ...read, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { id } = parse(idPath, request.params, 'path');
    const session = await domainOperation(() => developmentSessions.get(id), 'session', 'read');
    const { githubContexts, ...record } = session;
    response.json({ data: { ...sessionDto(record), ...(githubContexts.length ? { githubContexts: githubContexts.map(contextDto) } : {}) } });
  });
  router.patch('/sessions/:id', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { id } = parse(idPath, request.params, 'path');
    const { expectedRevision, githubSelection, generatedFields, privateSourceRepoIdsByField, ...fields } = parse(sessionPatch, request.body, 'body');
    const session = await domainOperation(() => developmentSessions.update(id, sessionFields(fields), expectedRevision, githubSelection,
      { generated: generatedFields, declared: privateSourceRepoIdsByField }), 'session', 'write');
    response.json({ data: sessionDto(session) });
  });
  router.post('/sessions/:id/finalize', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { id } = parse(idPath, request.params, 'path');
    const { expectedRevision, changes } = parse(finalizeBody, request.body, 'body');
    const { githubSelection, generatedFields, privateSourceRepoIdsByField, ...fields } = changes ?? {};
    const session = await domainOperation(
      () => developmentSessions.update(id, { ...sessionFields(fields), status: 'final' }, expectedRevision, githubSelection,
        { generated: generatedFields, declared: privateSourceRepoIdsByField }),
      'session', 'write',
    );
    response.json({ data: sessionDto(session) });
  });
  router.delete('/sessions/:id', ...write, rejectBody, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { id } = parse(idPath, request.params, 'path');
    await domainOperation(() => developmentSessions.delete(id), 'session', 'delete');
    response.status(204).end();
  });

  const journeyScope = { projectId: id.optional(), mode: z.enum(['daily', 'weekly']), activity: journeyActivity.optional() };
  router.get('/projects/:projectId/evolution', ...read, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { projectId } = parse(z.strictObject({ projectId: id }), request.params, 'path');
    response.json({ data: await evolution.get(projectId) });
  });
  router.post('/projects/:projectId/evolution/generate', ...writeJson, async (request, response) => {
    parse(emptyObject, request.query, 'query');
    const { projectId } = parse(z.strictObject({ projectId: id }), request.params, 'path');
    const { requestId, expectedRevision } = parse(evolutionBody, request.body, 'body');
    response.json({ data: await evolution.generate(projectId, requestId, expectedRevision, aiSignal(request, response)) });
  });
  router.get('/analytics/overview', ...read, async (request, response) => {
    const filters = parse(z.strictObject({ projectId: id.optional(), from: calendarDate.optional(), to: calendarDate.optional() })
      .refine(({ from, to }) => !from || !to || from <= to), request.query, 'query');
    response.json({ data: await getOverview(database.prisma, filters) });
  });
  router.get('/journey', ...read, async (request, response) => {
    const query = parse(z.strictObject({ ...journeyScope, before: calendarDate.optional(), after: calendarDate.optional(),
      limit: pageFields.limit.removeDefault().pipe(z.number().max(60)).default(40),
    }).refine(({ before, after, mode }) => !(before && after) &&
      (!before || stationKey(before, mode) === before) && (!after || stationKey(after, mode) === after)), request.query, 'query');
    response.json({ data: await journey.list(query) });
  });
  router.get('/journey/stations/:date', ...read, async (request, response) => {
    const { date } = parse(z.strictObject({ date: calendarDate }), request.params, 'path');
    const query = parse(z.strictObject({ ...journeyScope, ...pageFields }), request.query, 'query');
    response.json(await journey.details({ ...query, date }));
  });
  mountAttachments(router, database.prisma, { read, write, writeJson });
  mountGrowth(router, database, { read, write, writeJson });
  mountViews(router, database, read);

  return router;
}
