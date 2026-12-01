import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Failure, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { dateLabel, formatDuration } from '../overview/data';
import { AiConsent } from '../sessions/AiConsent';
import { failureMessage } from '../v2/format';
import { generateEvolution, getEvolution } from './api';
import type { Evolution } from './api';
import { JourneyCanvas } from './JourneyCanvas';

function Result({ projectId, initial }: { projectId: string; initial: Evolution }) {
  const [result, setResult] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [center, setCenter] = useState<{ key: string }>();
  const request = useRef<AbortController | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const close = useRef<HTMLButtonElement>(null);
  const current = result.stages.at(-1)?.id ?? null;
  const select = useCallback((key: string) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelected(key);
  }, []);
  const items = useMemo(() => result.stages.map(stage => ({ key: stage.id, title: stage.title,
    minutes: stage.recordedMinutes, count: stage.sources.length })), [result.stages]);
  useEffect(() => { if (selected) close.current?.focus(); }, [selected]);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible' || request.current) return;
      const controller = new AbortController();
      request.current = controller;
      void getEvolution(projectId, controller.signal).then(value => { if (!controller.signal.aborted) setResult(value); }, () => {})
        .finally(() => { if (request.current === controller) request.current = null; });
    };
    document.addEventListener('visibilitychange', check);
    return () => { document.removeEventListener('visibilitychange', check); request.current?.abort(); };
  }, [projectId]);
  async function generate() {
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setError('');
    setBusy(true);
    try { setResult(await generateEvolution(projectId, result.revision, controller.signal)); }
    catch (failure) {
      if (!controller.signal.aborted) {
        setError(failureMessage(failure));
        try { setResult(await getEvolution(projectId, controller.signal)); } catch { /* The previous view is still available. */ }
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const dayLink = '/journey?mode=daily&projectId=' + projectId;
  const stage = result.stages.find(item => item.id === selected);
  function dismiss() { setSelected(''); opener.current?.focus(); }
  return <>
    <div className="surface v2-feature-panel">
      {result.status === 'outdated' && <p role="status">This Evolution is outdated. Finalized session history changed.</p>}
      {!result.eligibility.eligible && <p>{result.eligibility.reason === 'AI_UNAVAILABLE' ? 'AI generation is unavailable.'
        : result.eligibility.reason === 'UNVERIFIED_PRIVATE_SOURCE' ? 'Some historical private sources cannot be verified.'
          : 'Add more documented finalized sessions to generate meaningful stages.'}</p>}
      {result.status === 'empty' && <p>No Project Evolution has been generated.</p>}
      <div className="v2-row-actions">
        <button className="button primary" type="button" disabled={!result.eligibility.eligible || busy}
          onClick={() => void generate()}>{result.stages.length ? 'Refresh Evolution' : 'Generate Evolution'}</button>
        <Link className="button secondary" to={dayLink}>View chronological Journey</Link>
        {busy && <button type="button" onClick={() => { request.current?.abort(); setBusy(false); }}>Cancel generation</button>}
      </div>
      {busy && <Loading>Generating Evolution…</Loading>}
      {error && <p role="alert" className="inline-error">{error}</p>}
      {result.eligibility.eligible && <AiConsent projectId={projectId} purpose="projectEvolution" />}
    </div>
    {items.length > 0 && <JourneyCanvas items={items} first={items[0]?.key} current={current} center={center} selected={selected} onSelect={select}
      onFirst={() => { if (items[0]) setCenter({ key: items[0].key }); }}
      onLatest={() => { if (current) setCenter({ key: current }); }}
      inspector={stage && <aside className="journey-inspector" aria-label="Station inspector" onKeyDown={event => { if (event.key === 'Escape') dismiss(); }}>
        <button type="button" ref={close} className="text-link" onClick={dismiss}>Close inspector</button>
        <h2>{stage.title}</h2>
        <p>{dateLabel(stage.startDate)} – {dateLabel(stage.endDate)} · {stage.recordedMinutes === null ? 'No time recorded' : formatDuration(stage.recordedMinutes)}</p>
        <p>{stage.summary}</p>
        {stage.accomplishments.length > 0 && <><h3>Accomplishments</h3><ul>{stage.accomplishments.map((item, index) => <li key={index}>{item.text}</li>)}</ul></>}
        {stage.concepts.length > 0 && <><h3>Applied concepts</h3><ul>{stage.concepts.map((item, index) => <li key={index}>{item.text}</li>)}</ul></>}
        <h3>Original sessions</h3>
        <ul>{stage.sources.map(source => <li key={source.sessionId}>{source.state !== 'unavailable'
          ? <Link className="text-link" to={'/sessions/' + source.sessionId}>Session {source.sessionId}{source.state === 'moved' ? ' · moved' : ''}</Link>
          : 'Session ' + source.sessionId + ' · unavailable'}</li>)}</ul>
      </aside>} />}
  </>;
}

export function EvolutionPage({ projectId }: { projectId: string }) {
  const load = useCallback((signal: AbortSignal) => getEvolution(projectId, signal), [projectId]);
  const { result, retry } = useResource(load);
  if (result.status === 'loading') return <Loading>Loading saved Evolution…</Loading>;
  if (result.status === 'error') return <Failure message={result.error.message} retry={retry} />;
  return <Result key={projectId} initial={result.data} projectId={projectId} />;
}
