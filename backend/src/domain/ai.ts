import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Database } from '../database.ts';
import { Prisma } from '../generated/prisma/client.ts';
import type { DevelopmentSession } from '../generated/prisma/client.ts';
import { HttpError } from '../middleware/error-handler.ts';
import { activityCategories, calendarDate, id, labels, optionalText, requiredText } from '../validation.ts';
import { githubSelection } from '../integrations/github-context.ts';
import type { GithubContext } from '../integrations/github-context.ts';
import { excerpt, metadataFields, mockModel, proposalFields, sanitizedEvidence, textFields } from '../integrations/mock-ai.ts';
import type { Evidence, MockAi, Proposal, ProposalField } from '../integrations/mock-ai.ts';
import { issueReceipt, readReceipt } from '../integrations/receipt.ts';
import { sessionDateForWrite } from './date.ts';
import { lockProjects } from './repositories.ts';

const fields = proposalFields;
export const field = z.enum(fields);
export const purpose = z.enum(['sessionDocumentation', 'projectEvolution']);
export type AiPurpose = z.infer<typeof purpose>;
const disclosureVersion = 'mock-local-v1';
const provider = 'mock';
const ownerId = 1;
const revision = z.number().int().min(0).max(2_147_483_647);
const fieldLimit = { title: 160, workSummary: 5000, technicalDecisions: 5000, learningNotes: 5000, challenges: 5000 };
const categories = z.array(activityCategories).max(activityCategories.options.length).transform(values => [...new Set(values)]);
const metadataSchemas = { technologies: labels, tags: labels, categories };
export const repoIdsByField = z.partialRecord(field, z.array(id).max(8));
const approval = z.strictObject({ receipt: z.string().max(16000), keys: z.array(field).max(fields.length),
  editedKeys: z.array(field).max(fields.length).optional() });
export const generatedFields = approval.extend({ additional: z.array(approval).max(64).optional() });
export const consentBody = z.strictObject({ confirmed: z.literal(true), disclosureVersion: z.literal(disclosureVersion) });
export const proposalBody = z.strictObject({
  requestId: z.uuid(), projectId: id, sessionDate: calendarDate, sessionId: id.optional(), expectedRevision: revision.optional(),
  field: field.optional(), notes: optionalText(5000).optional(), privateSourceRepoIds: z.array(id).max(8).optional(),
  githubSelection: githubSelection.optional(), useSavedGithub: z.boolean().optional(),
  variant: z.number().int().min(0).max(2_147_483_647).optional(),
  omitMetadataEvidence: z.array(z.enum(metadataFields)).max(metadataFields.length).optional(),
  currentValues: z.strictObject({
    title: optionalText(fieldLimit.title).optional(),
    workSummary: optionalText(fieldLimit.workSummary).optional(), technicalDecisions: optionalText(fieldLimit.technicalDecisions).optional(),
    learningNotes: optionalText(fieldLimit.learningNotes).optional(), challenges: optionalText(fieldLimit.challenges).optional(),
    technologies: labels.optional(), tags: labels.optional(), categories: categories.optional(),
  }).optional(),
}).refine(input => Boolean(input.sessionId) === (input.expectedRevision !== undefined) &&
  (!input.useSavedGithub || Boolean(input.sessionId) && !input.githubSelection));

const personalFields = {
  technicalDecisions: /^(?:decision\s*:\s*|I (?:chose|decided)\s+)/i,
  learningNotes: /^(?:learning\s*:\s*|I learned\s+)/i,
  challenges: /^(?:challenge\s*:\s*|I (?:struggled(?: with)?|had difficulty(?: with)?)\s+)/i,
} as const;
const timeSpent = /\b(?:spent|took|worked for|(?:finished|completed) in|(?:time|duration)\s*:)\s*(?:(?:about|roughly|approximately|around|almost)\s+)?(?:\d+[.,]?\d*|an?|one|two|three|four|five|six|seven|eight|nine|ten|half(?: an?)?)\s*(?:secs?|seconds?|mins?|minutes?|hrs?|hours?|days?|weeks?)\b(?:\s+on)?/gi;
const fieldLineage = z.object({ repositoryIds: z.array(z.string().regex(/^[1-9]\d{0,18}$/)).max(20),
  generationId: z.uuid().optional(), acceptedAt: z.string().optional(), model: z.string().optional(),
  evidenceIds: z.array(z.string()).optional(), edited: z.boolean().optional(), schemaVersion: z.number().optional() });
// Keep historical lineage, including its repository scopes, on every session update.
export const lineageSchema = z.partialRecord(z.enum([...fields, 'workFocus']), fieldLineage);
const receiptSchema = z.object({ projectId: id, sessionId: id.nullable(), sessionDate: calendarDate, revision: revision.nullable(),
  generationId: z.uuid(), model: z.string(), digests: z.partialRecord(field, z.object({ digest: z.string(), evidenceIds: z.array(z.string()) })),
  repositoryIds: z.array(z.string().regex(/^[1-9]\d{0,18}$/)).max(20) });
type Lineage = z.infer<typeof lineageSchema>;
type SessionWrite = Prisma.DevelopmentSessionUncheckedUpdateInput | Prisma.DevelopmentSessionUncheckedCreateInput;
export type Acceptance = { generated?: z.infer<typeof generatedFields>; declared?: z.infer<typeof repoIdsByField> };

const missingConsent = () => new HttpError(403, 'AI_PRIVATE_CONSENT_REQUIRED', 'Authorize this private repository for this use before generating.');
const stale = () => new HttpError(409, 'STALE_SESSION', 'The session changed. Open the latest version before generating again.');
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const digestValue = (value: string | string[]) => hash(Array.isArray(value) ? JSON.stringify(value) : value);
const consentKey = (projectId: bigint, repositoryId: bigint, use: AiPurpose) =>
  ({ ownerId, projectId, repositoryId, provider, purpose: use });

// Historical excerpts outside explicitly authorized flows must only use known public sources.
export const publicHistory: Prisma.DevelopmentSessionWhereInput = {
  project: { OR: [{ githubRepository: null }, { githubRepository: { isPrivate: false } }] },
  githubContexts: { none: { OR: [{ visibility: { not: 'public' } }, { repositoryId: null }] } },
};
export function publicRecord(lineage: Prisma.JsonValue) {
  if (lineage === null) return true;
  const parsed = lineageSchema.safeParse(lineage);
  return parsed.success && Object.values(parsed.data).every(item => item.repositoryIds.length === 0);
}
function currentText(text: string) {
  return sanitizedEvidence(text).replace(timeSpent, '').replace(/^[\s,.;:]+/, '').trim();
}

export function aiSignal(request: import('express').Request, response: import('express').Response) {
  const controller = new AbortController();
  const abort = () => { if (!response.writableEnded) controller.abort(); };
  request.once('aborted', abort);
  response.once('close', abort);
  return controller.signal;
}

export function ensureAiActive(signal: AbortSignal) {
  if (signal.aborted) throw new HttpError(504, 'AI_TIMEOUT', 'Generation was cancelled or took too long. Try again.');
}

export function createAi(database: Database, github: GithubContext, mock: MockAi, secret: string) {
  const { prisma } = database;
  const history = new Map<string, number>();

  async function admit<T>(key: string, callerSignal: AbortSignal, run: (signal: AbortSignal) => Promise<T>) {
    const now = Date.now();
    for (const [id, time] of history) if (now - time >= 600_000) history.delete(id);
    if (history.has(key)) throw new HttpError(409, 'AI_GENERATION_BUSY', 'This generation is already running or has finished.');
    if (history.size >= 300) throw new HttpError(429, 'AI_RATE_LIMITED', 'Generation limits were reached. Try again later.');
    history.set(key, now);
    const signal = AbortSignal.any([callerSignal, AbortSignal.timeout(12_000)]);
    ensureAiActive(signal);
    return run(signal);
  }
  async function associated(tx: Prisma.TransactionClient, projectId: bigint, repositoryId: bigint) {
    return Boolean(await tx.githubRepository.findFirst({ where: { projectId, repositoryId }, select: { projectId: true } }) ??
      await tx.sessionGithubContext.findFirst({ where: { repositoryId, sourceProjectId: projectId, session: { projectId } }, select: { id: true } }));
  }
  async function checkConsent(tx: Prisma.TransactionClient, projectId: bigint, repositories: bigint[], use: AiPurpose) {
    for (const repositoryId of repositories) {
      const grant = await tx.privateAiConsent.findUnique({
        where: { ownerId_projectId_repositoryId_provider_purpose: consentKey(projectId, repositoryId, use) },
      });
      if (grant?.revokedAt !== null || grant.disclosureVersion !== disclosureVersion || !await associated(tx, projectId, repositoryId)) {
        throw missingConsent();
      }
    }
  }
  async function consents(projectId: bigint) {
    const items = await prisma.privateAiConsent.findMany({ where: { projectId, ownerId }, orderBy: [{ repositoryId: 'asc' }, { purpose: 'asc' }] });
    return items.map(item => ({ repositoryId: String(item.repositoryId), purpose: item.purpose, provider: item.provider,
      disclosureVersion: item.disclosureVersion, grantedAt: item.grantedAt, revokedAt: item.revokedAt }));
  }
  async function grant(projectId: bigint, repositoryId: bigint, use: AiPurpose) {
    return prisma.$transaction(async tx => {
      await lockProjects(tx, database.schema, [projectId]);
      if (!await associated(tx, projectId, repositoryId)) throw missingConsent();
      const key = consentKey(projectId, repositoryId, use);
      const where = { ownerId_projectId_repositoryId_provider_purpose: key };
      const current = await tx.privateAiConsent.findUnique({ where });
      const item = current?.revokedAt === null && current.disclosureVersion === disclosureVersion ? current :
        await tx.privateAiConsent.upsert({ where, create: { ...key, disclosureVersion },
          update: { grantedAt: new Date(), revokedAt: null, disclosureVersion, revision: { increment: 1 } } });
      return { repositoryId: String(item.repositoryId), purpose: item.purpose, provider: item.provider,
        disclosureVersion: item.disclosureVersion, grantedAt: item.grantedAt, revokedAt: item.revokedAt };
    });
  }
  async function revoke(projectId: bigint, repositoryId: bigint, use: AiPurpose) {
    await prisma.$transaction(async tx => {
      await lockProjects(tx, database.schema, [projectId]);
      await tx.privateAiConsent.updateMany({ where: { ...consentKey(projectId, repositoryId, use), revokedAt: null },
        data: { revokedAt: new Date(), revision: { increment: 1 } } });
    });
  }

  async function proposals(input: z.infer<typeof proposalBody>, callerSignal: AbortSignal) {
    return admit(input.requestId, callerSignal, signal => prisma.$transaction(async tx => {
      sessionDateForWrite(input.sessionDate);
      await lockProjects(tx, database.schema, [input.projectId]);
      const project = await tx.project.findUnique({ where: { id: input.projectId }, select: {
        name: true, description: true, status: true, technologies: true,
        githubRepository: { select: { isPrivate: true, repositoryId: true } },
      } });
      if (!project) throw new HttpError(404, 'NOT_FOUND', 'Project not found.');
      const saved = input.sessionId ? await tx.developmentSession.findUnique({ where: { id: input.sessionId },
        include: { githubContexts: { select: { repositoryId: true, visibility: true } } } }) : null;
      if (input.sessionId && (!saved || saved.revision !== input.expectedRevision)) throw stale();
      const git = await github.localEvidence(tx, input.projectId, input.githubSelection, input.useSavedGithub ? input.sessionId : undefined);
      const repositoryIds = [...new Set([...(input.privateSourceRepoIds ?? []), ...git.privateIds])];
      await checkConsent(tx, input.projectId, repositoryIds, 'sessionDocumentation');

      const warnings = new Set<string>();
      if (git.missing) warnings.add('Some selected commits have no available local summary. Refresh the GitHub selection or add work notes.');
      if (git.commits.length > 4) warnings.add('The proposal summarizes up to four selected commit messages.');
      const notes = sanitizedEvidence(input.notes ?? '').split('\n').slice(0, 30).map(currentText).filter(Boolean);
      const work: Evidence[] = [];
      const current: Partial<Record<typeof textFields[number], Evidence>> = {};
      for (const line of notes) {
        const cue = (Object.keys(personalFields) as (keyof typeof personalFields)[]).find(key => personalFields[key].test(line));
        if (cue) {
          const value = line.replace(personalFields[cue], '').trim();
          if (value) current[cue] = { id: 'note-1', text: [current[cue]?.text, value].filter(Boolean).join('\n') };
        } else {
          work.push({ id: 'note-1', text: line });
        }
      }

      const oldLineage = lineageSchema.safeParse(saved?.generatedFields);
      const savedPrivate = saved?.githubContexts.filter(item => item.visibility !== 'public' || item.repositoryId === null) ?? [];
      const currentPrivate = project.githubRepository && project.githubRepository.isPrivate !== false ? [project.githubRepository.repositoryId] : [];
      function canUseCurrent(key: ProposalField, retained: boolean) {
        if (!retained) return true;
        const scopes = [...savedPrivate.map(item => item.repositoryId), ...currentPrivate,
          ...(oldLineage.success ? oldLineage.data[key]?.repositoryIds.map(BigInt) ?? [] : [])];
        if (saved?.projectId === input.projectId && scopes.every(repo => repo !== null && repositoryIds.includes(repo)) &&
          (!saved.generatedFields || oldLineage.success)) return true;
        warnings.add('Some saved field values were excluded because their source scope could not be verified for this request.');
        return false;
      }
      for (const key of textFields) {
        const storedValue = saved?.[key === 'challenges' ? 'challengesNotes' : key];
        const value = input.currentValues?.[key];
        if (!value || !canUseCurrent(key, storedValue?.trim() === value)) continue;
        const text = currentText(value);
        if (text && !current[key]) current[key] = { id: 'current-' + key, text };
      }

      if (!notes.length && !Object.keys(current).length && !git.commits.length && !git.branch) {
        throw new HttpError(400, 'AI_INPUT_EMPTY', 'Add a concrete work note, enter session details, or select documented GitHub commits.');
      }
      const recent = await tx.developmentSession.findMany({
        where: { ...publicHistory, projectId: input.projectId, status: 'final', id: { not: saved?.id },
          sessionDate: { lte: sessionDateForWrite(input.sessionDate) } },
        orderBy: [{ sessionDate: 'desc' }, { id: 'desc' }], take: 12, select: {
          id: true, title: true, workSummary: true, learningNotes: true, challengesNotes: true,
          difficulties: true, generatedFields: true, technologies: true, tags: true, categories: true,
        },
      });
      const eligible = recent.filter(row => publicRecord(row.generatedFields));
      function example(select: (row: typeof eligible[number]) => string | null) {
        for (const row of eligible) {
          const text = excerpt(select(row) ?? '', 160);
          if (text) return { id: 'session-' + row.id, text };
        }
      }
      const metadata = { technologies: input.currentValues?.technologies, tags: input.currentValues?.tags,
        categories: input.currentValues?.categories };
      const metadataEvidence = metadataFields.filter(key => !input.omitMetadataEvidence?.includes(key))
        .flatMap(key => (metadata[key] ?? []).flatMap(label => {
          const retained = saved?.[key].some(previous => previous.normalize('NFC').toLowerCase() === label.toLowerCase()) ?? false;
          const text = canUseCurrent(key, retained) ? currentText(label) : '';
          return text ? [{ id: 'current-' + key, text }] : [];
        }));
      const recentMetadata = eligible.map(row => ({ id: 'session-' + row.id,
        text: excerpt([row.title, row.workSummary, row.learningNotes, row.challengesNotes || row.difficulties].filter(Boolean).join(' '), 600),
        technologies: row.technologies, tags: row.tags, categories: row.categories }));
      const context = { project: { name: project.name, description: project.description, status: project.status, technologies: project.technologies },
        current, commits: git.commits, branch: git.branch, work, metadata, metadataEvidence, recent: recentMetadata, history: {
          work: example(row => row.workSummary || row.title), learning: example(row => row.learningNotes),
          challenge: example(row => row.challengesNotes || row.difficulties),
        }, target: input.field, variant: input.variant };
      ensureAiActive(signal);
      const selected = mock.propose(context);
      const allowedIds = new Set([{ id: 'project' }, ...Object.values(current), ...work, ...git.commits, git.branch, ...metadataEvidence,
        ...recentMetadata, ...Object.values(context.history)]
        .flatMap(item => item ? [item.id] : []));
      const digests: Partial<Record<ProposalField, { digest: string; evidenceIds: string[] }>> = {};
      for (const [key, value] of Object.entries(selected) as [ProposalField, Proposal | null][]) {
        if (!value) continue;
        const valid = key in metadataSchemas
          ? 'items' in value && value.items.length > 0 && metadataSchemas[key as keyof typeof metadataSchemas].safeParse(value.items).success
          : 'text' in value && requiredText(fieldLimit[key as keyof typeof fieldLimit]).safeParse(value.text).success;
        if (!valid || value.evidenceIds.some(id => !allowedIds.has(id))) {
          throw new HttpError(502, 'AI_INVALID_RESPONSE', 'The proposal did not match the requested evidence and fields.');
        }
        digests[key] = { digest: digestValue('items' in value ? value.items : value.text), evidenceIds: value.evidenceIds };
      }
      const receipt = issueReceipt(secret, 'ai-proposal', { projectId: String(input.projectId), sessionId: saved?.id.toString() ?? null,
        sessionDate: input.sessionDate, revision: saved?.revision ?? null, generationId: input.requestId, model: mockModel,
        digests, repositoryIds: repositoryIds.map(String) }, 15 * 60_000);
      return { requestId: input.requestId, baseRevision: saved?.revision ?? null, inputFingerprint: hash(JSON.stringify(context)),
        proposals: selected, receipt, contextWarnings: [...warnings] };
    }));
  }
  async function applyProvenance(tx: Prisma.TransactionClient, current: DevelopmentSession | null, projectId: bigint,
    sessionDate: Date, data: SessionWrite, acceptance: Acceptance) {
    const parsed = lineageSchema.safeParse(current?.generatedFields);
    const updated: Lineage = parsed.success ? { ...parsed.data } : {};
    const approvals = new Map<ProposalField, { generation: z.infer<typeof receiptSchema>; edited: boolean }[]>();
    const repositories = new Set<string>();
    const submitted = acceptance.generated;
    for (const batch of submitted ? [submitted, ...(submitted.additional ?? [])] : []) {
      const generation = readReceipt(secret, 'ai-proposal', batch.receipt, receiptSchema);
      if (generation.projectId !== projectId || generation.sessionId !== (current?.id ?? null) ||
          generation.revision !== (current?.revision ?? null) || generation.sessionDate !== sessionDate.toISOString().slice(0, 10)) throw stale();
      if (generation.model === mockModel) for (const id of generation.repositoryIds) repositories.add(id);
      const edited = batch.editedKeys ?? [];
      const keys = [...batch.keys, ...edited];
      if (new Set(keys).size !== keys.length) {
        throw new HttpError(400, 'INVALID_INPUT', 'A field cannot have two proposal acceptance modes.');
      }
      for (const key of keys) {
        const prior = approvals.get(key) ?? [];
        const isEdited = edited.includes(key);
        if (prior.length && (!(key in metadataSchemas) || !isEdited || !prior[0].edited ||
            prior.some(item => item.generation.generationId === generation.generationId))) {
          throw new HttpError(400, 'INVALID_INPUT', 'Only merged metadata can be approved from multiple proposals.');
        }
        approvals.set(key, [...prior, { generation, edited: isEdited }]);
      }
    }
    await checkConsent(tx, projectId, [...repositories].map(BigInt), 'sessionDocumentation');
    for (const key of fields) {
      const storedKey = key === 'challenges' ? 'challengesNotes' : key;
      const value = data[storedKey];
      const content = typeof value === 'string' || Array.isArray(value) ? value : undefined;
      const previous = updated[key];
      const declared = acceptance.declared?.[key] ?? [];
      for (const repositoryId of declared) if (!await associated(tx, projectId, repositoryId)) throw missingConsent();
      const approved = approvals.get(key);
      if (approved) {
        if (!content?.length || approved.some(({ generation, edited }) => {
          const proposal = generation.digests[key];
          return !proposal || (!edited && digestValue(content) !== proposal.digest);
        })) {
          throw new HttpError(400, 'INVALID_INPUT', 'The approved field does not match its proposal.');
        }
        const priorValue = current?.[storedKey];
        const retainsMetadata = Array.isArray(content) && Array.isArray(priorValue) && content.some(label =>
          priorValue.some(prior => prior.normalize('NFC').toLowerCase() === label.toLowerCase()));
        const scopes = [...new Set([...approved.flatMap(({ generation }) => generation.repositoryIds),
          ...declared.map(String), ...(retainsMetadata ? previous?.repositoryIds ?? [] : [])])];
        const latest = approved[approved.length - 1];
        const evidenceIds = [...new Set(approved.flatMap(({ generation }) => generation.digests[key]?.evidenceIds ?? []))];
        updated[key] = { generationId: latest.generation.generationId, model: latest.generation.model, evidenceIds,
          acceptedAt: new Date().toISOString(), edited: latest.edited, schemaVersion: 1,
          repositoryIds: scopes };
      } else if (value === null || content?.length === 0) delete updated[key];
      else if (declared.length || (content && updated[key])) {
        const edited = Boolean(previous?.edited || (previous?.generationId && content &&
          JSON.stringify(content) !== JSON.stringify(current?.[storedKey])));
        updated[key] = { ...previous, edited,
          repositoryIds: [...new Set([...(previous?.repositoryIds ?? []), ...declared.map(String)])] };
      }
      if ((updated[key]?.repositoryIds.length ?? 0) > 20) {
        throw new HttpError(400, 'INVALID_INPUT', 'A field can retain up to 20 private repository sources.');
      }
    }
    return Object.keys(updated).length ? updated as Prisma.InputJsonValue : Prisma.DbNull;
  }

  return { configured: true as const, admit, checkConsent, mock, consents, grant, revoke, proposals, applyProvenance };
}

export type Ai = ReturnType<typeof createAi>;
