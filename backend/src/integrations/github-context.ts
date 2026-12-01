import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Database } from '../database.ts';
import type { Prisma, SessionGithubContext, SessionGithubCommit } from '../generated/prisma/client.ts';
import { lockProjects } from '../domain/repositories.ts';
import { HttpError } from '../middleware/error-handler.ts';
import { id } from '../validation.ts';
import { branchName, GithubRateLimitError, sha } from './github-api.ts';
import type { GithubClient } from './github-api.ts';
import { issueReceipt, readReceipt } from './receipt.ts';

const counter = z.number().int().min(0).max(2_147_483_647);
const page = z.enum(['1', '2', '3']).transform(Number).default(1);
export const branchQuery = z.strictObject({ page });
export const commitQuery = z.strictObject({ branch: branchName, page, scopeToken: z.string().max(15_000).optional() });
export const branchBody = z.strictObject({ name: branchName, startBranch: branchName.optional(),
  repositoryId: id, expectedBindingRevision: counter });
export const githubSelection = z.strictObject({ scopeToken: z.string().max(15_000), commitShas: z.array(sha).max(20)
  .refine(values => new Set(values).size === values.length) }).nullable();
const scopeSchema = z.object({ projectId: id, repositoryId: id, bindingRevision: counter,
  branch: branchName, headSha: sha, throughPage: counter.max(3), seen: z.array(sha).max(90) });
const stale = () => new HttpError(409, 'STALE_GITHUB_SCOPE', 'The GitHub selection changed. Refresh it and try again.');
const lifetime = 15 * 60_000;
const ownerId = 1;

export function contextDto({ id, sessionId: _session, sourceProjectId: _project, repositoryId, commits, ...context }:
  SessionGithubContext & { commits: SessionGithubCommit[] }) {
  return { ...context, id: String(id), repositoryId: repositoryId?.toString() ?? null,
    commits: commits.map(({ contextId: _context, ...commit }) => commit) };
}

export function createGithubContext(database: Database, client: GithubClient, secret: string) {
  const { prisma } = database;
  async function verifiedRepository(projectId: bigint, signal: AbortSignal) {
    const binding = await prisma.githubRepository.findUnique({ where: { projectId } });
    if (!binding) throw new HttpError(404, 'GITHUB_NOT_CONNECTED', 'Connect a GitHub repository first.');
    if (!binding.repositoryId) throw new HttpError(409, 'STALE_GITHUB_SCOPE', 'Reconnect this legacy repository to verify its identity.');
    const repo = await client.metadata(binding.repositoryId, signal);
    if (repo.repositoryId !== binding.repositoryId) throw stale();
    return { ...repo, projectId, bindingRevision: binding.bindingRevision };
  }

  function parseScope(token: string) {
    return readReceipt(secret, 'github-discovery', token, scopeSchema);
  }
  function verifyScope(scope: z.infer<typeof scopeSchema>, repo: Awaited<ReturnType<typeof verifiedRepository>>) {
    if (repo.projectId !== scope.projectId || repo.repositoryId !== scope.repositoryId || repo.bindingRevision !== scope.bindingRevision) throw stale();
  }
  async function prepare(projectId: bigint, input: z.infer<typeof githubSelection> | undefined, signal = AbortSignal.timeout(12_000)) {
    if (!input) return input;
    const scope = parseScope(input.scopeToken);
    if (scope.projectId !== projectId || input.commitShas.some(value => !scope.seen.includes(value))) throw stale();
    const repo = await verifiedRepository(projectId, signal);
    verifyScope(scope, repo);
    const commits = new Map<string, Awaited<ReturnType<GithubClient['branchCommits']>>['items'][number]>();
    for (let current = 1; current <= scope.throughPage && commits.size < input.commitShas.length; current++) {
      const result = await client.branchCommits(repo, scope.headSha, current, signal);
      for (const item of result.items) if (input.commitShas.includes(item.sha)) commits.set(item.sha, item);
    }
    if (commits.size !== input.commitShas.length) throw stale();
    return { repo, scope, commits: [...commits.values()] };
  }
  async function save(tx: Prisma.TransactionClient, sessionId: bigint, projectId: bigint, selection: Awaited<ReturnType<typeof prepare>>) {
    if (selection === undefined) return;
    const current = await tx.sessionGithubContext.findFirst({ where: { sessionId, archivedAt: null } });
    if (selection) {
      const binding = await tx.githubRepository.findUnique({ where: { projectId } });
      if (binding?.repositoryId !== selection.repo.repositoryId || binding.bindingRevision !== selection.repo.bindingRevision) throw stale();
      if (current?.sourceProjectId === projectId && current.repositoryId === binding.repositoryId && current.branch === selection.scope.branch) {
        await tx.sessionGithubCommit.deleteMany({ where: { contextId: current.id } });
        await tx.sessionGithubContext.update({ where: { id: current.id }, data: { headSha: selection.scope.headSha,
          commits: { create: selection.commits.map((item, position) => ({ ...item, position })) } } });
        return;
      }
    }
    if (current) await tx.sessionGithubContext.update({ where: { id: current.id }, data: { archivedAt: new Date() } });
    if (selection) await tx.sessionGithubContext.create({ data: { sessionId, sourceProjectId: projectId,
      repositoryId: selection.repo.repositoryId, owner: selection.repo.owner, name: selection.repo.name,
      visibility: selection.repo.isPrivate ? 'private' : 'public', branch: selection.scope.branch, headSha: selection.scope.headSha,
      commits: { create: selection.commits.map((item, position) => ({ ...item, position })) } } });
  }
  async function discover(projectId: bigint, query: z.infer<typeof commitQuery>) {
    const signal = AbortSignal.timeout(12_000);
    const repo = await verifiedRepository(projectId, signal);
    const previous = query.scopeToken ? parseScope(query.scopeToken) : null;
    if (previous) verifyScope(previous, repo);
    if ((!previous && query.page !== 1) || (previous && (previous.branch !== query.branch || query.page > previous.throughPage + 1))) throw stale();
    const headSha = previous?.headSha ?? await client.head(repo, query.branch, signal);
    const result = await client.branchCommits(repo, headSha, query.page, signal);
    const documented = await prisma.sessionGithubCommit.findMany({
      where: { sha: { in: result.items.map(item => item.sha) },
        context: { session: { projectId, status: 'final' }, OR: [{ repositoryId: repo.repositoryId },
          { repositoryId: null, owner: { equals: repo.owner, mode: 'insensitive' }, name: { equals: repo.name, mode: 'insensitive' } }] } },
      select: { sha: true, context: { select: { repositoryId: true } } },
    });
    const excluded = new Set(documented.filter(item => item.context.repositoryId !== null).map(item => item.sha));
    const unknown = new Set(documented.filter(item => item.context.repositoryId === null).map(item => item.sha));
    const scopeToken = issueReceipt(secret, 'github-discovery', { projectId: String(projectId),
      repositoryId: String(repo.repositoryId), bindingRevision: repo.bindingRevision, branch: query.branch, headSha,
      throughPage: Math.max(query.page, previous?.throughPage ?? 0), seen: [...new Set([...(previous?.seen ?? []), ...result.items.map(item => item.sha)])] }, lifetime);
    return { repositoryId: String(repo.repositoryId), bindingRevision: repo.bindingRevision, branch: query.branch,
      headSha, scopeToken, page: query.page, hasMore: result.hasMore && query.page < 3, truncated: result.hasMore && query.page === 3,
      commits: result.items.map(item => ({ ...item, suggested: !excluded.has(item.sha), unverifiedHistory: unknown.has(item.sha) })) };
  }
  async function listBranches(projectId: bigint, page: number) {
    const signal = AbortSignal.timeout(12_000);
    const repo = await verifiedRepository(projectId, signal);
    const result = await client.branches(repo, page, signal);
    return { repositoryId: String(repo.repositoryId), bindingRevision: repo.bindingRevision, defaultBranch: repo.defaultBranch,
      branches: result.items, page, hasMore: result.hasMore && page < 3, truncated: result.hasMore && page === 3 };
  }
  async function createBranch(projectId: bigint, key: string, input: z.infer<typeof branchBody>) {
    const where = { ownerId_idempotencyKey: { ownerId, idempotencyKey: key } };
    const repo = await verifiedRepository(projectId, AbortSignal.timeout(5000));
    if (repo.repositoryId !== input.repositoryId || repo.bindingRevision !== input.expectedBindingRevision) throw stale();
    const requestDigest = createHash('sha256').update(JSON.stringify([String(projectId), String(repo.repositoryId),
      input.name, input.startBranch ?? null])).digest('hex');
    const existing = await prisma.branchCreationReceipt.findUnique({ where });
    const lookup = async () => client.head(repo, input.name, AbortSignal.timeout(5000)).catch((error: unknown) => {
      if (error instanceof HttpError && error.status === 404) return null;
      throw error;
    });
    if (existing) {
      if (existing.requestDigest !== requestDigest) throw new HttpError(409, 'REQUEST_REUSED', 'Use a new request ID for a different branch.');
      if (existing.status === 'confirmed') return { status: 200, name: input.name, headSha: existing.startSha, created: true };
      if (existing.status === 'failed') throw new HttpError(409, 'GITHUB_BRANCH_EXISTS', 'This branch request was rejected.');
      const found = await lookup();
      if (found === existing.startSha) return { status: 200, name: input.name, headSha: found, created: false, outcome: 'observed' };
      if (found) throw new HttpError(409, 'GITHUB_BRANCH_EXISTS', 'The branch already exists at a different commit.');
      throw new HttpError(503, 'GITHUB_CREATE_UNCERTAIN', 'GitHub has not confirmed this branch request.');
    }
    if (await lookup()) throw new HttpError(409, 'GITHUB_BRANCH_EXISTS', 'The branch already exists.');
    const start = input.startBranch ?? repo.defaultBranch;
    if (!branchName.safeParse(start).success) throw new HttpError(409, 'GITHUB_EMPTY_REPOSITORY', 'Choose a repository with an existing starting branch.');
    const startSha = await client.head(repo, start, AbortSignal.timeout(5000));
    await prisma.$transaction(async tx => {
      await lockProjects(tx, database.schema, [projectId]);
      const binding = await tx.githubRepository.findUnique({ where: { projectId } });
      if (binding?.repositoryId !== repo.repositoryId || binding.bindingRevision !== repo.bindingRevision) throw stale();
      const reserved = await tx.branchCreationReceipt.createMany({ skipDuplicates: true, data: [{ ownerId, idempotencyKey: key, requestDigest,
        projectId, repositoryId: repo.repositoryId, ref: 'refs/heads/' + input.name, startSha, status: 'reserved' }] });
      if (!reserved.count) throw new HttpError(409, 'REQUEST_REUSED', 'A matching branch request is already running.');
    });
    try {
      await client.createBranch(repo, input.name, startSha, AbortSignal.timeout(8000));
    } catch (error) {
      const known = error instanceof HttpError && (error.status === 403 || error instanceof GithubRateLimitError);
      await prisma.branchCreationReceipt.update({ where, data: { status: known ? 'failed' : 'uncertain' } });
      if (known) throw error;
      const found = await lookup().catch(() => null);
      if (found === startSha) return { status: 200, name: input.name, headSha: found, created: false, outcome: 'observed' };
      if (found) throw new HttpError(409, 'GITHUB_BRANCH_EXISTS', 'The branch already exists at a different commit.');
      throw new HttpError(503, 'GITHUB_CREATE_UNCERTAIN', 'GitHub did not confirm the branch request. Check again before retrying.');
    }
    await prisma.branchCreationReceipt.update({ where, data: { status: 'confirmed' } });
    const expired = await prisma.branchCreationReceipt.findMany({ where: { status: { in: ['confirmed', 'failed'] },
      updatedAt: { lt: new Date(Date.now() - 7 * 86_400_000) } }, select: { idempotencyKey: true }, take: 20 });
    if (expired.length) await prisma.branchCreationReceipt.deleteMany({ where: { ownerId, idempotencyKey: { in: expired.map(item => item.idempotencyKey) } } });
    return { status: 201, name: input.name, headSha: startSha, created: true };
  }
  return { prepare, save, discover, listBranches, createBranch };
}

export type GithubContext = ReturnType<typeof createGithubContext>;
