import { useCallback, useEffect, useRef, useState } from 'react';
import { Field, Failure, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { failureMessage } from '../v2/format';
import { createGitHubBranch, getBranches, getCommits, getGitHubRepository, getIntegrationStatus } from './api';
import type { BranchPage, CommitPage, GitHubSelection } from './api';

function Picker({ projectId, onChange }: { projectId: string; onChange: (selection: GitHubSelection | undefined) => void }) {
  const [branches, setBranches] = useState<BranchPage>();
  const [branch, setBranch] = useState('');
  const [commits, setCommits] = useState<CommitPage>();
  const [selected, setSelected] = useState<string[]>([]);
  const [newName, setNewName] = useState('');
  const [starting, setStarting] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const branchRequest = useRef<{ input: string; key: string } | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const { result: status } = useResource(getIntegrationStatus);

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setError('');
    setBusy(true);
    try { await action(controller.signal); }
    catch (failure) { if (!controller.signal.aborted) setError(failureMessage(failure)); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  function select(value: string[], scopeToken = commits?.scopeToken) {
    setSelected(value);
    onChange(scopeToken ? { scopeToken, commitShas: value } : undefined);
  }
  function choose(name: string) {
    setBranch(name);
    setCommits(undefined);
    select([], '');
    if (!name) return;
    void run(async signal => {
      const result = await getCommits(projectId, name, 1, signal);
      if (signal.aborted) return;
      setCommits(result);
      select(result.commits.filter(commit => commit.suggested).slice(0, 20).map(commit => commit.sha), result.scopeToken);
    });
  }
  function create() {
    if (!branches || !newName.trim()) return;
    const input = { name: newName.trim(), startBranch: starting || undefined,
      repositoryId: branches.repositoryId, expectedBindingRevision: branches.bindingRevision };
    const serialized = JSON.stringify(input);
    if (branchRequest.current?.input !== serialized) branchRequest.current = { input: serialized, key: crypto.randomUUID() };
    const key = branchRequest.current.key;
    void run(async signal => {
      const outcome = await createGitHubBranch(projectId, key, input);
      if (signal.aborted) return;
      setMessage(outcome.created ? 'GitHub confirmed branch creation.' : 'GitHub shows the branch at the requested commit.');
      setNewName('');
      setBranches({ ...branches, branches: [...branches.branches.filter(item => item.name !== outcome.name),
        { name: outcome.name, headSha: outcome.headSha }] });
      setBranch(outcome.name);
      setSelected([]);
      onChange(undefined);
      const discovered = await getCommits(projectId, outcome.name, 1, signal);
      if (signal.aborted) return;
      setCommits(discovered);
      select([], discovered.scopeToken);
    });
  }
  return <>
    {!branches && <button type="button" className="button secondary" disabled={busy}
      onClick={() => void run(async signal => setBranches(await getBranches(projectId, 1, signal)))}>Browse branches</button>}
    {branches && <>
      <Field label="Branch">{binding => <select {...binding} value={branch} disabled={busy} onChange={event => choose(event.target.value)}>
        <option value="">Choose a branch</option>{branches.branches.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
      </select>}</Field>
      {branches.hasMore && <button type="button" className="button secondary" disabled={busy}
        onClick={() => void run(async signal => {
          const next = await getBranches(projectId, branches.page + 1, signal);
          if (!signal.aborted) setBranches({ ...next, branches: [...branches.branches, ...next.branches] });
        })}>More branches</button>}
      {status.status === 'ready' && status.data.github.branchWritesConfigured && <details>
        <summary>Create a branch</summary>
        <Field label="New branch name">{binding => <input {...binding} maxLength={255} value={newName} onChange={event => setNewName(event.target.value)} />}</Field>
        <Field label="Starting branch">{binding => <select {...binding} value={starting} onChange={event => setStarting(event.target.value)}>
          <option value="">{branches.defaultBranch} (repository default)</option>
          {branches.branches.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
        </select>}</Field>
        <button type="button" className="button secondary" disabled={busy || !newName.trim()} onClick={create}>Create GitHub branch</button>
      </details>}
    </>}
    {commits && <fieldset className="v2-option-field">
      <legend>Session commits</legend>
      <p className="v2-help">{selected.length} of 20 selected. Review the suggested commits for this session.</p>
      {commits.commits.length > 0 && <div className="v2-source-picker">{commits.commits.map(commit => <label key={commit.sha}>
        <input type="checkbox" checked={selected.includes(commit.sha)} disabled={busy || (!selected.includes(commit.sha) && selected.length >= 20)}
          onChange={event => select(event.target.checked ? [...selected, commit.sha] : selected.filter(item => item !== commit.sha))} />
        <span><strong dir="auto">{commit.subject}</strong><small><code>{commit.sha.slice(0, 7)}</code>
          {commit.suggested && ' · Suggested'}{commit.unverifiedHistory && ' · Unverified historical link'}</small></span>
      </label>)}</div>}
      {commits.hasMore && <button type="button" className="button secondary" disabled={busy} onClick={() => void run(async signal => {
        const next = await getCommits(projectId, branch, commits.page + 1, signal, commits.scopeToken);
        if (!signal.aborted) { setCommits({ ...next, commits: [...commits.commits, ...next.commits] }); select(selected, next.scopeToken); }
      })}>More commits</button>}
      {commits.truncated && <p className="v2-help">Showing the recent commit window.</p>}
    </fieldset>}
    {busy && <Loading>Loading GitHub context…</Loading>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="inline-error">{error}</p>}
  </>;
}

export function SessionGithubContext({ projectId, onChange }: {
  projectId: string; onChange: (selection: GitHubSelection | undefined) => void;
}) {
  const load = useCallback((signal: AbortSignal) => getGitHubRepository(projectId, signal), [projectId]);
  const { result, retry } = useResource(load);
  return <details className="v2-option-field">
    <summary>GitHub context</summary>
    {result.status === 'loading' && <Loading>Checking repository…</Loading>}
    {result.status === 'error' && <Failure message={result.error.message} retry={retry} />}
    {result.status === 'ready' && (result.data
      ? <><p>{result.data.owner}/{result.data.name}</p><Picker projectId={projectId} onChange={onChange} /></>
      : <p className="muted">No repository is connected to this project.</p>)}
  </details>;
}
