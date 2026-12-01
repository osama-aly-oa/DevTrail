import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Empty, Failure, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { dateLabel, formatDuration, shiftDate } from '../overview/data';
import { failureMessage } from '../v2/format';
import { getJourney, getStation } from './api';
import type { JourneyPageData, JourneyScope, Station } from './api';
import { JourneyCanvas } from './JourneyCanvas';
import { JourneyInspector } from './JourneyInspector';

const fullDate = new Intl.DateTimeFormat('en', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const highlightGroups = [['work', 'Documented work'], ['learning', 'Learning'], ['concept', 'Applied concepts']] as const;

function stationDate(station: Station) {
  if (station.startDate === station.endDate) return dateLabel(station.startDate, fullDate);
  return dateLabel(station.startDate, station.startDate.slice(0, 4) === station.endDate.slice(0, 4) ? undefined : fullDate)
    + ' – ' + dateLabel(station.endDate, fullDate);
}

function CalendarInspector({ scope, station, close }: { scope: JourneyScope; station: Station; close: () => void }) {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => getStation(scope, station.key, offset, signal), [scope, station.key, offset]);
  const { result, retry } = useResource(load);
  const count = station.finalizedSessionCount;
  const time = station.recordedMinutes === null ? 'No time recorded' : formatDuration(station.recordedMinutes) + ' recorded';
  const details = `${count} ${count === 1 ? 'session' : 'sessions'} · ${time}`;
  const historyUrl = '/sessions?' + new URLSearchParams({ status: 'final', from: station.startDate, to: station.endDate,
    ...(scope.projectId ? { projectId: scope.projectId } : {}) });

  return <JourneyInspector title={stationDate(station)} details={details} close={close}>
    {highlightGroups.map(([kind, title]) => {
      const items = station.highlights.filter(item => item.kind === kind);
      return items.length > 0 && <section className="journey-evidence" key={kind}>
        <h3>{title}</h3>
        <ul>{items.map(item => <li key={item.sessionId}>
          <Link to={'/sessions/' + item.sessionId}>{item.text}</Link>
        </li>)}</ul>
      </section>;
    })}
    <section className="journey-sources">
      <h3>Original sessions</h3>
      {result.status === 'loading' && <Loading>Loading sessions…</Loading>}
      {result.status === 'error' && <Failure message={result.error.message} retry={retry} />}
      {result.status === 'ready' && <>
        <ul>{result.data.data.items.map(item => <li key={item.id}>
          <Link to={'/sessions/' + item.id}>
            <strong>{item.title ?? 'Untitled session'}</strong>
            <span>{dateLabel(item.sessionDate)}{item.recordedMinutes === null ? '' : ' · ' + formatDuration(item.recordedMinutes)}</span>
          </Link>
        </li>)}</ul>
        <div className="journey-inspector-links">
          {offset > 0 && <button type="button" className="text-link" onClick={() => setOffset(offset - result.data.pagination.limit)}>Previous sessions</button>}
          {result.data.pagination.hasMore && <button type="button" className="text-link" onClick={() => setOffset(offset + result.data.pagination.limit)}>More sessions</button>}
          <Link className="text-link" to={historyUrl}>View session list</Link>
        </div>
      </>}
    </section>
  </JourneyInspector>;
}

type Direction = 'before' | 'after' | 'first' | 'latest';

function LoadedJourney({ scope, initial }: { scope: JourneyScope; initial: JourneyPageData }) {
  const [{ data, firstIndex }, setHistory] = useState({ data: initial, firstIndex: 0 });
  const [selected, setSelected] = useState('');
  const [center, setCenter] = useState(initial.currentStationKey ? { key: initial.currentStationKey } : undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; direction: Direction }>();
  const openFrom = useRef<HTMLButtonElement | null>(null);
  const request = useRef<AbortController | null>(null);
  const latest = useRef(initial);
  const applyRefresh = useEffectEvent((page: JourneyPageData) => {
    const selectedIndex = page.stations.findIndex(station => station.key === selected);
    const anchorIndex = selectedIndex >= 0 ? selectedIndex : page.stations.findIndex(station =>
      data.stations.some(previous => previous.key === station.key));
    const previousIndex = data.stations.findIndex(station => station.key === page.stations[anchorIndex]?.key);
    setHistory({ data: page, firstIndex: previousIndex < 0 ? 0 : firstIndex + previousIndex - anchorIndex });
    if (selectedIndex < 0) setSelected('');
    if (previousIndex < 0) setCenter(page.currentStationKey ? { key: page.currentStationKey } : undefined);
  });
  useEffect(() => {
    function refresh() {
      if (document.visibilityState !== 'visible' || request.current) return;
      const controller = new AbortController();
      request.current = controller;
      void getJourney(scope, controller.signal).then(page => {
        if (controller.signal.aborted || JSON.stringify(page) === JSON.stringify(latest.current)) return;
        latest.current = page;
        applyRefresh(page);
      }, () => { /* Keep the readable history if background refresh fails. */ }).finally(() => {
        if (request.current === controller) request.current = null;
      });
    }
    document.addEventListener('visibilitychange', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      request.current?.abort();
      request.current = null;
    };
  }, [scope]);
  const select = useCallback((key: string, button: HTMLButtonElement) => {
    openFrom.current = button;
    setSelected(key);
  }, []);
  const items = useMemo(() => data.stations.map(station => ({
    key: station.key, title: stationDate(station), preview: station.highlights.find(item => item.kind === 'work')?.text,
    count: station.finalizedSessionCount, minutes: station.recordedMinutes,
  })), [data.stations]);

  async function move(direction: Direction) {
    const key = direction === 'first' ? data.firstStationKey : direction === 'latest' ? data.currentStationKey : null;
    setError(undefined);
    if (key && data.stations.some(station => station.key === key)) { setCenter({ key }); return; }
    const cursor = direction === 'before' && data.nextBefore ? { before: data.nextBefore }
      : direction === 'after' && data.nextAfter ? { after: data.nextAfter }
      : direction === 'first' && key ? { before: shiftDate(key, scope.mode === 'weekly' ? 7 : 1) } : undefined;
    const controller = new AbortController();
    request.current?.abort();
    request.current = controller;
    setBusy(true);
    try {
      const page = await getJourney(scope, controller.signal, cursor);
      if (controller.signal.aborted) return;
      if (direction === 'first' || direction === 'latest') {
        if (direction === 'latest') latest.current = page;
        setHistory({ data: page, firstIndex: 0 });
        setSelected('');
        const anchor = direction === 'latest' ? page.currentStationKey : page.firstStationKey;
        setCenter(anchor ? { key: anchor } : undefined);
      } else {
        const earlier = direction === 'before';
        setHistory({ data: { ...page, stations: earlier ? [...page.stations, ...data.stations] : [...data.stations, ...page.stations],
          nextBefore: earlier ? page.nextBefore : data.nextBefore,
          nextAfter: earlier ? data.nextAfter : page.nextAfter },
        firstIndex: earlier ? firstIndex - page.stations.length : firstIndex });
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError({ message: failureMessage(failure), direction });
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const inspected = data.stations.find(station => station.key === selected);
  const newSessionUrl = scope.projectId ? '/sessions/new?projectId=' + scope.projectId : '/sessions/new';
  if (!items.length) return <Empty title="No finalized sessions in this Journey">
    <p>Finalize a session to add it to your Journey.</p><Link className="button primary" to={newSessionUrl}>New Session</Link>
  </Empty>;
  return <JourneyCanvas items={items} firstIndex={firstIndex} first={data.firstStationKey} current={data.currentStationKey}
    selected={selected} center={center} onSelect={select} onFirst={() => void move('first')} onLatest={() => void move('latest')} busy={busy}
    inspector={inspected && <CalendarInspector key={inspected.key} scope={scope} station={inspected}
      close={() => { setSelected(''); openFrom.current?.focus(); }} />}
    pagination={(data.nextBefore || data.nextAfter || busy || error) && <div className="journey-pagination">
      {data.nextBefore && <button type="button" className="text-link" disabled={busy} onClick={() => void move('before')}>Load earlier stations</button>}
      {data.nextAfter && <button type="button" className="text-link" disabled={busy} onClick={() => void move('after')}>Load later stations</button>}
      {busy && <span role="status">Loading stations…</span>}
      {error && <Failure message={error.message} retry={() => void move(error.direction)} />}
    </div>} />;
}

export function CalendarJourney({ mode, projectId }: JourneyScope) {
  const scope = useMemo(() => ({ mode, projectId }), [mode, projectId]);
  const load = useCallback((signal: AbortSignal) => getJourney(scope, signal), [scope]);
  const { result, retry } = useResource(load);
  if (result.status === 'loading') return <Loading>Loading Journey…</Loading>;
  if (result.status === 'error') return <Failure message={result.error.message} retry={retry} />;
  return <LoadedJourney scope={scope} initial={result.data} />;
}
