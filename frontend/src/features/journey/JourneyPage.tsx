import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { isId } from '../../shared/domain';
import { Empty, Failure, Field, Loading, PageHeader } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { getProjectOptions } from '../projects/api';
import { dateLabel, formatDuration, shiftDate } from '../overview/data';
import { failureMessage } from '../v2/format';
import { getJourney, getStation } from './api';
import type { JourneyPageData, JourneyScope, Station } from './api';
import { JourneyCanvas } from './JourneyCanvas';
import { EvolutionPage } from './EvolutionPage';

function Inspector({ scope, station, close }: { scope: JourneyScope; station: Station; close: () => void }) {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => getStation(scope, station.key, offset, signal), [scope, station.key, offset]);
  const { result, retry } = useResource(load);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeButton.current?.focus(); }, []);
  return <aside className="journey-inspector" aria-label="Station inspector"
    onKeyDown={event => { if (event.key === 'Escape') close(); }}>
    <button type="button" className="text-link" ref={closeButton} onClick={close}>Close inspector</button>
    <h2>{dateLabel(station.startDate)}{station.endDate === station.startDate ? '' : ' – ' + dateLabel(station.endDate)}</h2>
    <p>{station.finalizedSessionCount} finalized · {station.recordedMinutes === null ? 'No time recorded' : formatDuration(station.recordedMinutes)}</p>
    <ul>{station.highlights.map(({ kind, text, sessionId }) => <li key={kind + sessionId}>
      <Link className="text-link" to={'/sessions/' + sessionId}>{kind === 'concept' ? 'Applied concepts' : kind === 'learning' ? 'Learning' : 'Work'}</Link>
      <p>{text}</p>
    </li>)}</ul>
    <h3>Original sessions</h3>
    {result.status === 'loading' && <Loading>Loading sessions…</Loading>}
    {result.status === 'error' && <Failure message={result.error.message} retry={retry} />}
    {result.status === 'ready' && <>
      <ul>{result.data.data.items.map(item => <li key={item.id}>
        <Link className="text-link" to={'/sessions/' + item.id}>{item.title ?? 'Session · ' + dateLabel(item.sessionDate)}</Link>
      </li>)}</ul>
      {offset > 0 && <button type="button" className="text-link" onClick={() => setOffset(offset - result.data.pagination.limit)}>Previous sessions</button>}
      {result.data.pagination.hasMore && <button type="button" className="text-link" onClick={() => setOffset(offset + result.data.pagination.limit)}>More sessions</button>}
    </>}
  </aside>;
}

function LoadedJourney({ scope, initial }: { scope: JourneyScope; initial: JourneyPageData }) {
  const [data, setData] = useState(initial);
  const [selected, setSelected] = useState('');
  const [center, setCenter] = useState(initial.currentStationKey ? { key: initial.currentStationKey } : undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const openFrom = useRef<HTMLElement | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const select = useCallback((key: string) => {
    openFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSelected(key);
  }, []);
  const items = useMemo(() => data.stations.map(station => ({
    key: station.key, title: scope.mode === 'weekly' ? 'Week of ' + dateLabel(station.key) : dateLabel(station.key),
    count: station.finalizedSessionCount, minutes: station.recordedMinutes,
  })), [data.stations, scope.mode]);

  async function move(direction: 'before' | 'after' | 'first' | 'latest') {
    const key = direction === 'first' ? data.firstStationKey : direction === 'latest' ? data.currentStationKey : null;
    if (key && data.stations.some(station => station.key === key)) { setCenter({ key }); return; }
    const cursor = direction === 'before' ? { before: data.nextBefore ?? undefined }
      : direction === 'after' ? { after: data.nextAfter ?? undefined }
      : direction === 'first' && key ? { before: shiftDate(key, scope.mode === 'weekly' ? 7 : 1) } : undefined;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setError('');
    setBusy(true);
    try {
      const page = await getJourney(scope, controller.signal, cursor);
      if (controller.signal.aborted) return;
      if (direction === 'first' || direction === 'latest') { setData(page); setSelected(''); }
      else setData({ ...page, stations: direction === 'before' ? [...page.stations, ...data.stations] : [...data.stations, ...page.stations],
        nextBefore: direction === 'before' ? page.nextBefore : data.nextBefore,
        nextAfter: direction === 'after' ? page.nextAfter : data.nextAfter });
      const anchor = key ?? (direction === 'before' ? data.stations[0]?.key : data.stations.at(-1)?.key);
      if (anchor) setCenter({ key: anchor });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failureMessage(failure));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const inspected = data.stations.find(station => station.key === selected);
  if (!items.length) return <Empty title="No finalized sessions in this Journey"><Link className="button primary" to="/sessions/new">New Session</Link></Empty>;
  return <>
    <JourneyCanvas items={items} first={data.firstStationKey} current={data.currentStationKey} selected={selected} center={center} onSelect={select}
      onFirst={() => void move('first')} onLatest={() => void move('latest')}
      inspector={inspected && <Inspector key={inspected.key} scope={scope} station={inspected}
        close={() => { setSelected(''); openFrom.current?.focus(); }} />} />
    <div className="journey-tools">
      {data.nextBefore && <button type="button" disabled={busy} onClick={() => void move('before')}>Load earlier stations</button>}
      {data.nextAfter && <button type="button" disabled={busy} onClick={() => void move('after')}>Load later stations</button>}
    </div>
    {error && <p role="alert" className="inline-error">{error}</p>}
  </>;
}

export function JourneyPage() {
  const [query, setQuery] = useSearchParams();
  const rawProject = query.get('projectId') ?? '';
  const projectId = isId(rawProject) ? rawProject : undefined;
  const evolution = query.get('mode') === 'evolution';
  const mode = query.get('mode') === 'weekly' ? 'weekly' : 'daily';
  const scope = useMemo<JourneyScope>(() => ({ mode, projectId }), [mode, projectId]);
  const load = useCallback((signal: AbortSignal) => getJourney(scope, signal), [scope]);
  const { result, retry } = useResource(load);
  const refresh = useRef(retry);
  useEffect(() => { refresh.current = retry; }, [retry]);
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') refresh.current(); };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  const { result: projects } = useResource(getProjectOptions);
  function change(next: { mode?: string; projectId?: string }) {
    const params = new URLSearchParams({ mode: next.mode ?? (evolution ? 'evolution' : mode) });
    const id = next.projectId ?? projectId;
    if (id) params.set('projectId', id);
    setQuery(params);
  }
  return <>
    <PageHeader title="Development Journey" description="Explore your finalized work by day, week, or project stage." />
    <div className="journey-modes">
      {(['daily', 'weekly', 'evolution'] as const).map(value => <button key={value} type="button" aria-pressed={(evolution ? 'evolution' : mode) === value}
        className={'button ' + ((evolution ? 'evolution' : mode) === value ? 'primary' : 'secondary')} onClick={() => change({ mode: value })}>
        {value === 'daily' ? 'Daily' : value === 'weekly' ? 'Weekly' : 'Project Evolution'}
      </button>)}
      <Field label="Project">{binding => <select {...binding} value={projectId ?? ''} onChange={event => change({ projectId: event.target.value })}>
        <option value="">All Projects</option>
        {projects.status === 'ready' && projects.data.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}
      </select>}</Field>
    </div>
    {evolution ? projectId ? <EvolutionPage key={projectId} projectId={projectId} /> : <Empty title="Select a project to view its Evolution." />
      : result.status === 'loading' ? <Loading>Loading Journey…</Loading>
      : result.status === 'error' ? <Failure message={result.error.message} retry={retry} />
      : <LoadedJourney key={mode + '/' + rawProject} scope={scope} initial={result.data} />}
  </>;
}
