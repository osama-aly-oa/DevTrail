import pg from 'pg';
import { createHash } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.ts';
import type { DevelopmentSession, Project } from '../generated/prisma/client.ts';
import type { Database } from '../database.ts';
import { dateForDatabase } from './date.ts';
import { HttpError } from '../middleware/error-handler.ts';
import { containsText } from '../validation.ts';
import type { GithubContext } from '../integrations/github-context.ts';
import type { Acceptance, Ai } from './ai.ts';

export interface Page {
  offset: number;
  limit: number;
}

interface SessionFilters extends Page {
  projectId?: bigint;
  from?: string;
  to?: string;
  q?: string;
  status?: string;
  technology?: string;
  category?: string;
  tag?: string;
  sort?: 'newest' | 'oldest';
}

export function pageResult<T, U>(rows: T[], { offset, limit }: Page, toDto: (row: T) => U) {
  return { data: rows.slice(0, limit).map(toDto), pagination: { offset, limit, hasMore: rows.length > limit } };
}

export function projectDto(row: Project) {
  return { ...row, id: row.id.toString(), createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}

export function sessionDto(row: DevelopmentSession) {
  const { clientRequestId: _requestId, createRequestDigest: _digest, workFocus: _legacyFocus, challengesNotes, generatedFields, ...fields } = row;
  const lineage = generatedFields && typeof generatedFields === 'object' && !Array.isArray(generatedFields)
    ? Object.fromEntries(Object.entries(generatedFields).filter(([key]) => key !== 'workFocus')) : undefined;
  return {
    ...fields,
    challenges: challengesNotes,
    ...(lineage && Object.keys(lineage).length ? { generatedFields: lineage } : {}),
    id: row.id.toString(),
    projectId: row.projectId.toString(),
    sessionDate: row.sessionDate.toISOString().slice(0, 10),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function lockProjects(transaction: Prisma.TransactionClient, schema: string, projectIds: bigint[]) {
  const ordered = [...new Set(projectIds)].sort((left, right) => left < right ? -1 : left === right ? 0 : 1);
  const table = Prisma.raw(pg.escapeIdentifier(schema) + '."project"');
  const locked = await transaction.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM ${table} WHERE id IN (${Prisma.join(ordered)}) ORDER BY id FOR UPDATE
  `;
  if (locked.length !== ordered.length) throw new HttpError(404, 'NOT_FOUND', 'Project not found.');
}

export function createProjectRepository(database: Database) {
  const { prisma } = database;
  return {
    async list(page: Page & { q?: string; status?: string }) {
      const query = page.q && containsText(page.q);
      const rows = await prisma.project.findMany({
        where: {
          status: page.status,
          OR: query ? [{ name: query }, { description: query }] : undefined,
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: page.offset, take: page.limit + 1,
      });
      return pageResult(rows, page, projectDto);
    },
    get: (id: bigint) => prisma.project.findUniqueOrThrow({ where: { id } }),
    create: (data: Prisma.ProjectCreateInput) => prisma.project.create({ data }),
    update: (id: bigint, data: Prisma.ProjectUpdateInput) => prisma.$transaction(async tx => {
      await lockProjects(tx, database.schema, [id]);
      const current = await tx.project.findUniqueOrThrow({ where: { id }, select: { status: true } });
      if (!['active', 'on_hold', 'completed'].includes(String(data.status ?? current.status))) {
        throw new HttpError(400, 'INVALID_INPUT', 'Choose Active, On hold, or Completed before saving.');
      }
      return tx.project.update({ where: { id }, data });
    }),
    delete: (id: bigint) => prisma.project.delete({ where: { id } }),
  };
}

async function labelVariants(
  database: Database, column: 'technologies' | 'tags', label: string | undefined,
) {
  if (label === undefined) return undefined;
  const schema = pg.escapeIdentifier(database.schema);
  const { rows } = await database.pool.query<{ label: string }>(
    `SELECT DISTINCT label FROM ${schema}.development_session, unnest(${column}) AS labels(label)
      WHERE lower(label) = lower($1)`,
    [label.normalize('NFC')],
  );
  return { hasSome: rows.map(row => row.label) };
}

export function createDevelopmentSessionRepository(database: Database, githubContext: GithubContext, ai: Ai) {
  const { prisma } = database;
  function validateFinal(status: unknown, title: unknown, workSummary: unknown) {
    if (status === 'final' && (!title || !workSummary)) {
      throw new HttpError(400, 'INVALID_INPUT', 'A finalized session requires a title and work summary.');
    }
  }
  async function writeSession<T>(id: bigint, projectId: bigint | undefined, expectedRevision: number | undefined,
    write: (tx: Prisma.TransactionClient, current: DevelopmentSession) => Promise<T>) {
    return prisma.$transaction(async tx => {
      const initial = await tx.developmentSession.findUniqueOrThrow({ where: { id }, select: { projectId: true } });
      await lockProjects(tx, database.schema, [initial.projectId, projectId ?? initial.projectId]);
      const current = await tx.developmentSession.findUniqueOrThrow({ where: { id } });
      if (current.projectId !== initial.projectId || (expectedRevision !== undefined && current.revision !== expectedRevision)) {
        throw new HttpError(409, 'STALE_SESSION', 'The session changed. Open the latest version and try again.');
      }
      return write(tx, current);
    });
  }
  return {
    async list(filters: SessionFilters) {
      const query = filters.q && containsText(filters.q);
      const direction = filters.sort === 'oldest' ? 'asc' : 'desc';
      const [technologies, tags] = await Promise.all([
        labelVariants(database, 'technologies', filters.technology),
        labelVariants(database, 'tags', filters.tag),
      ]);
      const rows = await prisma.developmentSession.findMany({
        where: {
          projectId: filters.projectId,
          status: filters.status,
          technologies,
          tags,
          categories: filters.category ? { has: filters.category } : undefined,
          OR: query ? [
            { title: query }, { workSummary: query }, { learningNotes: query },
            { difficulties: query }, { solutions: query }, { nextSteps: query },
            { technicalDecisions: query }, { challengesNotes: query },
          ] : undefined,
          sessionDate: {
            gte: filters.from && dateForDatabase(filters.from),
            lte: filters.to && dateForDatabase(filters.to),
          },
        },
        orderBy: [{ sessionDate: direction }, { createdAt: direction }, { id: direction }],
        skip: filters.offset,
        take: filters.limit + 1,
      });
      return pageResult(rows, filters, sessionDto);
    },
    get: (id: bigint) => prisma.developmentSession.findUniqueOrThrow({ where: { id },
      include: { githubContexts: { orderBy: { id: 'desc' }, include: { commits: { orderBy: { position: 'asc' } } } } } }),
    async create(data: Prisma.DevelopmentSessionUncheckedCreateInput & { sessionDate: Date },
      selection?: Parameters<GithubContext['prepare']>[1], acceptance: Acceptance = {}) {
      validateFinal(data.status, data.title, data.workSummary);
      const clientRequestId = data.clientRequestId;
      const createRequestDigest = clientRequestId && createHash('sha256')
        .update(JSON.stringify([data, selection, acceptance], (_, value: unknown) => typeof value === 'bigint' ? value.toString() : value))
        .digest('hex');
      const replay = (session: DevelopmentSession) => {
        if (session.createRequestDigest !== createRequestDigest) {
          throw new HttpError(409, 'REQUEST_REUSED', 'This request ID has already been used.');
        }
        return { session, replayed: true };
      };
      try {
        const existing = clientRequestId && await prisma.developmentSession.findUnique({ where: { clientRequestId } });
        if (existing) return replay(existing);
        const scope = await githubContext.prepare(BigInt(data.projectId), selection);
        return await prisma.$transaction(async tx => {
          const existing = clientRequestId && await tx.developmentSession.findUnique({ where: { clientRequestId } });
          if (existing) return replay(existing);
          await lockProjects(tx, database.schema, [BigInt(data.projectId)]);
          const generatedFields = acceptance.generated || acceptance.declared
            ? await ai.applyProvenance(tx, null, BigInt(data.projectId), data.sessionDate, data, acceptance) : undefined;
          const session = await tx.developmentSession.create({ data: { ...data, createRequestDigest, generatedFields } });
          await githubContext.save(tx, session.id, session.projectId, scope);
          return { session, replayed: false };
        });
      } catch (error) {
        if (clientRequestId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const existing = await prisma.developmentSession.findUnique({ where: { clientRequestId } });
          if (existing) return replay(existing);
        }
        throw error;
      }
    },
    async update(id: bigint, data: Prisma.DevelopmentSessionUncheckedUpdateInput, expectedRevision?: number,
      selection?: Parameters<GithubContext['prepare']>[1], acceptance: Acceptance = {}) {
      const projectId = typeof data.projectId === 'bigint' ? data.projectId : undefined;
      if ((selection !== undefined || acceptance.generated) && expectedRevision === undefined) {
        throw new HttpError(400, 'INVALID_INPUT', 'The current session revision is required for this change.');
      }
      const target = selection ? (projectId ?? (await prisma.developmentSession.findUniqueOrThrow({
        where: { id }, select: { projectId: true },
      })).projectId) : undefined;
      const scope = target !== undefined ? await githubContext.prepare(target, selection) : selection === null ? null : undefined;
      return writeSession(id, projectId, expectedRevision, async (tx, current) => {
        validateFinal(data.status ?? current.status, data.title === undefined ? current.title : data.title,
          data.workSummary ?? current.workSummary);
        if (projectId !== undefined && current.projectId !== projectId) {
          await tx.githubSessionLink.deleteMany({ where: { sessionId: id } });
        }
        const generatedFields = current.generatedFields || acceptance.generated || acceptance.declared
          ? await ai.applyProvenance(tx, current, projectId ?? current.projectId,
            data.sessionDate instanceof Date ? data.sessionDate : current.sessionDate, data, acceptance) : undefined;
        const session = await tx.developmentSession.update({ where: { id }, data: { ...data, generatedFields, revision: { increment: 1 } } });
        await githubContext.save(tx, id, session.projectId, scope);
        return session;
      });
    },
    delete: (id: bigint) => writeSession(id, undefined, undefined, tx => tx.developmentSession.delete({ where: { id } })),
  };
}

export async function domainOperation<T>(operation: () => PromiseLike<T>, resource: string, action: 'read' | 'write' | 'delete') {
  try {
    return await operation();
  } catch (error) {
    const known = error instanceof Prisma.PrismaClientKnownRequestError ? error : undefined;
    const adapter = (known?.meta?.driverAdapterError ?? error) as {
      name?: unknown;
      cause?: { originalCode?: unknown; constraint?: { index?: unknown } };
    } | undefined;
    const adapterCause = adapter?.name === 'DriverAdapterError' ? adapter.cause : undefined;
    if (adapterCause?.originalCode === '23514') {
      throw new HttpError(400, 'CONSTRAINT_VIOLATION', 'The data does not satisfy a database constraint.');
    }
    if (!known) throw error;
    const label = resource === 'session' ? 'Development session' : resource[0].toUpperCase() + resource.slice(1);
    if (known.code === 'P2034') throw new HttpError(409, 'CONCURRENT_UPDATE', 'The record changed during this request. Retry the update.');
    if (['P2025', 'P2018'].includes(known.code)) {
      throw new HttpError(404, 'NOT_FOUND', label + ' not found.');
    }
    if (known.code === 'P2002' && action === 'write') {
      if (resource === 'project') throw new HttpError(409, 'PROJECT_NAME_TAKEN', 'A project already uses that name.');
    }
    if (known.code === 'P2003') {
      if (action === 'write' && resource !== 'project') throw new HttpError(404, 'NOT_FOUND', 'Project not found.');
      if (resource === 'project' && action === 'delete') {
        const constraint = adapterCause?.constraint?.index;
        if (constraint === 'milestone_projectId_fkey' || constraint === 'challenge_projectId_fkey') {
          throw new HttpError(409, 'PROJECT_HAS_GROWTH_RECORDS', 'This project has associated milestones or historical challenges.');
        }
        if (constraint && constraint !== 'development_session_projectId_fkey') {
          throw new HttpError(409, 'PROJECT_HAS_HISTORY', 'This project has associated historical records.');
        }
        throw new HttpError(409, 'PROJECT_HAS_SESSIONS', 'A project with development sessions cannot be deleted.');
      }
    }
    if (['P2000', 'P2003', 'P2004', 'P2011'].includes(known.code)) {
      throw new HttpError(400, 'CONSTRAINT_VIOLATION', 'The data does not satisfy a database constraint.');
    }
    throw error;
  }
}
