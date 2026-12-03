import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Database } from '../database.ts';
import type { Prisma } from '../generated/prisma/client.ts';
import { HttpError } from '../middleware/error-handler.ts';
import { excerpt, mockModel } from '../integrations/mock-ai.ts';
import { requiredText } from '../validation.ts';
import { ensureAiActive, lineageSchema } from './ai.ts';
import type { Ai } from './ai.ts';
import { lockProjects } from './repositories.ts';
import { journeyEvidence } from './journey.ts';

export const evolutionBody = z.strictObject({ requestId: z.uuid(), expectedRevision: z.number().int().min(1).max(2_147_483_647).nullable() });
const sessionId = z.string().regex(/^[1-9]\d{0,18}$/);
const sourceIds = z.array(sessionId).min(1);
const statement = z.strictObject({ text: requiredText(350), sessionIds: sourceIds });
const stage = z.strictObject({ title: requiredText(100), summary: requiredText(650), sessionIds: sourceIds,
  accomplishments: z.array(statement).max(12), concepts: z.array(statement).max(12) });
const output = z.strictObject({ stages: z.array(stage).min(2).max(12) });
const storedStage = stage.extend({ id: z.string(), startDate: z.iso.date(), endDate: z.iso.date(), recordedMinutes: z.number().nullable() });
const invalid = () => new HttpError(502, 'AI_INVALID_RESPONSE', 'The stages did not match the finalized source sessions.');
const algorithmVersion = 2;

export type EvolutionSource = { id: string; date: string; title: string | null; workSummary: string;
  decisions: string | null; learning: string | null; challenges: string | null; duration: number | null;
  concepts: string[]; repositoryIds: string[]; privateIds: string[]; unknownPrivate: boolean;
  workFocus?: string | null; difficulties?: string | null };

export function sourceFingerprint(projectId: bigint, input: EvolutionSource[], version = 1) {
  // Older saved stages used this column in their fingerprints.
  const sources = version === 1 ? input.map(({ workFocus: _focus, difficulties: _difficulties, ...source }) => source) : input;
  return createHash('sha256').update(JSON.stringify([version, String(projectId), sources])).digest('hex');
}

export function validateStages(raw: unknown, sources: EvolutionSource[]) {
  const result = output.safeParse(raw);
  if (!result.success) throw invalid();
  const byId = new Map(sources.map(source => [source.id, source]));
  const left = new Set(byId.keys());
  const rows = result.data.stages.map(item => {
    const sourceSet = new Set(item.sessionIds);
    if ([...item.accomplishments, ...item.concepts].some(claim =>
      new Set(claim.sessionIds).size !== claim.sessionIds.length || claim.sessionIds.some(id => !sourceSet.has(id)))) throw invalid();
    const refs = item.sessionIds.map(id => {
      const found = byId.get(id);
      if (!found || !left.delete(id)) throw invalid();
      return found;
    }).sort((a, b) => a.date.localeCompare(b.date) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
    const first = refs[0];
    const last = refs.at(-1);
    if (!first || !last) throw invalid();
    return { ...item, sessionIds: refs.map(ref => ref.id), startDate: first.date, endDate: last.date,
      recordedMinutes: refs.some(ref => ref.duration !== null) ? refs.reduce((sum, ref) => sum + (ref.duration ?? 0), 0) : null };
  });
  if (left.size) throw invalid();
  return rows.sort((a, b) => a.startDate.localeCompare(b.startDate) ||
    (BigInt(a.sessionIds[0]) < BigInt(b.sessionIds[0]) ? -1 : 1)).map((item, index) => ({ ...item, id: 'stage-' + (index + 1) }));
}

function projectEvidence(records: EvolutionSource[]) {
  return records.map(record => ({ id: record.id, date: record.date, title: excerpt(record.title ?? '', 100),
    work: excerpt(record.workSummary, 250),
    learning: excerpt(record.learning ?? '', 220), challenge: excerpt(record.challenges || record.difficulties || '', 160),
    concepts: record.concepts.map(value => excerpt(value, 100)).filter(Boolean),
  }));
}

export function createEvolution(database: Database, ai: Ai) {
  const { prisma } = database;
  async function sources(tx: Prisma.TransactionClient, projectId: bigint): Promise<EvolutionSource[]> {
    const project = await tx.project.findUnique({ where: { id: projectId }, select: { id: true, githubRepository: {
      select: { repositoryId: true, isPrivate: true },
    } } });
    if (!project) throw new HttpError(404, 'NOT_FOUND', 'Project not found.');
    const records = await tx.developmentSession.findMany({
      where: { projectId, status: 'final' }, orderBy: [{ sessionDate: 'asc' }, { id: 'asc' }],
      select: { id: true, sessionDate: true, title: true, workSummary: true, workFocus: true, technicalDecisions: true, learningNotes: true,
        challengesNotes: true, difficulties: true, durationMinutes: true, technologies: true, generatedFields: true,
        githubContexts: { select: { repositoryId: true, visibility: true } } },
    });
    return records.map(record => {
      const metadata = lineageSchema.safeParse(record.generatedFields);
      const historical = record.githubContexts.filter(context => context.visibility !== 'public');
      const current = project.githubRepository;
      const implicit = current && current.isPrivate !== false && !historical.length ? [current.repositoryId] : [];
      const classified = [...historical.map(item => item.repositoryId), ...implicit];
      const lineage = metadata.success ? Object.values(metadata.data).flatMap(item => item.repositoryIds) : [];
      const repositoryIds = [...new Set([...(current?.repositoryId ? [String(current.repositoryId)] : []),
        ...record.githubContexts.flatMap(item => item.repositoryId ? [String(item.repositoryId)] : []), ...lineage])].sort();
      return { id: String(record.id), date: record.sessionDate.toISOString().slice(0, 10), title: record.title,
        workSummary: record.workSummary, decisions: record.technicalDecisions, learning: record.learningNotes,
        challenges: record.challengesNotes, duration: record.durationMinutes, concepts: [...new Set(record.technologies)].sort(),
        repositoryIds, privateIds: [...new Set([...classified.flatMap(value => value ? [String(value)] : []), ...lineage])].sort(),
        unknownPrivate: classified.includes(null) || record.githubContexts.some(item => item.repositoryId === null) ||
          Boolean(record.generatedFields && !metadata.success), workFocus: record.workFocus, difficulties: record.difficulties };
    });
  }
  function reason(records: EvolutionSource[]) {
    if (records.length < 3 || new Set(records.map(source => source.date)).size < 2) return 'INSUFFICIENT_HISTORY';
    if (records.some(source => source.unknownPrivate)) return 'UNVERIFIED_PRIVATE_SOURCE';
    return null;
  }
  async function get(projectId: bigint) {
    return prisma.$transaction(async tx => {
      const records = await sources(tx, projectId);
      const saved = await tx.projectEvolution.findUnique({ where: { projectId } });
      const parsed = z.array(storedStage).safeParse(saved?.stages);
      const stages = parsed.success ? parsed.data : [];
      const refs = await tx.developmentSession.findMany({ where: { id: { in: [...new Set(stages.flatMap(item => item.sessionIds))].map(BigInt) } },
        select: { id: true, projectId: true, status: true } });
      const availability = new Map(refs.map(item => [String(item.id), item.projectId !== projectId ? 'moved'
        : item.status === 'final' ? 'available' : 'unavailable']));
      const byId = new Map(records.map(source => [source.id, source]));
      const issue = reason(records);
      return {
        status: !saved || !parsed.success ? 'empty' : saved.sourceFingerprint === sourceFingerprint(projectId, records, saved.algorithmVersion) ? 'current' : 'outdated',
        revision: saved?.revision ?? null, generatedAt: saved?.generatedAt ?? null, sourceFingerprint: saved?.sourceFingerprint ?? null,
        fallback: { mode: 'daily', projectId: String(projectId) }, eligibility: { eligible: !issue, reason: issue },
        stages: stages.map(({ sessionIds, ...item }) => ({ ...item,
          sources: sessionIds.map(sessionId => ({ sessionId, state: availability.get(sessionId) ?? 'unavailable' })),
          currentSources: sessionIds.flatMap(id => {
            const source = byId.get(id);
            if (!source) return [];
            const evidence = journeyEvidence(source.workSummary, source.learning, source.challenges, source.difficulties ?? null);
            return [{ id, title: source.title, sessionDate: source.date, recordedMinutes: source.duration,
              work: excerpt(evidence.work, 350), learning: evidence.learning && excerpt(evidence.learning, 350),
              challenges: evidence.challenges.map(text => excerpt(text, 350)), concepts: source.concepts }];
          }) })),
      };
    }, { isolationLevel: 'RepeatableRead' });
  }
  async function generate(projectId: bigint, requestId: string, expectedRevision: number | null, callerSignal: AbortSignal) {
    await ai.admit(requestId, callerSignal, async signal => {
      const [records, saved] = await prisma.$transaction(async tx => [await sources(tx, projectId),
        await tx.projectEvolution.findUnique({ where: { projectId }, select: { revision: true } })] as const, { isolationLevel: 'RepeatableRead' });
      if ((saved?.revision ?? null) !== expectedRevision) {
        throw new HttpError(409, 'EVOLUTION_RESULT_CHANGED', 'The saved result changed. Reload before refreshing.');
      }
      const issue = reason(records);
      if (issue) throw new HttpError(422, issue, 'Use the chronological Journey until eligible evidence is available.');
      const evidence = projectEvidence(records);
      if (evidence.some(source => !source.work)) throw new HttpError(422, 'INSUFFICIENT_HISTORY', 'Some finalized sessions lack usable work notes. Use the chronological Journey.');
      const privateScopes = [...new Set(records.flatMap(item => item.privateIds).map(BigInt))];
      const fingerprint = sourceFingerprint(projectId, records, algorithmVersion);
      await ai.checkConsent(prisma, projectId, privateScopes, 'projectEvolution');
      ensureAiActive(signal);
      const stages = validateStages({ stages: await ai.mock.stages(evidence) }, records);
      await prisma.$transaction(async tx => {
        await lockProjects(tx, database.schema, [projectId]);
        if (sourceFingerprint(projectId, await sources(tx, projectId), algorithmVersion) !== fingerprint) {
          throw new HttpError(409, 'EVOLUTION_SOURCE_CHANGED', 'The finalized history changed. Refresh again when ready.');
        }
        const latest = await tx.projectEvolution.findUnique({ where: { projectId }, select: { revision: true } });
        if ((latest?.revision ?? null) !== expectedRevision) throw new HttpError(409, 'EVOLUTION_RESULT_CHANGED', 'The saved result changed.');
        await ai.checkConsent(tx, projectId, privateScopes, 'projectEvolution');
        ensureAiActive(signal);
        const data = { revision: (expectedRevision ?? 0) + 1, algorithmVersion, schemaVersion: 1,
          sourceFingerprint: fingerprint, generatedAt: new Date(), model: mockModel, stages,
          sourceSessionIds: records.map(item => item.id) };
        await tx.projectEvolution.upsert({ where: { projectId }, create: { projectId, ...data }, update: data });
      });
    });
    return get(projectId);
  }
  return { get, generate };
}
