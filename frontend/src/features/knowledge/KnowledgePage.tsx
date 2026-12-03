import { useCallback, useState } from 'react';
import { Hash, Lightbulb, ListFilter, Search, Tags, Wrench, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { pageOffset } from '../../shared/domain';
import { Empty, Failure, Field, Loading, PageHeader, Pagination } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { getProjectOptions } from '../projects/api';
import { getKnowledge } from './api';
import type { KnowledgeEntry } from './api';
import { EntryCard, EntryDrawer } from './KnowledgeEntry';
import './knowledge.css';

const kinds = [['', 'All Knowledge'], ['learning', 'Learning Notes'], ['challenge', 'Challenges']] as const;
const metricLabels = [
  { Icon: Lightbulb, label: 'Learning Notes', key: 'learningNotes' },
  { Icon: Wrench, label: 'Technical Challenges', key: 'challenges' },
  { Icon: Tags, label: 'Topics', key: 'topics' },
] as const;
const entryKey = (entry: KnowledgeEntry) => entry.sessionId + '-' + entry.kind;

function LibraryEntries({ entries }: { entries: KnowledgeEntry[] }) {
  const [selection, setSelection] = useState('');
  const selected = entries.find(entry => entryKey(entry) === selection);
  if (selection && !selected) setSelection('');
  return <>
    <div className="knowledge-grid">{entries.map(entry => <EntryCard key={entryKey(entry)} entry={entry}
      open={() => setSelection(entryKey(entry))} />)}</div>
    {selected && <EntryDrawer entry={selected} close={() => setSelection('')} />}
  </>;
}

export default function KnowledgePage() {
  const [params, setParams] = useSearchParams();
  const value = (key: string) => params.get(key) ?? '';
  const topic = value('topic');
  const kind = value('kind');
  const projectId = value('projectId');
  const offset = pageOffset(params.get('offset'));
  function change(key: string, selected: string, replace = false) {
    const next = new URLSearchParams(params);
    next.delete('offset');
    if (selected) next.set(key, selected);
    else next.delete(key);
    setParams(next, { replace, preventScrollReset: true });
  }
  function pageUrl(nextOffset: number) {
    const next = new URLSearchParams(params);
    if (nextOffset) next.set('offset', String(nextOffset));
    else next.delete('offset');
    return next.size ? '/knowledge?' + next : '/knowledge';
  }
  const query = new URLSearchParams();
  for (const key of ['q', 'kind', 'projectId', 'topic', 'from', 'to', 'sort']) {
    const criterion = value(key).trim();
    if (criterion) query.set(key, criterion);
  }
  if (offset) query.set('offset', String(offset));
  const requestQuery = query.toString();
  const load = useCallback((signal: AbortSignal) => getKnowledge(requestQuery, signal), [requestQuery]);
  const { result, retry } = useResource(load, true);
  const projects = useResource(getProjectOptions, true);
  const library = result.status === 'ready' ? result.data : undefined;
  const metrics = library?.summary;
  const topicOptions = library?.topics ?? [];
  const topicKey = topic.trim().normalize('NFC').toLowerCase();
  const chosenTopic = topicOptions.find(option => option.label.toLowerCase() === topicKey)?.label ?? topic;
  const reversed = Boolean(value('from') && value('to') && value('from') > value('to'));
  const hasFilters = ['q', 'projectId', 'kind', 'from', 'to', 'topic', 'sort'].some(key => Boolean(value(key)));
  return <div className="knowledge-page">
    <PageHeader title="Knowledge Hub" description="Your experience, turned into knowledge." actions={
      <dl className="knowledge-metrics" aria-label="Knowledge summary">
        {metricLabels.map(({ Icon, label, key }) => <div key={key}><dt><Icon size={16} aria-hidden="true" />{label}</dt>
          <dd>{metrics?.[key] ?? '—'}</dd></div>)}
      </dl>} />
    <section className="knowledge-controls surface" aria-label="Knowledge filters">
      <div className="knowledge-search-row">
        <label className="knowledge-search"><Search size={18} aria-hidden="true" />
          <input aria-label="Search knowledge" type="search" placeholder="Search knowledge or session titles…"
            maxLength={160} value={value('q')} onChange={event => change('q', event.target.value, true)} /></label>
        <div className="segmented" role="group" aria-label="Content type">{kinds.map(([key, label]) =>
          <button type="button" key={key} aria-pressed={kind === key} onClick={() => change('kind', key)}>{label}</button>)}</div>
      </div>
      <div className="knowledge-filter-row">
        <Field label="Project">{binding => <select {...binding} value={projectId} onChange={event => change('projectId', event.target.value)}>
          <option value="">All projects</option>
          {projectId && (projects.result.status !== 'ready' || !projects.result.data.some(p => p.id === projectId)) &&
            <option value={projectId}>Selected project</option>}
          {projects.result.status === 'ready' && projects.result.data.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>}</Field>
        <Field label="Topic">{binding => <select {...binding} value={chosenTopic} onChange={event => change('topic', event.target.value)}>
          <option value="">All topics</option>{topic && !topicOptions.some(t => t.label === chosenTopic) && <option>{topic}</option>}
          {topicOptions.map(t => <option key={t.label}>{t.label}</option>)}
        </select>}</Field>
        <Field label="From date">{binding => <input {...binding} type="date" max={value('to') || '9999-12-31'}
          value={value('from')} onChange={event => change('from', event.target.value)} />}</Field>
        <Field label="To date" error={reversed ? 'Choose a date on or after the start.' : undefined}>
          {binding => <input {...binding} type="date" min={value('from') || '0001-01-01'}
            value={value('to')} onChange={event => change('to', event.target.value)} />}</Field>
        <Field label="Sort by">{binding => <select {...binding} value={value('sort') || 'newest'}
          onChange={event => change('sort', event.target.value === 'newest' ? '' : 'oldest')}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>}</Field>
        <button className="knowledge-clear" type="button" disabled={!hasFilters && !offset} onClick={() => setParams({})}>
          <ListFilter size={15} aria-hidden="true" />Clear filters</button>
      </div>
    </section>
    {projects.result.status === 'error' && <Failure message={projects.result.error.message} retry={projects.retry} />}
    {result.status === 'loading' && <Loading>Loading knowledge…</Loading>}
    {result.status === 'error' && !reversed && <Failure message={result.error.message} retry={retry} />}
    {library && <>
      {(topicOptions.length > 0 || topic) && <section className="knowledge-explorer" aria-label="Topic explorer">
        <header><h2>Topic Explorer</h2>{topic && <button className="knowledge-active" onClick={() => change('topic', '')}
          aria-label={'Remove topic ' + topic}>{topic}<X size={12} aria-hidden="true" /></button>}</header>
        <div className="knowledge-topic-list">{topicOptions.map(t => <button type="button" key={t.label}
          aria-pressed={t.label === chosenTopic} onClick={() => change('topic', t.label === chosenTopic ? '' : t.label)}>
          <Hash size={13} aria-hidden="true" />{t.label} <span>{t.count}</span></button>)}</div>
      </section>}
      <section aria-label="Knowledge library">
        <header className="knowledge-library-heading"><h2>Knowledge Library</h2><p role="status">
          {library.data.length ? (offset + 1) + '–' + (offset + library.data.length) + ' of ' : ''}
          {library.total} {library.total === 1 ? 'entry' : 'entries'}</p></header>
        {library.data.length ? <LibraryEntries entries={library.data} /> :
          <Empty title={offset ? 'No entries on this page.' : metrics?.learningNotes || metrics?.challenges
            ? 'No knowledge matches these filters.' : 'No knowledge yet.'}>
            {offset ? <Link className="text-link" to={pageUrl(0)}>First page</Link> :
              metrics?.learningNotes || metrics?.challenges ? 'Try a different search or clear the filters.' :
                'Learning Notes and Challenges appear here when you finalize a session.'}
          </Empty>}
        <Pagination pagination={library.pagination} url={pageUrl} />
      </section>
    </>}
  </div>;
}
