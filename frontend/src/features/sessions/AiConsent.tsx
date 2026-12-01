import { useCallback, useState } from 'react';
import { useResource } from '../../shared/useResource';
import { getGitHubRepository } from '../github/api';
import { failureMessage } from '../v2/format';
import { getConsents, setConsent } from './ai';
import type { AiPurpose } from './ai';

export function AiConsent({ projectId, purpose, marked, onMark }: {
  projectId: string; purpose: AiPurpose; marked?: boolean; onMark?: (value: string | undefined) => void;
}) {
  const load = useCallback(async (signal: AbortSignal) => {
    const [repo, grants] = await Promise.all([getGitHubRepository(projectId, signal), getConsents(projectId, signal)]);
    return { repo, grants };
  }, [projectId]);
  const { result, retry } = useResource(load);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  if (result.status === 'error') return <div role="status">Could not load the repository authorization.
    <button type="button" className="text-link" onClick={retry}>Retry</button></div>;
  if (result.status !== 'ready' || !result.data.repo?.isPrivate || !result.data.repo.repositoryId) return null;
  const { repo, grants } = result.data;
  const repositoryId = result.data.repo.repositoryId;
  const grant = grants.some(item => item.purpose === purpose && item.repositoryId === repositoryId &&
    item.revokedAt === null && item.disclosureVersion === 'openai-private-v1');
  const use = purpose === 'projectEvolution' ? 'Project Evolution' : 'session documentation';
  async function change(allow: boolean) {
    setBusy(true);
    setFailure('');
    try { await setConsent(projectId, repositoryId!, purpose, allow); retry(); }
    catch (error) { setFailure(failureMessage(error)); }
    finally { setBusy(false); }
  }
  return <div className="v2-option-field">
    <p>Private source {repo.owner}/{repo.name}. Authorizing this use allows selected evidence to be sent to OpenAI for {use}.
      Provider retention depends on the configured OpenAI account. You can revoke access for later requests.</p>
    {onMark && <label><input type="checkbox" checked={marked} onChange={event => onMark(event.target.checked ? repositoryId! : undefined)} />
      My notes contain content from this repository</label>}
    {grant ? <button type="button" className="button secondary" disabled={busy} onClick={() => void change(false)}>Revoke AI authorization</button>
      : <button type="button" className="button secondary" disabled={busy} onClick={() => void change(true)}>Authorize private content for {use}</button>}
    {failure && <p role="alert" className="inline-error">{failure}</p>}
  </div>;
}
