import { useEffect, useRef } from 'react';
import { ArrowUpRight, BookOpen, CalendarDays, Folder, Lightbulb, Wrench, X } from 'lucide-react';
import { Link } from 'react-router';
import { displayDate } from '../../shared/domain';
import { Markdown } from '../v2/Markdown';
import type { KnowledgeEntry } from './api';

function Kind({ kind }: Pick<KnowledgeEntry, 'kind'>) {
  const learning = kind === 'learning';
  const Icon = learning ? Lightbulb : Wrench;
  return <span className={'knowledge-kind ' + kind}><Icon size={14} aria-hidden="true" />
    {learning ? 'Learning Note' : 'Challenge'}</span>;
}

function Tags({ tags, compact = false }: { tags: string[]; compact?: boolean }) {
  const visible = compact ? tags.slice(0, 3) : tags;
  return <div className="knowledge-tags">{visible.map(tag => <span key={tag}>{tag}</span>)}
    {visible.length < tags.length && <span>+{tags.length - visible.length}</span>}</div>;
}

export function EntryCard({ entry, open }: { entry: KnowledgeEntry; open: () => void }) {
  const lines = entry.content.trim().split(/\r?\n/);
  const preview = lines.length > 1 && lines[0]?.replace(/^#{1,6}\s+/, '') === entry.heading
    ? lines.slice(1).join(' ').trim() : entry.content;
  return <article className={'knowledge-card ' + entry.kind}>
    <div className="knowledge-card-top"><Kind kind={entry.kind} />
      <time dateTime={entry.sessionDate}>{displayDate(entry.sessionDate)}</time></div>
    <h3><button type="button" onClick={open} aria-haspopup="dialog" dir="auto">{entry.heading}</button></h3>
    {preview && preview.trim() !== entry.heading && <p className="knowledge-preview" dir="auto">{preview}</p>}
    <Tags tags={entry.tags} compact />
    <footer><span title={entry.projectName}><Folder size={14} aria-hidden="true" />{entry.projectName}</span>
      <Link to={'/sessions/' + entry.sessionId}>Session #{entry.sessionId}<ArrowUpRight size={13} aria-hidden="true" /></Link>
    </footer>
  </article>;
}

export function EntryDrawer({ entry, close }: { entry: KnowledgeEntry; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return <dialog className="knowledge-drawer" ref={dialog} aria-labelledby="knowledge-detail-title"
    onCancel={event => { event.preventDefault(); close(); }} onClick={event => { if (event.target === dialog.current) close(); }}>
    <div className="knowledge-drawer-inner">
      <header><Kind kind={entry.kind} /><button type="button" className="icon-button" aria-label="Close detail drawer" onClick={close}><X size={20} /></button>
        <h2 id="knowledge-detail-title" dir="auto">{entry.heading}</h2></header>
      <div className="knowledge-drawer-body" tabIndex={0} role="region" aria-label="Knowledge content">
        <dl><div><dt><Folder size={14} /> Project</dt><dd>{entry.projectName}</dd></div>
          <div><dt><CalendarDays size={14} /> Session date</dt><dd><time dateTime={entry.sessionDate}>{displayDate(entry.sessionDate)}</time></dd></div></dl>
        <Markdown text={entry.content} />
        {entry.tags.length > 0 && <section><h3>Topics</h3><Tags tags={entry.tags} /></section>}
      </div>
      <footer><div><BookOpen size={17} aria-hidden="true" /><span>Source session</span></div>
        <strong dir="auto">{entry.sessionTitle || 'Session #' + entry.sessionId}</strong>
        <Link className="button primary" to={'/sessions/' + entry.sessionId}>Open source session <ArrowUpRight size={16} /></Link>
      </footer>
    </div>
  </dialog>;
}
