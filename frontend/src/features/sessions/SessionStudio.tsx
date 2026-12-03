import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import { Field, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { getIntegrationStatus } from '../github/api';
import type { GitHubSelection } from '../github/api';
import { failureMessage } from '../v2/format';
import { Markdown } from '../v2/Markdown';
import { AiConsent } from './AiConsent';
import { proposal, proposalFields, proposalLabels } from './ai';
import type { Proposal, ProposalField, ProposalValues } from './ai';

type Preview = {
  version: string;
  warnings: string[];
  unavailableField?: ProposalField;
  proposals: Partial<Record<ProposalField, { receipt: string; proposal: Proposal }>>;
};

function citedSources(proposal: Proposal) {
  const commits = new Set(proposal.evidenceIds.filter(id => /^commit-\d+$/.test(id))).size;
  return [proposal.evidenceIds.includes('note-1') ? 'Your notes' : '',
    proposal.evidenceIds.some(id => id.startsWith('current-')) ? 'Current session details' : '',
    proposal.evidenceIds.some(id => id.startsWith('session-')) ? 'Earlier project sessions' : '',
    proposal.evidenceIds.includes('project') ? 'Project details' : '',
    proposal.evidenceIds.includes('branch') ? 'GitHub branch' : '',
    commits ? `${commits} selected GitHub ${commits === 1 ? 'commit' : 'commits'}` : ''].filter(Boolean).join(' · ');
}

export function SessionStudio({ projectId, sessionDate, sessionId, revision, selection, editorVersion, savedCommitCount, savedBranch,
  values, generationValues, omitMetadataEvidence, onApply }: {
  projectId: string; sessionDate: string; sessionId?: string; revision?: number; selection?: GitHubSelection;
  values: ProposalValues; generationValues: ProposalValues; omitMetadataEvidence: ProposalField[];
  editorVersion: number; savedCommitCount: number; savedBranch?: string;
  onApply: (proposals: Partial<Record<ProposalField, { receipt: string; value: string | string[] }>>) => void;
}) {
  const [notes, setNotes] = useState('');
  const [privateId, setPrivateId] = useState<string>();
  const [useGitHub, setUseGitHub] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [targetField, setTargetField] = useState<ProposalField | ''>('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<Preview>();
  const { result: integrations, retry } = useResource(getIntegrationStatus);
  const request = useRef<AbortController | null>(null);
  const variants = useRef<Partial<Record<ProposalField, number>>>({});
  const generationTarget = useRef<HTMLSelectElement>(null);
  const preview = useRef<HTMLElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  const version = JSON.stringify([editorVersion, sessionDate, revision, notes, privateId, useGitHub]);
  const current = output?.version === version ? output : undefined;
  const githubSelection = useGitHub ? selection : undefined;
  const useSavedGithub = Boolean(useGitHub && !selection && (savedCommitCount || savedBranch));
  const commitCount = selection ? selection.commitShas.length : savedCommitCount;
  const hasCurrentValues = proposalFields.some(field => typeof generationValues[field] === 'string' && generationValues[field]);
  const canGenerate = Boolean(notes.trim() || githubSelection || useSavedGithub || hasCurrentValues) && Boolean(sessionDate);
  const available = integrations.status === 'ready' && integrations.data.ai.configured;
  const unavailable = integrations.status === 'ready' && !integrations.data.ai.configured;

  async function generate(field?: ProposalField) {
    if (!canGenerate || busy) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setBusy(true);
    setError('');
    if (!field) setOutput(undefined);
    const variant = field ? (variants.current[field] ?? 0) + 1 : 0;
    try {
      const received = await proposal({ requestId: crypto.randomUUID(), projectId, sessionDate, sessionId,
        expectedRevision: revision, field, notes: notes.trim() || undefined,
        privateSourceRepoIds: privateId ? [privateId] : undefined, githubSelection, useSavedGithub: useSavedGithub || undefined,
        currentValues: generationValues, variant, omitMetadataEvidence,
      }, controller.signal);
      if (controller.signal.aborted) return;
      const proposals: Preview['proposals'] = field ? { ...current?.proposals } : {};
      if (field) {
        delete proposals[field];
        variants.current[field] = variant;
      }
      for (const key of field ? [field] : proposalFields) {
        const item = received.proposals[key];
        if (item) proposals[key] = { receipt: received.receipt, proposal: item };
      }
      const warnings = [...new Set([...(field ? current?.warnings ?? [] : []), ...received.contextWarnings])];
      setOutput({ version, warnings, proposals, unavailableField: field && !received.proposals[field] ? field : undefined });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failureMessage(failure));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function removeFromPreview(fields: ProposalField[]) {
    if (!current) return;
    const proposals = { ...current.proposals };
    for (const field of fields) delete proposals[field];
    const remaining = Object.keys(proposals).length > 0;
    setOutput(remaining ? { ...current, proposals } : undefined);
    requestAnimationFrame(() => (remaining ? preview.current : generationTarget.current)?.focus({ preventScroll: true }));
  }
  function apply(fields: ProposalField[]) {
    if (!current || busy) return;
    const acceptedFields = Object.fromEntries(fields.flatMap(field => {
      const item = current.proposals[field];
      if (!item) return [];
      const { receipt, proposal } = item;
      return [[field, { receipt, value: 'items' in proposal ? proposal.items : proposal.text }]];
    }));
    onApply(acceptedFields);
    removeFromPreview(fields);
    setError('');
  }
  return <details className="studio-tool studio-ai" onToggle={event => { if (event.currentTarget.open) setExpanded(true); }}>
    <summary><Sparkles size={19} aria-hidden="true" />
      <span><span>AI-assisted documentation</span><small>{unavailable ? 'Unavailable' : 'Generate and review proposals'}</small></span>
      <ChevronDown size={16} aria-hidden="true" />
    </summary>
    {expanded && <div className="studio-tool-body">
      {integrations.status === 'loading' && <Loading>Checking AI availability…</Loading>}
      {integrations.status === 'error' && <p className="v2-help" role="status">Could not check AI availability.{' '}
        <button className="text-link" type="button" onClick={retry}>Check again</button></p>}
      {unavailable && <p className="v2-help">AI generation is unavailable in this workspace. You can still save drafts and finalize sessions.</p>}
      {available && !projectId && <p className="v2-help">Choose a project before generating proposals.</p>}
      {available && projectId && <>
      <Field label="Notes for AI" optional>{binding => <textarea {...binding} value={notes} rows={4} maxLength={5000}
        placeholder="Add work details or use cues such as Decision, Learning, or Challenge."
        onChange={event => setNotes(event.target.value)} />}</Field>
      {(commitCount > 0 || selection || savedBranch) && <label className="studio-checkbox">
        <input type="checkbox" checked={useGitHub} onChange={event => setUseGitHub(event.target.checked)} />
        <span>Use {selection ? 'selected' : 'saved'} GitHub {commitCount ? `commits (${commitCount})` : 'branch'}</span>
      </label>}
      <AiConsent projectId={projectId} purpose="sessionDocumentation" marked={Boolean(privateId)} onMark={setPrivateId} />
      <p className="v2-help">Mock AI uses your notes and eligible DevTrail records. Review these simulated suggestions before applying them.</p>
      <div className="studio-generation-controls">
        <Field label="Generate for">{binding => <select {...binding} ref={generationTarget} value={targetField} disabled={busy}
          onChange={event => setTargetField(event.target.value as ProposalField | '')}>
          <option value="">All fields</option>
          {proposalFields.map(field => <option value={field} key={field}>{proposalLabels[field]}</option>)}
        </select>}</Field>
        <button className="button primary" type="button" disabled={busy || !canGenerate} onClick={() => void generate(targetField || undefined)}>
          <Sparkles size={16} aria-hidden="true" /> {targetField ? 'Regenerate ' + proposalLabels[targetField] : 'Generate proposals'}
        </button>
        {busy && <button className="button secondary" type="button" onClick={() => { request.current?.abort(); setBusy(false); }}>Cancel generation</button>}
      </div>
      {busy && <Loading>Generating proposals…</Loading>}
      {error && <p role="alert" className="inline-error">{error}</p>}
      {output && !current && <p role="status">The editor or evidence changed. Generate a new preview.</p>}
      {current && <section ref={preview} tabIndex={-1} className="studio-proposals" aria-label="Proposal preview">
        <h3>Proposal preview</h3>
        {current.warnings.map(warning => <p className="v2-help" key={warning}>{warning}</p>)}
        {current.unavailableField ? <p>No supported proposal was returned for {proposalLabels[current.unavailableField]}.</p>
          : !Object.keys(current.proposals).length && <p>No supported proposals were returned.</p>}
        {proposalFields.map(field => {
          const item = current.proposals[field]?.proposal;
          const sources = item && citedSources(item);
          const value = values[field];
          const currentText = Array.isArray(value) ? value.join(', ') : value;
          return item && <article className="studio-proposal" key={field}>
            <div className="studio-proposal-heading"><strong>{proposalLabels[field]}</strong>
              <small className="v2-chip">{item.basis === 'inferred' ? 'Inference' : 'Observed evidence'}</small></div>
            {(field === 'learningNotes' || field === 'challenges') && <p className="v2-help">Simulated · Review before applying</p>}
            {sources && <p className="v2-help">Sources · {sources}</p>}
            {currentText && <div className="studio-current-text"><small>{Array.isArray(value) ? 'Current selections' : 'Current text'}</small>
              <p dir="auto">{currentText}</p></div>}
            <div className="studio-proposed-text">{'items' in item
              ? <><small>Suggested additions</small><p dir="auto">{item.items.join(', ')}</p></>
              : <><small>Proposed text</small><Markdown text={item.text} /></>}</div>
            <div className="studio-proposal-actions">
              <button className="button secondary" type="button" disabled={busy} onClick={() => apply([field])}>Use {proposalLabels[field]}</button>
              <button className="button secondary" type="button" disabled={busy} onClick={() => removeFromPreview([field])}>
                {currentText ? 'Keep current ' + proposalLabels[field] : 'Dismiss proposed ' + proposalLabels[field]}
              </button>
            </div>
          </article>;
        })}
        {Object.keys(current.proposals).length > 1 && <button type="button" className="button secondary" disabled={busy}
          onClick={() => apply(proposalFields.filter(field => current.proposals[field]))}>
          Use all proposals
        </button>}
      </section>}
      </>}
    </div>}
  </details>;
}
