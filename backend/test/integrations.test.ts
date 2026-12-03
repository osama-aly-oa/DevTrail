import { describe, expect, it, vi } from 'vitest';
import { createGithubClient } from '../src/integrations/github-api.ts';

const coordinates = { owner: 'devtrail-fixture', name: 'training' };
const commit = {
  sha: 'f'.repeat(40), commit: { message: 'First line\n\nDetails', committer: { date: '2025-02-03T08:30:00Z' } }, author: null,
};
const pull = { number: 42, title: 'Fixture pull request', user: { login: 'contributor' }, state: 'closed',
  created_at: '2025-02-01T15:00:00Z', merged_at: '2025-02-02T15:00:00Z' };

describe('GitHub REST client', () => {
  it('paginates relative to the official API, deduplicates items and sends a read-only request', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: 71, owner: { login: coordinates.owner }, name: coordinates.name, default_branch: 'main',
        description: null, private: true }))
      .mockResolvedValueOnce(Response.json([commit], { headers: { Link: '<https://api.github.com/repositories/71/commits?page=2>; rel="next"' } }))
      .mockResolvedValueOnce(Response.json([commit]))
      .mockResolvedValueOnce(Response.json([pull]));
    const client = createGithubClient('fixture-token', fetcher);
    const signal = new AbortController().signal;
    const repository = await client.metadata(coordinates, signal);
    expect(repository).toMatchObject({ ...coordinates, defaultBranch: 'main', isPrivate: true });
    const result = await client.activity(repository, signal);
    expect(result.truncated).toBe(false);
    expect(result.activity).toMatchObject([
      { kind: 'commit', title: 'First line', externalId: commit.sha, details: 'Details', author: null, occurredAt: new Date('2025-02-03T08:30:00Z') },
      { kind: 'pull_request', externalId: '42', title: 'Fixture pull request', details: 'Merged', author: 'contributor' },
    ]);
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      'https://api.github.com/repos/devtrail-fixture/training',
      'https://api.github.com/repos/devtrail-fixture/training/commits?sha=main&per_page=30&page=1',
      'https://api.github.com/repos/devtrail-fixture/training/commits?sha=main&per_page=30&page=2',
      'https://api.github.com/repos/devtrail-fixture/training/pulls?state=all&sort=updated&direction=desc&per_page=30&page=1',
    ]);
    for (const [, options] of fetcher.mock.calls) {
      expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer fixture-token');
      expect(options?.method).toBeUndefined();
      expect(options?.redirect).toBe('manual');
    }
  });

  it('keeps credentials on GitHub and uses the write scope only on explicitly created refs', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: 'https://example.invalid/credential' } }))
      .mockResolvedValueOnce(Response.json({ ref: 'refs/heads/session-fixture', object: { sha: commit.sha } }, { status: 201 }));
    const client = createGithubClient('read-fixture', fetcher, 'write-fixture');
    const signal = new AbortController().signal;
    await expect(client.metadata(coordinates, signal)).rejects.toMatchObject({ code: 'GITHUB_UNAVAILABLE' });
    await client.createBranch(coordinates, 'session-fixture', commit.sha, signal);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer read-fixture');
    expect(new Headers(fetcher.mock.calls[1][1]?.headers).get('Authorization')).toBe('Bearer write-fixture');
    expect(fetcher.mock.calls[1][1]?.method).toBe('POST');
  });

  it('reports an upstream cooldown and avoids additional network calls during it', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 403, headers: { 'Retry-After': '30' } }));
    const client = createGithubClient(undefined, fetcher);
    const signal = new AbortController().signal;
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(client.metadata(coordinates, signal)).rejects.toMatchObject({ code: 'GITHUB_RATE_LIMITED', retryAfter: 30 });
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(new Headers(fetcher.mock.calls[0][1]?.headers).get('Authorization')).toBeNull();
  });

  it('enforces a per-read deadline and respects earlier caller cancellation', async () => {
    vi.useFakeTimers();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), ms);
      return controller.signal;
    });
    const fetcher = vi.fn<typeof fetch>(async (_url, options) => new Promise((_resolve, reject) => {
      const signal = options!.signal!;
      if (signal.aborted) reject(signal.reason);
      else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }));
    try {
      const client = createGithubClient(undefined, fetcher);
      const caller = new AbortController();
      const pending = client.metadata(coordinates, caller.signal).catch(error => error);
      await vi.advanceTimersByTimeAsync(5000);
      expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
      expect(caller.signal.aborted).toBe(false);
      expect(await pending).toMatchObject({ status: 504, code: 'GITHUB_TIMEOUT' });

      const cancelled = client.metadata(coordinates, caller.signal);
      caller.abort();
      await expect(cancelled).rejects.toMatchObject({ status: 504, code: 'GITHUB_TIMEOUT' });
    } finally {
      timeout.mockRestore();
      vi.useRealTimers();
    }
  });
});
