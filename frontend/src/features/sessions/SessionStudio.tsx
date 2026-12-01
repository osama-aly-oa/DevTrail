import { useEffect, useRef, useState } from 'react';
import { Field, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { getIntegrationStatus } from '../github/api';
import type { GitHubSelection } from '../github/api';
import { failureMessage } from '../v2/format';
import { AiConsent } from './AiConsent';
import { proposal, proposalFields, proposalLabels } from './ai';
import type { ProposalField, ProposalResult } from './ai';

export function SessionStudio({ projectId, sessionDate, sessionId, revision, selection, editorVersion, onApply }: {
  projectId: string; sessionDate: string; sessionId?: string; revision?: number; selection?: GitHubSelection;
  editorVersion: number; onApply: (receipt: string, values: Partial<Record<ProposalField, string>>) => boolean;
}) {
  const [notes, setNotes] = useState('');
  const [privateId, setPrivateId] = useState<string>();
  const [useGitHub, setUseGitHub] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState<{ version: string; result: ProposalResult }>();
  const { result: integrations } = useResource(getIntegrationStatus);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const version = JSON.stringify([editorVersion, sessionDate, revision, notes, privateId, useGitHub]);
  const current = output?.version === version ? output.result : undefined;
  const canGenerate = Boolean(notes.trim() || (useGitHub && selection?.commitShas.length)) && Boolean(sessionDate);
  if (integrations.status === 'ready' && !integrations.data.ai.configured) return null;

  async function generate(field?: ProposalField) {
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setBusy(true);
    setError('');
    setOutput(undefined);
    try {
      const received = await proposal({ requestId: crypto.randomUUID(), projectId, sessionDate, sessionId,
        expectedRevision: revision, field, notes: notes.trim() || undefined,
        privateSourceRepoIds: privateId ? [privateId] : undefined, githubSelection: useGitHub ? selection : undefined,
      }, controller.signal);
      if (!controller.signal.aborted) setOutput({ version, result: received });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failureMessage(failure));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function apply(values: Partial<Record<ProposalField, string>>) {
    if (!current) return;
    if (!onApply(current.receipt, values)) {
      setError('Save previously applied proposals before applying proposals from a different request.');
    } else {
      const proposals = { ...current.proposals };
      for (const field of proposalFields) {
        if (values[field] !== undefined) delete proposals[field];
      }
      setOutput(Object.values(proposals).some(Boolean) ? { version, result: { ...current, proposals } } : undefined);
      setError('');
    }
  }
  return <details className="v2-option-field" onToggle={event => { if (event.currentTarget.open) setExpanded(true); }}>
    <summary>AI-assisted documentation</summary>
    {expanded && <>
      <Field label="Notes for AI" optional>{binding => <textarea {...binding} value={notes} rows={4} maxLength={5000}
        onChange={event => setNotes(event.target.value)} />}</Field>
      {selection && <label><input type="checkbox" checked={useGitHub} onChange={event => setUseGitHub(event.target.checked)} />
        Use selected GitHub commits</label>}
      <AiConsent projectId={projectId} purpose="sessionDocumentation" marked={Boolean(privateId)} onMark={setPrivateId} />
      <p className="v2-help">Generation sends the notes you enter here and any applicable selected evidence to OpenAI. Review every proposal before saving.</p>
      <div className="v2-row-actions">
        <button className="button primary" type="button" disabled={busy || !canGenerate} onClick={() => void generate()}>Generate proposals</button>
        {busy && <button className="button secondary" type="button" onClick={() => { request.current?.abort(); setBusy(false); }}>Cancel generation</button>}
      </div>
      <div className="v2-row-actions">{proposalFields.map(field => <button type="button" key={field} className="text-link"
        disabled={busy || !canGenerate} onClick={() => void generate(field)}>Regenerate {proposalLabels[field]}</button>)}</div>
      {busy && <Loading>Generating proposals…</Loading>}
      {error && <p role="alert" className="inline-error">{error}</p>}
      {output && !current && <p role="status">The editor or evidence changed. Generate a new preview.</p>}
      {current && <section aria-label="Proposal preview">
        {current.contextWarnings.map(warning => <p className="v2-help" key={warning}>{warning}</p>)}
        {!Object.values(current.proposals).some(Boolean) && <p>No supported proposals were returned.</p>}
        {proposalFields.map(field => {
          const item = current.proposals[field];
          return item && <div className="v2-feature-panel" key={field}>
            <strong>{proposalLabels[field]}</strong><p>{item.text}</p>
            <small>{item.basis === 'inferred' ? 'Inference' : 'Observed evidence'}</small>{' '}
            <button className="text-link" type="button" onClick={() => apply({ [field]: item.text })}>Use {proposalLabels[field]}</button>
          </div>;
        })}
        {Object.values(current.proposals).filter(Boolean).length > 1 && <button type="button" className="button secondary"
          onClick={() => apply(Object.fromEntries(Object.entries(current.proposals).flatMap(([field, result]) => result ? [[field, result.text]] : [])))}>
          Use all proposals
        </button>}
      </section>}
    </>}
  </details>;
}
