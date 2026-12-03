import { api } from '../../app/api';
import type { Resource } from '../../shared/api';

export type JourneyMode = 'daily' | 'weekly';
export const activities = { all: 'All Activity', sessions: 'Sessions', learning: 'Learning', challenges: 'Challenges' } as const;
export type JourneyActivity = keyof typeof activities;
export type JourneyScope = { mode: JourneyMode; projectId?: string; activity?: JourneyActivity };
export type SessionReference = { id: string; projectId: string; sessionDate: string; title: string | null; recordedMinutes: number | null };
export type SessionEvidence = Omit<SessionReference, 'projectId'> & { work: string; learning: string | null; challenges: string[]; concepts: string[] };
export type Station = {
  key: string; startDate: string; endDate: string; finalizedSessionCount: number;
  timedSessionCount: number; recordedMinutes: number | null;
  highlights: { kind: 'work' | 'learning' | 'challenge' | 'concept'; text: string; sessionId: string }[];
};
export type JourneyPageData = {
  firstStationKey: string | null; currentStationKey: string | null; stations: Station[];
  nextBefore: string | null; nextAfter: string | null;
};

export async function getJourney(scope: JourneyScope, signal: AbortSignal, cursor?: { before?: string; after?: string }) {
  return (await api<Resource<JourneyPageData>>({ url: '/journey', params: { ...scope, ...cursor }, signal })).data;
}

export async function getStation(scope: JourneyScope, date: string, offset: number, signal: AbortSignal) {
  return api<Resource<{ station: Station; items: SessionEvidence[] }> & { pagination: { hasMore: boolean; offset: number; limit: number } }>({
    url: '/journey/stations/' + date, params: { ...scope, offset }, signal,
  });
}

export type Evolution = {
  status: 'empty' | 'current' | 'outdated'; revision: number | null; generatedAt: string | null;
  eligibility: { eligible: boolean; reason: string | null };
  stages: { id: string; title: string; summary: string; startDate: string; endDate: string; recordedMinutes: number | null;
    accomplishments: { text: string; sessionIds: string[] }[]; concepts: { text: string; sessionIds: string[] }[];
    sources: { sessionId: string; state: 'available' | 'moved' | 'unavailable' }[]; currentSources: SessionEvidence[] }[];
};
export async function getEvolution(projectId: string, signal: AbortSignal) {
  return (await api<Resource<Evolution>>({ url: '/projects/' + projectId + '/evolution', signal })).data;
}
export async function generateEvolution(projectId: string, revision: number | null, signal: AbortSignal) {
  return (await api<Resource<Evolution>>({ url: '/projects/' + projectId + '/evolution/generate', method: 'post', signal,
    data: { expectedRevision: revision, requestId: crypto.randomUUID() } })).data;
}
