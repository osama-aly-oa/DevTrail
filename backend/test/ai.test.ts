import { expect, it } from 'vitest';
import { readConfig } from '../src/config.ts';
import { createMockAi, excerpt, sanitizedEvidence } from '../src/integrations/mock-ai.ts';

const project = { name: 'Compiler Lab', description: 'A small compiler', status: 'active', technologies: ['TypeScript'] };
const fixture = { project, current: {}, work: [{ id: 'note-1', text: 'Added a parser recovery case' }], commits: [],
  history: { challenge: { id: 'session-7', text: 'Ambiguous tokens' } } };

it('starts without inference configuration', () => {
  const env = { DATABASE_URL: 'postgresql://localhost/test', SESSION_SECRET: 'a'.repeat(64), APP_ORIGIN: 'http://127.0.0.1:5173' };
  expect(readConfig(env)).toMatchObject({ port: 3000, origin: env.APP_ORIGIN });
});

it('grounds current work and labels history-based suggestions with deterministic alternatives', () => {
  const first = createMockAi(() => 0).propose(fixture);
  const alternative = createMockAi(length => length - 1).propose(fixture);
  expect(first.title).toEqual({ text: 'Added a parser recovery case', evidenceIds: ['note-1'], basis: 'observed' });
  expect(alternative.title?.text).toBe('Compiler Lab · Added a parser recovery case');
  expect(first.challenges).toMatchObject({ text: expect.stringContaining('Ambiguous tokens'), evidenceIds: ['session-7'], basis: 'inferred' });
  expect(first).not.toHaveProperty('workFocus');
  expect(createMockAi(() => 0).propose({ ...fixture, work: [], target: 'workSummary' })).toEqual({ workSummary: null });
  expect(createMockAi(() => 0).propose({ ...fixture, work: [], commits: [{ id: 'commit-1', text: 'Fix parser recovery' }] }).workSummary)
    .toMatchObject({ text: 'Selected GitHub evidence records “Fix parser recovery”.', evidenceIds: ['commit-1'] });
});

it('summarizes recorded notes and the title when no standalone work note is present', () => {
  const mock = createMockAi(() => 0);
  const title = { id: 'current-title', text: 'Parser boundary review' };
  const learning = { id: 'note-1', text: 'Preserve byte offsets' };
  const input = { ...fixture, work: [], current: { title, learningNotes: learning } };
  expect(mock.propose(input).workSummary).toEqual({
    text: 'The session title gives the focus as “Parser boundary review”. Recorded learning · “Preserve byte offsets”.',
    evidenceIds: ['current-title', 'note-1'], basis: 'observed',
  });
  expect(mock.propose({ ...input, target: 'workSummary', variant: 1 }).workSummary).toMatchObject({
    text: 'The documented focus in Compiler Lab is “Parser boundary review”. The session includes this recorded learning · “Preserve byte offsets”.',
    evidenceIds: ['current-title', 'note-1'],
  });
  expect(mock.propose({ ...input, target: 'learningNotes', variant: 2 })).toEqual({ learningNotes: {
    text: 'Session learning · Preserve byte offsets', evidenceIds: ['note-1'], basis: 'observed',
  } });
});

it('suggests scoped metadata from the project, session, history, and selected GitHub evidence', () => {
  const input = { ...fixture, project: { ...project, technologies: ['TypeScript', 'React.js', 'React', 'https://example.com'] },
    work: [{ id: 'note-1', text: 'Fixed React parser recovery.' }],
    commits: [{ id: 'commit-1', text: 'Exercise Playwright assertions' }], branch: { id: 'branch', text: 'docs/parser-walkthrough' },
    metadata: { technologies: ['typescript'], tags: ['Parser'], categories: ['Bug Fixing'] },
    recent: [{ id: 'session-7', text: 'Parser recovery strategies', technologies: ['Acorn'], tags: ['syntax-tree'] }] };
  const mock = createMockAi(() => 0);
  const first = mock.propose(input);
  expect(first.technologies).toMatchObject({ items: ['React', 'Playwright', 'Acorn'], basis: 'inferred',
    evidenceIds: ['note-1', 'commit-1', 'session-7'] });
  expect(first.tags?.items).toEqual(expect.arrayContaining(['documentation', 'testing']));
  expect(first.tags?.items).not.toContain('parser');
  expect(first.categories).toMatchObject({ items: ['Testing', 'Documentation'], evidenceIds: ['commit-1', 'branch'] });
  expect(first).not.toHaveProperty('references');
  const alternative = createMockAi(length => length - 1).propose(input);
  expect(alternative.technologies?.items).toEqual(['Playwright', 'React', 'Acorn']);
  expect(mock.propose({ ...input, target: 'categories' })).toEqual({ categories: first.categories });
  expect(mock.propose({ ...input, metadata: { ...input.metadata, tags: Array.from({ length: 24 }, (_, i) => 'manual-' + i) },
    target: 'tags' })).toEqual({ tags: null });
});

it('preserves chronological membership across alternate Evolution summaries', async () => {
  const sources = ['01', '01', '02', '04', '05'].map((day, index) => ({ id: String(index + 1), date: '2025-01-' + day,
    title: 'Stage source', work: 'Parser exercise ' + day, learning: 'Check parser states', challenge: 'Ambiguous tokens', concepts: ['TypeScript'] }));
  const first = await createMockAi(() => 0).stages(sources);
  const last = await createMockAi(length => length - 1).stages(sources);
  expect(first.flatMap(stage => stage.sessionIds)).toEqual(sources.map(source => source.id));
  expect(last.map(stage => stage.sessionIds)).toEqual(first.map(stage => stage.sessionIds));
  expect(first[0].summary).toContain('Recurring recorded challenge');
  expect(last[0].summary).not.toBe(first[0].summary);
});

it('varies advice independently of insight counts and handles empty history', () => {
  const input = { project, sessions: 3, days: 2, minutes: 70, projects: 1, latest: 'Parser recovery',
    recurringChallenge: { text: 'Ambiguous tokens', count: 2 } };
  const a = createMockAi(() => 0).insight(input);
  const b = createMockAi(length => length - 1).insight(input);
  expect(a.observation).toContain('3 finalized sessions on 2 active days · 70 recorded minutes');
  expect(b.observation).toBe(a.observation);
  expect(a.recommendation).not.toBe(b.recommendation);
  expect(createMockAi(() => 0).insight({ ...input, sessions: 0 })).toMatchObject({ status: 'empty', observation: null });
});

it('bounds Unicode excerpts and filters credentials from source records', () => {
  expect(sanitizedEvidence('Keep this\nAPI_KEY=fixture-value\nAlso keep this')).toBe('Keep this\nAlso keep this');
  expect(excerpt('😀'.repeat(10), 4)).toBe('😀😀😀…');
});
