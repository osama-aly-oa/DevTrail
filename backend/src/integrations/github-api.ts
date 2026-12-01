import { z } from 'zod';
import { HttpError } from '../middleware/error-handler.ts';
import { boundedJson } from './bounded-response.ts';

export const repositoryOwner = z.string().trim().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/);
export const repositoryName = z.string().trim().regex(/^[A-Za-z0-9_.-]{1,100}$/)
  .refine(value => value !== '.' && value !== '..');

const info = z.object({
  id: z.union([z.number().int().positive().max(Number.MAX_SAFE_INTEGER), z.string().regex(/^[1-9]\d{0,18}$/)])
    .transform(BigInt).refine(value => value <= 9223372036854775807n),
  name: repositoryName,
  owner: z.object({ login: repositoryOwner }),
  default_branch: z.string(),
  description: z.string().nullable(),
  private: z.boolean(),
});

export const sha = z.string().regex(/^[0-9a-f]{40}$/);
export const branchName = z.string().min(1).max(255).refine(value =>
  !/^[-/]|[/\.]$|[\u0000-\u0020\u007f~^:?*\[\\]|\.\.|@\{/.test(value) &&
  value !== '@' && value.split('/').every(part => part && !part.startsWith('.') && !part.endsWith('.lock')));
const branch = z.object({ name: branchName, commit: z.object({ sha }) });

const person = z.object({ login: z.string() }).nullish();
const githubTimestamp = z.iso.datetime({ offset: true }).transform(value => new Date(value));
const commits = z.array(z.object({
  sha: z.string().regex(/^[a-f0-9]{40,64}$/i),
  commit: z.object({ message: z.string(), committer: z.object({ date: githubTimestamp }) }),
  author: person,
})).max(30);
const pulls = z.array(z.object({
  number: z.number().int().positive(),
  title: z.string(),
  body: z.string().nullish(),
  user: person,
  state: z.enum(['open', 'closed']),
  draft: z.boolean().optional(),
  created_at: githubTimestamp,
  merged_at: githubTimestamp.nullish(),
})).max(30);

type Coordinates = { owner: string; name: string };
export type RepositoryMetadata = Coordinates & { repositoryId: bigint; defaultBranch: string; description: string | null; isPrivate: boolean };
export type ImportedActivity = {
  kind: 'commit' | 'pull_request'; externalId: string; title: string; url: string;
  author: string | null; occurredAt: Date; details: string | null;
};

export type GithubClient = ReturnType<typeof createGithubClient>;

export class GithubRateLimitError extends HttpError {
  readonly retryAfter: number;

  constructor(retryAfter: number) {
    super(429, 'GITHUB_RATE_LIMITED', 'GitHub temporarily limited requests. Wait before refreshing.');
    this.retryAfter = retryAfter;
  }
}

export function repositoryUrl({ owner, name }: Coordinates) {
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

function gitPath({ owner, name }: Coordinates) {
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

function cleanText(value: string, length: number) {
  return Array.from(value.replace(/[\u0000\p{Surrogate}]/gu, '').trim()).slice(0, length).join('');
}

function upstreamData<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(502, 'GITHUB_INVALID_DATA', 'GitHub returned unexpected repository data.');
  return result.data;
}

export function createGithubClient(token: string | undefined, fetcher = fetch, writeToken?: string) {
  let rateLimitedUntil = 0;

  async function get(path: string, signal: AbortSignal, emptyRepository = false, write?: { ref: string; sha: string }) {
    const now = Date.now();
    if (rateLimitedUntil > now) throw new GithubRateLimitError(Math.ceil((rateLimitedUntil - now) / 1_000));
    let response: Response;
    let body: unknown;
    const origin = 'https://api.github.com';
    const url = new URL(path, origin);
    const credential = write ? writeToken : token;
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2026-03-10',
      'User-Agent': 'DevTrail/2', ...(credential ? { Authorization: `Bearer ${credential}` } : {}) };
    if (url.origin !== origin || url.username || url.password) throw new HttpError(502, 'GITHUB_INVALID_DATA', 'Invalid GitHub destination.');
    try {
      response = await fetcher(url, {
        signal, redirect: 'manual', headers: write ? { ...headers, 'Content-Type': 'application/json' } : headers,
        ...(write ? { method: 'POST', body: JSON.stringify(write) } : {}),
      });
      if (!write && [301, 302, 307, 308].includes(response.status)) {
        const moved = new URL(response.headers.get('Location') ?? '', url);
        await response.body?.cancel();
        if (moved.origin !== origin || moved.username || moved.password || moved.search !== url.search ||
          !/^\/(?:repositories\/\d+|repos\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+)(?:\/(?:branches|commits|pulls)(?:\/[A-Za-z0-9_.%-]+)?)?$/.test(moved.pathname)) {
          throw new Error('Invalid GitHub redirect.');
        }
        response = await fetcher(moved, { signal, redirect: 'error', headers });
      }
      if (response.ok || response.status === 403 || (emptyRepository && response.status === 409)) {
        body = await boundedJson(response, 2 * 1024 * 1024).catch((error: unknown) => {
          if (response.ok || signal.aborted) throw error;
          return undefined;
        }) as unknown;
      } else {
        void response.body?.cancel().catch(() => {});
      }
    } catch {
      if (signal.aborted) throw new HttpError(504, 'GITHUB_TIMEOUT', 'The GitHub request timed out. Try again.');
      throw new HttpError(502, 'GITHUB_UNAVAILABLE', 'DevTrail could not reach GitHub. Try again later.');
    }

    const errorBody = z.object({ message: z.string().optional() }).safeParse(body);
    const message = errorBody.success ? errorBody.data.message ?? '' : '';
    const exhausted = response.headers.get('X-RateLimit-Remaining') === '0';
    const suppliedDelay = Number(response.headers.get('Retry-After'));
    if (response.status === 429 || (response.status === 403 && (exhausted || suppliedDelay || /rate limit/i.test(message)))) {
      const reset = Number(response.headers.get('X-RateLimit-Reset')) * 1_000;
      const delay = suppliedDelay || (exhausted && reset > Date.now() ? Math.ceil((reset - Date.now()) / 1_000) : 60);
      rateLimitedUntil = Date.now() + Math.min(Math.max(1, delay), 86_400) * 1_000;
      throw new GithubRateLimitError(Math.ceil((rateLimitedUntil - Date.now()) / 1_000));
    }
    if (response.status === 409 && emptyRepository && /^Git Repository is empty\.?$/i.test(message)) {
      return { body: [], hasNext: false };
    }
    if (write && [401, 403, 404].includes(response.status)) {
      throw new HttpError(403, 'GITHUB_WRITE_UNAVAILABLE', 'GitHub did not authorize branch creation.');
    }
    if (write && [409, 422].includes(response.status)) {
      throw new HttpError(409, 'GITHUB_BRANCH_CONFLICT', 'GitHub rejected the requested reference.');
    }
    if (response.status === 404) {
      throw new HttpError(404, 'GITHUB_REPOSITORY_UNAVAILABLE', 'GitHub could not find the repository or the server lacks access to it.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new HttpError(502, 'GITHUB_ACCESS_DENIED', 'GitHub denied access. Check the server token and repository permissions.');
    }
    if (!response.ok) throw new HttpError(502, 'GITHUB_REQUEST_FAILED', 'GitHub could not complete the request.');
    if (write && response.status !== 201) throw new HttpError(502, 'GITHUB_INVALID_DATA', 'GitHub did not confirm creation.');
    const next = /<([^>]+)>;\s*rel="next"/i.exec(response.headers.get('Link') ?? '')?.[1];
    const nextUrl = next && URL.canParse(next, url) ? new URL(next, url) : null;
    return { body, hasNext: Boolean(nextUrl?.origin === origin && !nextUrl.username && !nextUrl.password) };
  }

  async function metadata(coordinates: Coordinates | bigint, signal: AbortSignal): Promise<RepositoryMetadata> {
    const { body } = await get(typeof coordinates === 'bigint' ? '/repositories/' + coordinates : gitPath(coordinates), signal);
    const repo = upstreamData(info, body);
    return { repositoryId: repo.id, owner: repo.owner.login, name: repo.name, defaultBranch: cleanText(repo.default_branch, 255),
      description: repo.description && cleanText(repo.description, 1_000), isPrivate: repo.private };
  }

  async function branches(repo: Coordinates, page: number, signal: AbortSignal) {
    const result = await get(`${gitPath(repo)}/branches?per_page=30&page=${page}`, signal, true);
    return { items: upstreamData(z.array(branch).max(30), result.body).map(item => ({ name: item.name, headSha: item.commit.sha })),
      hasMore: result.hasNext };
  }

  async function head(repo: Coordinates, name: string, signal: AbortSignal) {
    const result = await get(gitPath(repo) + '/branches/' + encodeURIComponent(name), signal);
    const item = upstreamData(branch, result.body);
    if (item.name !== name) throw new HttpError(502, 'GITHUB_INVALID_DATA', 'GitHub returned an unexpected branch.');
    return item.commit.sha;
  }

  async function branchCommits(repo: Coordinates, headSha: string, page: number, signal: AbortSignal) {
    const result = await get(`${gitPath(repo)}/commits?sha=${headSha}&per_page=30&page=${page}`, signal, true);
    return { items: upstreamData(commits, result.body).filter(item => sha.safeParse(item.sha).success).map(item => ({
      sha: item.sha, subject: cleanText(item.commit.message.split(/\r?\n/, 1)[0], 240) || item.sha.slice(0, 7),
      authoredAt: item.commit.committer.date.toISOString(),
    })), hasMore: result.hasNext };
  }

  async function commitEvidence(repo: Coordinates, commitSha: string, signal: AbortSignal) {
    const result = await get(gitPath(repo) + '/commits/' + sha.parse(commitSha), signal);
    const item = upstreamData(z.object({ sha, commit: z.object({ message: z.string() }),
      files: z.array(z.object({ filename: z.string(), patch: z.string().optional() })).optional(),
    }), result.body);
    if (item.sha !== commitSha) throw new HttpError(502, 'GITHUB_INVALID_DATA', 'GitHub returned an unexpected commit.');
    return { message: cleanText(item.commit.message, 1000), files: item.files ?? [], partial: result.hasNext };
  }

  async function createBranch(repo: Coordinates, name: string, startSha: string, signal: AbortSignal) {
    if (!writeToken) throw new HttpError(403, 'GITHUB_WRITE_UNAVAILABLE', 'Branch creation is disabled.');
    const ref = 'refs/heads/' + branchName.parse(name);
    const { body } = await get(gitPath(repo) + '/git/refs', signal, false, { ref, sha: sha.parse(startSha) });
    const confirmed = upstreamData(z.object({ ref: z.string(), object: z.object({ sha }) }), body);
    if (confirmed.ref !== ref || confirmed.object.sha !== startSha) {
      throw new HttpError(502, 'GITHUB_INVALID_DATA', 'GitHub did not confirm the expected branch.');
    }
  }

  async function recent<T>(path: string, schema: z.ZodType<T[]>, signal: AbortSignal, emptyRepository = false) {
    const data: T[] = [];
    let hasNext = true;
    for (let page = 1; hasNext && page <= 3; page++) {
      const result = await get(`${path}&per_page=30&page=${page}`, signal, emptyRepository);
      data.push(...upstreamData(schema, result.body));
      hasNext = result.hasNext;
    }
    return { data, hasNext };
  }

  async function activity(repository: RepositoryMetadata, signal: AbortSignal) {
    const path = gitPath(repository);
    const baseUrl = repositoryUrl(repository);
    const foundCommits = await recent(`${path}/commits?sha=${encodeURIComponent(repository.defaultBranch)}`, commits, signal, true);
    const foundPulls = await recent(`${path}/pulls?state=all&sort=updated&direction=desc`, pulls, signal);

    const commitActivity = foundCommits.data.map((item): ImportedActivity => {
      const [title, ...details] = item.commit.message.split(/\r?\n/);
      return { kind: 'commit', externalId: item.sha, title: cleanText(title, 240) || item.sha.slice(0, 7),
        url: `${baseUrl}/commit/${item.sha}`, author: item.author ? cleanText(item.author.login, 100) : null,
        occurredAt: item.commit.committer.date, details: cleanText(details.join('\n'), 2_000) || null };
    });
    const pullActivity = foundPulls.data.map((item): ImportedActivity => {
      const state = item.merged_at ? 'Merged' : item.draft && item.state === 'open' ? 'Draft' : item.state === 'open' ? 'Open' : 'Closed';
      return { kind: 'pull_request', externalId: String(item.number),
        title: cleanText(item.title, 240) || `Pull request #${item.number}`, url: `${baseUrl}/pull/${item.number}`,
        author: item.user ? cleanText(item.user.login, 100) : null, occurredAt: item.created_at,
        details: cleanText(item.body ? `${state}\n${item.body}` : state, 2_000) };
    });
    const unique = new Map([...commitActivity, ...pullActivity].map(item => [`${item.kind}:${item.externalId}`, item]));
    return { activity: [...unique.values()], truncated: foundCommits.hasNext || foundPulls.hasNext };
  }

  return { metadata, activity, branches, head, branchCommits, commitEvidence, createBranch };
}
