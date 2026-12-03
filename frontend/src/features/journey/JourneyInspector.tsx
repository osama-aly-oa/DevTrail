import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { Link } from 'react-router';
import type { JourneyActivity, SessionEvidence } from './api';
import { dateLabel, formatDuration } from '../overview/data';

export function JourneyInspector({ title, details, number, close, children }: {
  title: string; details: string; number?: number; close: () => void; children: ReactNode;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus({ preventScroll: !window.matchMedia('(max-width: 700px)').matches });
  }, []);
  return <aside className="journey-inspector" aria-label="Station inspector" onKeyDown={event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
  }}>
    <header className="journey-inspector-header">
      <div><div className="journey-inspector-label"><span className="design-eyebrow">Station inspector</span>
        {number !== undefined && <span className="journey-inspector-number">Station {String(number).padStart(2, '0')}</span>}</div>
        <h2>{title}</h2><p>{details}</p></div>
      <button type="button" ref={closeButton} aria-label="Close inspector" onClick={close}><X size={19} aria-hidden="true" /></button>
    </header>
    {children}
  </aside>;
}

export function SavedEvidence({ items, activity = 'all', omitWork }: { items: SessionEvidence[]; activity?: JourneyActivity; omitWork?: boolean }) {
  const groups = [
    { kind: 'work', title: 'Documented work', visible: !omitWork && (activity === 'all' || activity === 'sessions'), values: (item: SessionEvidence) => [item.work] },
    { kind: 'learning', title: 'Learning', visible: activity === 'all' || activity === 'learning', values: (item: SessionEvidence) => [item.learning] },
    { kind: 'challenge', title: 'Challenges', visible: activity === 'all' || activity === 'challenges', values: (item: SessionEvidence) => item.challenges },
    { kind: 'concept', title: 'Applied concepts', visible: activity === 'all' || activity === 'sessions', values: (item: SessionEvidence) => item.concepts },
  ];
  return groups.filter(group => group.visible).map(({ kind, title, values }) => {
    const notes = new Map<string, string[]>();
    for (const item of items) for (const value of values(item)) {
      if (value) notes.set(value, [...(notes.get(value) ?? []), item.id]);
    }
    return notes.size > 0 && <section className="journey-evidence" data-kind={kind} key={kind}>
      <h3>{title}</h3>
      <ul>{[...notes].map(([text, ids]) => <li key={text}>
        <Link to={'/sessions/' + ids[0]}>{text}</Link>
        {ids.length > 1 && <div className="journey-inspector-links">{[...new Set(ids)].slice(1).map(id =>
          <Link key={id} to={'/sessions/' + id}>Session {id}</Link>)}</div>}
      </li>)}</ul>
    </section>;
  });
}

export function SourceLinks({ items }: { items: SessionEvidence[] }) {
  return <ul>{items.map(item => <li key={item.id}>
    <Link to={'/sessions/' + item.id}>
      <strong>{item.title ?? 'Untitled session'}</strong>
      <span>{dateLabel(item.sessionDate)}{item.recordedMinutes === null ? '' : ' · ' + formatDuration(item.recordedMinutes)}</span>
    </Link>
  </li>)}</ul>;
}
