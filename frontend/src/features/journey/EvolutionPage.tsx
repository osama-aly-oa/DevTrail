import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Failure, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { dateLabel, formatDuration } from '../overview/data';
import { AiConsent } from '../sessions/AiConsent';
import { failureMessage } from '../v2/format';
import { generateEvolution, getEvolution } from './api';
import type { Evolution } from './api';
import { CalendarJourney } from './CalendarJourney';
import { JourneyCanvas } from './JourneyCanvas';
import { JourneyInspector } from './JourneyInspector';

const generatedDate = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Istanbul', dateStyle: 'medium' });

function EvolutionInspector({ stage, close }: { stage: Evolution['stages'][number]; close: () => void }) {
  const dates = stage.startDate === stage.endDate ? dateLabel(stage.startDate) : dateLabel(stage.startDate) + ' – ' + dateLabel(stage.endDate);
  const minutes = stage.recordedMinutes === null ? 'No time recorded' : formatDuration(stage.recordedMinutes) + ' recorded';
  const groups = [['Accomplishments', stage.accomplishments], ['Applied concepts', stage.concepts]] as const;
  return <JourneyInspector title={stage.title} details={dates + ' · ' + minutes} close={close}>
    <p className="journey-stage-summary">{stage.summary}</p>
    {groups.map(([label, items]) => items.length > 0 && <section className="journey-evidence" key={label}>
      <h3>{label}</h3>
      <ul>{items.map((item, index) => <li key={index}>
        <p>{item.text}</p>
        <div className="journey-inspector-links">{item.sessionIds.map(id => {
          const source = stage.sources.find(source => source.sessionId === id);
          return source && source.state !== 'unavailable' && <Link key={id} className="text-link" to={'/sessions/' + id}>Session {id}</Link>;
        })}</div>
      </li>)}</ul>
    </section>)}
    <section className="journey-sources">
      <h3>Original sessions</h3>
      <ul>{stage.sources.map(source => <li key={source.sessionId}>{source.state !== 'unavailable'
        ? <Link to={'/sessions/' + source.sessionId}>Session {source.sessionId}{source.state === 'moved' ? ' · moved' : ''}</Link>
        : <p>Session {source.sessionId} · unavailable</p>}</li>)}</ul>
    </section>
  </JourneyInspector>;
}

function Result({ projectId, initial }: { projectId: string; initial: Evolution }) {
  const [result, setResult] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const initialLast = initial.stages.at(-1)?.id;
  const [center, setCenter] = useState(initialLast ? { key: initialLast } : undefined);
  const request = useRef<AbortController | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const current = result.stages.at(-1)?.id ?? null;
  const select = useCallback((key: string, button: HTMLButtonElement) => {
    opener.current = button;
    setSelected(key);
  }, []);
  const items = useMemo(() => result.stages.map(stage => ({ key: stage.id, title: stage.title, preview: stage.summary,
    minutes: stage.recordedMinutes, count: stage.sources.length })), [result.stages]);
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
    try {
      const updated = await generateEvolution(projectId, result.revision, controller.signal);
      if (controller.signal.aborted) return;
      setResult(updated);
      setSelected('');
      const last = updated.stages.at(-1)?.id;
      if (last) setCenter({ key: last });
    }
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
    <div className="surface evolution-state">
      <div>
        <h2>{items.length ? 'Saved project stages' : 'Chronological history'}</h2>
        {result.status === 'outdated' && <p role="status">This Evolution is outdated. Finalized session history changed.</p>}
        {result.status === 'current' && result.generatedAt && <p role="status">Generated {generatedDate.format(new Date(result.generatedAt))}</p>}
        {!result.eligibility.eligible && <p>{result.eligibility.reason === 'AI_UNAVAILABLE' ? 'AI generation is unavailable.'
          : result.eligibility.reason === 'UNVERIFIED_PRIVATE_SOURCE' ? 'Some historical private sources cannot be verified.'
            : 'Finalize at least three documented sessions across two days to generate stages.'}</p>}
        {result.status === 'empty' && result.eligibility.eligible && <p>Generate stages from the finalized sessions in this project.</p>}
      </div>
      <div className="evolution-actions">
        <button className="button primary" type="button" disabled={!result.eligibility.eligible || busy}
          onClick={() => void generate()}>{result.stages.length ? 'Refresh Evolution' : 'Generate Evolution'}</button>
        <Link className="button secondary" to={dayLink}>View chronological Journey</Link>
        {busy && <button className="button secondary" type="button" onClick={() => {
          const controller = request.current;
          request.current = null;
          controller?.abort();
          setBusy(false);
        }}>Cancel generation</button>}
      </div>
      {busy && <Loading>Generating Evolution…</Loading>}
      {error && <p role="alert" className="inline-error">{error}</p>}
      {result.eligibility.eligible && <AiConsent projectId={projectId} purpose="projectEvolution" />}
    </div>
    {items.length ? <JourneyCanvas items={items} first={items[0]?.key} current={current} center={center} selected={selected} onSelect={select}
      onFirst={() => { if (items[0]) setCenter({ key: items[0].key }); }}
      onLatest={() => { if (current) setCenter({ key: current }); }}
      inspector={stage && <EvolutionInspector key={stage.id} stage={stage} close={dismiss} />} />
      : <CalendarJourney mode="daily" projectId={projectId} />}
  </>;
}

export function EvolutionPage({ projectId }: { projectId: string }) {
  const load = useCallback((signal: AbortSignal) => getEvolution(projectId, signal), [projectId]);
  const { result, retry } = useResource(load);
  if (result.status === 'loading') return <Loading>Loading saved Evolution…</Loading>;
  if (result.status === 'error') return <Failure message={result.error.message} retry={retry} />;
  return <Result key={projectId} initial={result.data} projectId={projectId} />;
}
