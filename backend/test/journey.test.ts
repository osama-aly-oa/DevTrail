import { describe, expect, it } from 'vitest';
import { stationKey } from '../src/domain/journey.ts';
import { sourceFingerprint, validateStages } from '../src/domain/evolution.ts';
import type { EvolutionSource } from '../src/domain/evolution.ts';

describe('Journey calendar', () => {
  it('separates Sunday from the following Monday and keeps Daily dates unchanged', () => {
    expect(stationKey('2024-06-02', 'daily')).toBe('2024-06-02');
    expect(stationKey('2024-06-02', 'weekly')).toBe('2024-05-27');
    expect(stationKey('2024-06-03', 'weekly')).toBe('2024-06-03');
  });
});

describe('Evolution sources', () => {
  const first: EvolutionSource = { id: '9', date: '2025-05-25', title: 'Setup', workSummary: 'Created a fixture.',
    decisions: null, learning: null, challenges: null, duration: null, concepts: [], repositoryIds: [], privateIds: [], unknownPrivate: false };
  const second = { ...first, id: '12', date: '2025-05-26', duration: 20 };
  const third = { ...second, id: '18', duration: null };
  const sources = [first, second, third];
  const stages = [
    { title: 'Follow-up', summary: 'Verified the fixture.', sessionIds: ['18', '12'], accomplishments: [
      { text: 'Ran fixture checks.', sessionIds: ['12'] },
    ], concepts: [] },
    { title: 'Setup', summary: 'Created the fixture.', sessionIds: ['9'], accomplishments: [], concepts: [] },
  ];

  it('binds the fingerprint to project, recorded content, duration and classified sources', () => {
    const canonical = sourceFingerprint(3n, sources);
    expect(canonical).toMatch(/^[a-f0-9]{64}$/);
    expect(sourceFingerprint(3n, structuredClone(sources))).toBe(canonical);
    expect(sourceFingerprint(4n, sources)).not.toBe(canonical);
    expect(sourceFingerprint(3n, [{ ...first, duration: 20 }, second, third])).not.toBe(canonical);
    expect(sourceFingerprint(3n, [{ ...first, privateIds: ['5'] }, second, third])).not.toBe(canonical);
    expect(sourceFingerprint(3n, [{ ...first, workSummary: 'Fixture updated.' }, second, third])).not.toBe(canonical);
  });

  it('orders stages by source dates, sums only recorded time and validates source coverage', () => {
    expect(validateStages({ stages }, sources)).toMatchObject([
      { id: 'stage-1', startDate: first.date, recordedMinutes: null, sessionIds: ['9'] },
      { id: 'stage-2', startDate: second.date, recordedMinutes: 20, sessionIds: ['12', '18'] },
    ]);
    for (const sessionIds of [['18', '13'], ['18', '12', '12'], ['12']]) {
      expect(() => validateStages({ stages: [{ ...stages[0], sessionIds }, stages[1]] }, sources))
        .toThrowError(expect.objectContaining({ code: 'AI_INVALID_RESPONSE' }));
    }
    const wrongClaim = { ...stages[0], accomplishments: [{ text: 'Actually covered elsewhere', sessionIds: ['9'] }] };
    expect(() => validateStages({ stages: [wrongClaim, stages[1]] }, sources))
      .toThrowError(expect.objectContaining({ code: 'AI_INVALID_RESPONSE' }));
  });
});
