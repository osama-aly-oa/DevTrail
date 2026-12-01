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
import type { Proposal, ProposalField, ProposalResult } from './ai';

function citedSources(proposal: Proposal) {
  const commits = new Set(proposal.evidenceIds.filter(id => /^commit-\d+$/.test(id))).size;
  return [proposal.evidenceIds.includes('note-1') ? 'Your notes' : '',
    commits ? `${commits} selected GitHub ${commits === 1 ? 'commit' : 'commits'}` : ''].filter(Boolean).join(' · ');
}

export function SessionStudio({ projectId, sessionDate, sessionId, revision, selection, editorVersion, values, applied, onApply }: {
  projectId: string; sessionDate: string; sessionId?: string; revision?: number; selection?: GitHubSelection;
  values: Record<ProposalField, string>; applied: boolean;
  editorVersion: number; onApply: (receipt: string, values: Partial<Record<ProposalField, string>>) => boolean;
}) {
  const [notes, setNotes] = useState('');
  const [privateId, setPrivateId] = useState<string>();
  const [useGitHub, setUseGitHub] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [targetField, setTargetField] = useState<ProposalField | ''>('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<{ version: string; result: ProposalResult }>();
  const { result: integrations, retry } = useResource(getIntegrationStatus);
  const request = useRef<AbortController | null>(null);
  const generationTarget = useRef<HTMLSelectElement>(null);
  const preview = useRef<HTMLElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  const version = JSON.stringify([editorVersion, sessionDate, revision, notes, privateId, useGitHub]);
  const current = output?.version === version ? output.result : undefined;
  const githubSelection = useGitHub && selection?.commitShas.length ? selection : undefined;
  const canGenerate = Boolean(notes.trim() || githubSelection) && Boolean(sessionDate) && !applied;
  const available = integrations.status === 'ready' && integrations.data.ai.configured;
  const unavailable = integrations.status === 'ready' && !integrations.data.ai.configured;

  async function generate(field?: ProposalField) {
    if (!canGenerate || busy) return;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setBusy(true);
    setError('');
    setOutput(undefined);
    try {
      const received = await proposal({ requestId: crypto.randomUUID(), projectId, sessionDate, sessionId,
        expectedRevision: revision, field, notes: notes.trim() || undefined,
        privateSourceRepoIds: privateId ? [privateId] : undefined, githubSelection,
      }, controller.signal);
      if (!controller.signal.aborted) setOutput({ version, result: received });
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
    const remaining = Object.values(proposals).some(Boolean);
    setOutput(remaining ? { version, result: { ...current, proposals } } : undefined);
    requestAnimationFrame(() => (remaining ? preview.current : generationTarget.current)?.focus({ preventScroll: true }));
  }
  function apply(acceptedFields: Partial<Record<ProposalField, string>>) {
    if (!current) return;
    if (!onApply(current.receipt, acceptedFields)) {
      setError('Save previously applied proposals before applying proposals from a different request.');
    } else {
      removeFromPreview(proposalFields.filter(field => acceptedFields[field] !== undefined));
      setError('');
    }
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
        placeholder="Add the intent behind the work or details the commits miss."
        onChange={event => setNotes(event.target.value)} />}</Field>
      {Boolean(selection?.commitShas.length) && <label className="studio-checkbox">
        <input type="checkbox" checked={useGitHub} onChange={event => setUseGitHub(event.target.checked)} />
        <span>Use selected GitHub commits ({selection?.commitShas.length})</span>
      </label>}
      <AiConsent projectId={projectId} purpose="sessionDocumentation" marked={Boolean(privateId)} onMark={setPrivateId} />
      <p className="v2-help">OpenAI receives these notes and the eligible evidence you select. Review the proposals before applying them.</p>
      {applied && <p className="v2-help">Save or undo applied proposals before starting a new generation.</p>}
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
        {current.contextWarnings.map(warning => <p className="v2-help" key={warning}>{warning}</p>)}
        {!Object.values(current.proposals).some(Boolean) && <p>No supported proposals were returned.</p>}
        {proposalFields.map(field => {
          const item = current.proposals[field];
          const sources = item && citedSources(item);
          return item && <article className="studio-proposal" key={field}>
            <div className="studio-proposal-heading"><strong>{proposalLabels[field]}</strong>
              <small className="v2-chip">{item.basis === 'inferred' ? 'Inference' : 'Observed evidence'}</small></div>
            {sources && <p className="v2-help">Sources · {sources}</p>}
            {values[field].trim() && <div className="studio-current-text"><small>Current text</small><p dir="auto">{values[field]}</p></div>}
            <div className="studio-proposed-text"><small>Proposed text</small><Markdown text={item.text} /></div>
            <div className="studio-proposal-actions">
              <button className="button secondary" type="button" onClick={() => apply({ [field]: item.text })}>Use {proposalLabels[field]}</button>
              <button className="button secondary" type="button" onClick={() => removeFromPreview([field])}>
                {values[field].trim() ? 'Keep current ' + proposalLabels[field] : 'Dismiss proposed ' + proposalLabels[field]}
              </button>
            </div>
          </article>;
        })}
        {Object.values(current.proposals).filter(Boolean).length > 1 && <button type="button" className="button secondary"
          onClick={() => apply(Object.fromEntries(Object.entries(current.proposals).flatMap(([field, result]) => result ? [[field, result.text]] : [])))}>
          Use all proposals
        </button>}
      </section>}
      </>}
    </div>}
  </details>;
}
