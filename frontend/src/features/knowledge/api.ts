import { api } from '../../app/api';
import type { Page } from '../../shared/api';

export interface KnowledgeEntry {
  kind: 'learning' | 'challenge';
  sessionId: string;
  sessionTitle: string | null;
  sessionDate: string;
  projectId: string;
  projectName: string;
  tags: string[];
  heading: string;
  content: string;
}

interface KnowledgeLibrary extends Page<KnowledgeEntry> {
  total: number;
  summary: { learningNotes: number; challenges: number; topics: number };
  topics: { label: string; count: number }[];
}

export function getKnowledge(query: string, signal: AbortSignal) {
  return api<KnowledgeLibrary>({ url: '/knowledge', params: new URLSearchParams(query), signal });
}
