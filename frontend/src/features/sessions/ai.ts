import { api } from '../../app/api';
import type { Resource } from '../../shared/api';
import type { GitHubSelection } from '../github/api';

export const proposalMetadataFields = ['technologies', 'tags', 'categories'] as const;
export const proposalFields = ['title', 'workSummary', 'technicalDecisions', 'learningNotes', 'challenges',
  ...proposalMetadataFields] as const;
export type ProposalField = typeof proposalFields[number];
export const proposalLabels: Record<ProposalField, string> = {
  title: 'title', workSummary: 'work summary', technicalDecisions: 'technical decisions', learningNotes: 'learning notes',
  challenges: 'challenges', technologies: 'technologies', tags: 'tags', categories: 'activity categories',
};
export type ProposalValues = Partial<Record<ProposalField, string | string[]>>;
export type Proposal = ({ text: string } | { items: string[] }) & { evidenceIds: string[]; basis: 'observed' | 'inferred' };
export type ProposalResult = { receipt: string; proposals: Partial<Record<ProposalField, Proposal | null>>; contextWarnings: string[] };
export type AiPurpose = 'sessionDocumentation' | 'projectEvolution';
export const localDisclosureVersion = 'mock-local-v1';
export type Consent = { repositoryId: string; purpose: AiPurpose; provider: string; disclosureVersion: string; revokedAt: string | null };
export type Approval = { receipt: string; keys: ProposalField[]; editedKeys?: ProposalField[] };
export type Approvals = Approval & { additional?: Approval[] };

export async function proposal(input: { requestId: string; projectId: string; sessionDate: string; sessionId?: string;
  expectedRevision?: number; field?: ProposalField; notes?: string; privateSourceRepoIds?: string[]; githubSelection?: GitHubSelection;
  currentValues?: ProposalValues; useSavedGithub?: boolean; variant?: number; omitMetadataEvidence?: ProposalField[] },
signal: AbortSignal) {
  return (await api<Resource<ProposalResult>>({ url: '/ai/session-proposals', method: 'post', data: input, signal })).data;
}

export async function getConsents(projectId: string, signal: AbortSignal) {
  return (await api<Resource<Consent[]>>({ url: '/projects/' + projectId + '/ai-consents', signal })).data;
}

export function setConsent(projectId: string, repositoryId: string, purpose: AiPurpose, allow: boolean) {
  return api<Resource<Consent> | void>({ url: '/projects/' + projectId + '/ai-consents/' + repositoryId + '/' + purpose,
    method: allow ? 'put' : 'delete', data: allow ? { confirmed: true, disclosureVersion: localDisclosureVersion } : undefined });
}
