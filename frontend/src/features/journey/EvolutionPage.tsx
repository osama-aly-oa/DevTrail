import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Empty, Failure, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { dateLabel, formatDuration } from '../overview/data';
import { AiConsent } from '../sessions/AiConsent';
import { failureMessage } from '../v2/format';
import { generateEvolution, getEvolution } from './api';
import type { Evolution, JourneyActivity, SessionEvidence } from './api';
import { CalendarJourney } from './CalendarJourney';
import { JourneyCanvas } from './JourneyCanvas';
import { JourneyInspector, SavedEvidence, SourceLinks } from './JourneyInspector';

const generatedDate = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Istanbul', dateStyle: 'medium' });

type Stage = Evolution['stages'][number];

function stageDate(stage: Stage) {
  return stage.startDate === stage.endDate ? dateLabel(stage.startDate) : dateLabel(stage.startDate) + ' – ' + dateLabel(stage.endDate);
}

function matchesActivity(item: SessionEvidence, activity: JourneyActivity) {
  if (activity === 'learning') return Boolean(item.learning);
  if (activity === 'challenges') return item.challenges.length > 0;
  return true;
}

function EvolutionInspector({ stage, number, activity, close }: { stage: Stage; number: number; activity: JourneyActivity; close: () => void }) {
  const dates = stageDate(stage);
  const minutes = stage.recordedMinutes === null ? 'No time recorded' : formatDuration(stage.recordedMinutes) + ' recorded';
  const historical = stage.sources.filter(source => source.state !== 'available');
  const available = new Set(stage.currentSources.map(source => source.id));
  const accomplishments = new Map<string, Set<string>>();
  if (activity === 'all') for (const { text, sessionIds } of stage.accomplishments) {
    if (sessionIds.some(id => !available.has(id))) continue;
    accomplishments.set(text, new Set([...(accomplishments.get(text) ?? []), ...sessionIds]));
  }
  return <JourneyInspector title={stage.title} details={dates + ' · ' + minutes} number={number} close={close}>
    {activity === 'all' && <p className="journey-stage-summary">{stage.summary}</p>}
    {accomplishments.size > 0 && <section className="journey-evidence" data-kind="work">
      <h3>Accomplishments</h3>
      <ul>{[...accomplishments].map(([text, ids]) => <li key={text}>
        <p>{text}</p><div className="journey-inspector-links">{[...ids].map(id => <Link key={id} to={'/sessions/' + id}>Session {id}</Link>)}</div>
      </li>)}</ul>
    </section>}
    <SavedEvidence items={stage.currentSources} activity={activity} omitWork={accomplishments.size > 0} />
    <section className="journey-sources">
      <h3>Original sessions</h3>
      <SourceLinks items={stage.currentSources} />
      {activity === 'all' && historical.length > 0 && <ul>{historical.map(source => <li key={source.sessionId}>{source.state !== 'unavailable'
        ? <Link to={'/sessions/' + source.sessionId}>Session {source.sessionId}{source.state === 'moved' ? ' · moved' : ''}</Link>
        : <p>Session {source.sessionId} · unavailable</p>}</li>)}</ul>}
    </section>
  </JourneyInspector>;
}

function Result({ projectId, initial, activity }: { projectId: string; initial: Evolution; activity: JourneyActivity }) {
  const [result, setResult] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const initialLast = initial.stages.at(-1)?.id;
  const [center, setCenter] = useState(initialLast ? { key: initialLast } : undefined);
  const request = useRef<AbortController | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const stages = useMemo(() => result.stages.flatMap(stage => {
    const currentSources = stage.currentSources.filter(item => matchesActivity(item, activity));
    if (currentSources.length === 0 && activity !== 'all') return [];
    const timed = currentSources.flatMap(item => item.recordedMinutes === null ? [] : [item.recordedMinutes]);
    return [{ ...stage, currentSources, recordedMinutes: timed.length ? timed.reduce((sum, minutes) => sum + minutes, 0) : null }];
  }), [result.stages, activity]);
  const current = stages.at(-1)?.id ?? null;
  const activeCenter = useMemo(() => center && stages.some(stage => stage.id === center.key) ? center : current ? { key: current } : undefined,
    [center, stages, current]);
  const select = useCallback((key: string, button: HTMLButtonElement) => {
    opener.current = button;
    setSelected(key);
  }, []);
  const items = useMemo(() => stages.map(stage => {
    const relevant = stage.currentSources;
    const evidence = [activity === 'all' || activity === 'sessions' ? 'work' : '',
      activity !== 'sessions' && activity !== 'challenges' && relevant.some(source => source.learning) ? 'learning' : '',
      activity !== 'sessions' && activity !== 'learning' && relevant.some(source => source.challenges.length) ? 'challenge' : ''].filter(Boolean);
    const preview = activity === 'learning' ? relevant[0]?.learning ?? undefined : activity === 'challenges' ? relevant[0]?.challenges[0]
      : activity === 'sessions' ? relevant[0]?.work : stage.summary;
    return { key: stage.id, title: stage.title, date: stageDate(stage), preview, evidence,
      concepts: activity === 'all' || activity === 'sessions' ? [...new Set(relevant.flatMap(source => source.concepts))].slice(0, 3) : [],
      minutes: stage.recordedMinutes, count: relevant.length };
  }), [stages, activity]);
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
  const dayLink = '/journey?' + new URLSearchParams({ mode: 'daily', projectId, ...(activity === 'all' ? {} : { activity }) });
  const stage = stages.find(item => item.id === selected);
  function dismiss() { setSelected(''); opener.current?.focus(); }
  return <>
    <div className="evolution-state">
      <div>
        <h2>{result.stages.length ? 'Saved project stages' : 'Chronological history'}</h2>
        {result.status === 'outdated' && <p role="status">This Evolution is outdated. Finalized session history changed.</p>}
        {result.status === 'current' && result.generatedAt && <p role="status">Generated {generatedDate.format(new Date(result.generatedAt))}</p>}
        {!result.eligibility.eligible && <p>{result.eligibility.reason === 'AI_UNAVAILABLE' ? 'AI generation is unavailable.'
          : result.eligibility.reason === 'UNVERIFIED_PRIVATE_SOURCE' ? 'Some historical private sources cannot be verified.'
            : 'Finalize at least three documented sessions across two days to generate stages.'}</p>}
        {result.status === 'empty' && result.eligibility.eligible && <p>Mock AI groups finalized sessions in this project into stages.</p>}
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
    {items.length ? <JourneyCanvas key={activity} items={items} first={items[0]?.key} current={current} center={activeCenter} selected={selected} onSelect={select}
      onFirst={() => { if (items[0]) setCenter({ key: items[0].key }); }}
      onLatest={() => { if (current) setCenter({ key: current }); }}
      inspector={stage && <EvolutionInspector key={stage.id} stage={stage} number={stages.indexOf(stage) + 1} activity={activity} close={dismiss} />} />
      : result.stages.length ? <Empty title="No matching activity in the saved stages" />
        : <CalendarJourney key={activity} mode="daily" projectId={projectId} activity={activity} />}
  </>;
}

export function EvolutionPage({ projectId, activity }: { projectId: string; activity: JourneyActivity }) {
  const load = useCallback((signal: AbortSignal) => getEvolution(projectId, signal), [projectId]);
  const { result, retry } = useResource(load);
  if (result.status === 'loading') return <Loading>Loading saved Evolution…</Loading>;
  if (result.status === 'error') return <Failure message={result.error.message} retry={retry} />;
  return <Result key={projectId} initial={result.data} projectId={projectId} activity={activity} />;
}
