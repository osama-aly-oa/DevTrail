import { api } from '../../app/api';
import type { Resource } from '../../shared/api';

export async function getIntegrationStatus(signal: AbortSignal) {
  return (await api<Resource<{
    github: { authenticated: boolean; branchWritesConfigured: boolean };
    ai: { configured: boolean };
  }>>({ url: '/integrations/status', signal })).data;
}

export interface GitHubActivity {
  id: string;
  projectId: string;
  kind: 'commit' | 'pull_request';
  externalId: string;
  title: string;
  url: string;
  author: string | null;
  occurredAt: string;
  details: string | null;
}
export interface GitHubRepository {
  projectId: string;
  repositoryId: string | null;
  bindingRevision: number;
  owner: string;
  name: string;
  defaultBranch: string | null;
  description: string | null;
  isPrivate: boolean | null;
  lastSyncAt: string | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'partial' | 'failed';
  syncMessage: string | null;
  url: string;
}

export function getGitHubActivity(projectId: string, signal: AbortSignal, offset = 0, limit = 20) {
  return api<{ data: GitHubActivity[]; pagination: { offset: number; limit: number; total: number } }>({
    url: '/github/activity', params: { projectId, offset, limit }, signal,
  });
}

export async function getGitHubRepository(projectId: string, signal: AbortSignal) {
  return (await api<Resource<GitHubRepository | null>>({ url: '/github/repositories/' + projectId, signal })).data;
}

export async function getSessionActivity(id: string, signal: AbortSignal) {
  return (await api<Resource<GitHubActivity[]>>({ url: '/github/sessions/' + id + '/activity', signal })).data;
}

export async function setSessionActivity(id: string, activityIds: string[]) {
  return (await api<Resource<GitHubActivity[]>>({
    url: '/github/sessions/' + id + '/activity', method: 'put', data: { activityIds },
  })).data;
}

export type GitHubSelection = { scopeToken: string; commitShas: string[] };
export type SavedContext = { id: string; owner: string; name: string; branch: string | null; repositoryId: string | null;
  archivedAt: string | null; headSha: string | null; recordedAt: string; visibility: string;
  commits: { sha: string; subject: string; authoredAt: string }[]; legacyActivity?: GitHubActivity[] };
export type BranchPage = { defaultBranch: string; repositoryId: string; bindingRevision: number;
  branches: { name: string; headSha: string }[]; page: number; hasMore: boolean; truncated: boolean };
export type CommitPage = { scopeToken: string; headSha: string; page: number; hasMore: boolean; truncated: boolean;
  commits: { sha: string; subject: string; suggested: boolean; unverifiedHistory?: boolean }[] };

export async function getBranches(projectId: string, page: number, signal: AbortSignal) {
  return (await api<Resource<BranchPage>>({ url: '/github/repositories/' + projectId + '/branches', params: { page }, signal })).data;
}

export async function getCommits(projectId: string, branch: string, page: number, signal: AbortSignal, scopeToken?: string) {
  return (await api<Resource<CommitPage>>({
    url: '/github/repositories/' + projectId + '/commits', params: { branch, page, scopeToken }, signal,
  })).data;
}

export async function createGitHubBranch(projectId: string, key: string, data: {
  name: string; startBranch?: string; repositoryId: string; expectedBindingRevision: number;
}) {
  return (await api<Resource<{ name: string; headSha: string; created: boolean; outcome?: string }>>({
    url: '/github/repositories/' + projectId + '/branches', method: 'post', headers: { 'Idempotency-Key': key }, data,
  })).data;
}

export function associateRepository(projectId: string, owner: string, name: string) {
  return api<Resource<GitHubRepository>>({ url: '/github/repositories', method: 'post', data: { projectId, owner, name } });
}

export function disconnectRepository(projectId: string) {
  return api<void>({ url: '/github/repositories/' + projectId, method: 'delete' });
}
