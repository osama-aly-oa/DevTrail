import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { ChevronDown, GitBranch, GitFork } from 'lucide-react';
import { Field, Failure, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { failureMessage } from '../v2/format';
import { createGitHubBranch, getBranches, getCommits, getGitHubRepository, getIntegrationStatus } from './api';
import type { BranchPage, CommitPage, GitHubSelection, SavedContext } from './api';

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
  const [retryDiscovery, setRetryDiscovery] = useState<{ suggest: boolean }>();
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
  async function discover(name: string, suggest: boolean, signal: AbortSignal) {
    setRetryDiscovery(undefined);
    try {
      const result = await getCommits(projectId, name, 1, signal);
      if (signal.aborted) return;
      setCommits(result);
      select(suggest ? result.commits.filter(commit => commit.suggested).slice(0, 20).map(commit => commit.sha) : [], result.scopeToken);
    } catch (failure) {
      if (!signal.aborted) setRetryDiscovery({ suggest });
      throw failure;
    }
  }
  function choose(name: string) {
    setBranch(name);
    setCommits(undefined);
    setMessage('');
    setError('');
    setRetryDiscovery(undefined);
    select([], '');
    if (!name) return;
    void run(signal => discover(name, true, signal));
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
      setCommits(undefined);
      select([], '');
      await discover(outcome.name, false, signal);
    });
  }
  const orderedCommits = commits ? [...commits.commits].sort((first, second) => Number(second.suggested) - Number(first.suggested)) : [];
  return <div className="studio-github-picker">
    {!branches && <button type="button" className="button secondary" disabled={busy}
      onClick={() => void run(async signal => setBranches(await getBranches(projectId, 1, signal)))}>Browse branches</button>}
    {branches && <>
      <Field label="Branch">{binding => <select {...binding} value={branch} disabled={busy} onChange={event => choose(event.target.value)}>
        <option value="">Choose a branch</option>{branches.branches.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}
      </select>}</Field>
      {branches.hasMore && <button type="button" className="button secondary" disabled={busy}
        onClick={() => void run(async signal => {
          const next = await getBranches(projectId, branches.page + 1, signal);
          if (!signal.aborted) setBranches({ ...next, branches: [...new Map([...branches.branches, ...next.branches]
            .map(item => [item.name, item])).values()] });
        })}>More branches</button>}
      {branches.truncated && <p className="v2-help">Showing the first available pages of branches.</p>}
      {status.status === 'ready' && status.data.github.branchWritesConfigured && <details className="studio-branch-create">
        <summary><GitBranch size={15} aria-hidden="true" /> <span>Create a branch</span></summary>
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
      <div className="studio-commit-meta">
        <p className="v2-help" role="status">{selected.length} of 20 selected</p>
        {commits.headSha && <p className="v2-help">Head <code>{commits.headSha.slice(0, 7)}</code></p>}
      </div>
      {orderedCommits.length ? <>
        <div className="studio-commit-actions">
          <button className="text-link" type="button" disabled={busy || selected.length === 0} onClick={() => select([])}>Clear selection</button>
        </div>
        <div className="v2-source-picker">{orderedCommits.map(commit => <label key={commit.sha}>
        <input type="checkbox" checked={selected.includes(commit.sha)} disabled={busy || (!selected.includes(commit.sha) && selected.length >= 20)}
          onChange={event => select(event.target.checked ? [...selected, commit.sha] : selected.filter(item => item !== commit.sha))} />
        <span><strong dir="auto">{commit.subject}</strong><small><code>{commit.sha.slice(0, 7)}</code>
          {commit.suggested ? ' · Suggested' : ' · Previously documented'}{commit.unverifiedHistory && ' · Unverified historical link'}</small></span>
        </label>)}</div>
      </> : <p className="v2-help">No commits were returned for this branch.</p>}
      {commits.hasMore && <button type="button" className="button secondary" disabled={busy} onClick={() => void run(async signal => {
        const next = await getCommits(projectId, branch, commits.page + 1, signal, commits.scopeToken);
        if (!signal.aborted) {
          setCommits({ ...next, commits: [...new Map([...commits.commits, ...next.commits].map(item => [item.sha, item])).values()] });
          select(selected, next.scopeToken);
        }
      })}>More commits</button>}
      {commits.truncated && <p className="v2-help">Showing the recent commit window.</p>}
    </fieldset>}
    {busy && <Loading>Loading GitHub context…</Loading>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="inline-error">{error}</p>}
    {retryDiscovery && <button className="button secondary" type="button" disabled={busy}
      onClick={() => void run(signal => discover(branch, retryDiscovery.suggest, signal))}>Retry commit discovery</button>}
  </div>;
}

function RepositoryContext({ projectId, onChange }: { projectId: string; onChange: (selection: GitHubSelection | undefined) => void }) {
  const load = useCallback((signal: AbortSignal) => getGitHubRepository(projectId, signal), [projectId]);
  const { result, retry } = useResource(load);
  if (result.status === 'loading') return <Loading>Checking repository…</Loading>;
  if (result.status === 'error') return <Failure message={result.error.message} retry={retry} />;
  if (!result.data) return <p className="v2-help">No repository is connected. Connect one from the project's GitHub tab to attach commits.</p>;
  if (!result.data.repositoryId) return <p className="v2-help">Reconnect the repository from the project's GitHub tab to verify its identity.</p>;
  return <>
    <p className="studio-repository" dir="auto">{result.data.owner}/{result.data.name}</p>
    <Picker projectId={projectId} onChange={onChange} />
  </>;
}

export function SessionGithubContext({ projectId, selection, savedContext, detailsRef, onChange }: {
  projectId: string; selection?: GitHubSelection; savedContext?: SavedContext;
  detailsRef?: RefObject<HTMLDetailsElement | null>;
  onChange: (selection: GitHubSelection | undefined) => void;
}) {
  const [opened, setOpened] = useState(false);
  return <details ref={detailsRef} className="studio-tool" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary><GitFork size={19} aria-hidden="true" /> <span><span>GitHub context</span>
      <small>{selection ? `${selection.commitShas.length} ${selection.commitShas.length === 1 ? 'commit' : 'commits'} selected` :
        savedContext ? 'Saved branch and commits available' : 'Attach a branch and relevant commits'}</small>
      </span><ChevronDown size={16} aria-hidden="true" /></summary>
    {opened && <div className="studio-tool-body">
      {savedContext && <div className="studio-saved-context">
        <h3>Saved context</h3>
        <p dir="auto">{savedContext.owner}/{savedContext.name}{savedContext.branch && ' · ' + savedContext.branch}</p>
        {savedContext.commits.length > 0 && <ul>
          {savedContext.commits.map(commit => <li key={commit.sha} dir="auto"><code>{commit.sha.slice(0, 7)}</code> {commit.subject}</li>)}
        </ul>}
      </div>}
      {projectId ? <RepositoryContext projectId={projectId} onChange={onChange} /> : <p className="v2-help">Choose a project to browse its repository.</p>}
    </div>}
  </details>;
}
