import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, Check, ChevronRight, Flag, Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { displayDate, isId, optionalText } from '../../shared/domain';
import { ConfirmDelete, Empty, Failure, Field, Loading, PageHeader } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { getProjectOptions } from '../projects/api';
import type { Project } from '../projects/api';
import { getAllSessions, sessionTitle } from '../sessions/api';
import { formatDuration, metrics } from '../overview/data';
import { Markdown } from '../v2/Markdown';
import {
  deleteGrowth, getGrowth, listGrowth, progressLabels, saveGrowth,
} from './api';
import type {
  GrowthRecord, GrowthResource, Milestone, ProgressStatus,
} from './api';
import { GrowthEditor } from './GrowthEditor';
import type { FormValue, GrowthField } from './GrowthEditor';
import '../v2/features.css';

type WorkspaceProps = { projectId?: string; initialSession?: string; focusId?: string };
type Config<T extends GrowthRecord> = {
  resource: GrowthResource; label: string; plural: string; fields: GrowthField[]; defaults: FormValue;
  title: (record: T) => string; statusLabels?: Record<string, string>; projectRequired?: boolean;
  save: (values: FormValue, projectId: string, sessionIds: string[], id?: string) => Promise<T>;
  body: (record: T) => ReactNode;
  summary?: (record: T) => ReactNode;
  order?: (left: T, right: T) => number;
};

function DetailText({ label, text }: { label: string; text: string | null }) {
  return text && <div className="v2-record-note"><h4>{label}</h4><Markdown text={text} /></div>;
}

const milestoneConfig: Config<Milestone> = {
  resource: 'milestones', label: 'milestone', plural: 'milestones', title: item => item.title,
  statusLabels: progressLabels, projectRequired: true, defaults: { status: 'planned' },
  fields: [
    { key: 'title', label: 'Milestone title', required: true },
    { key: 'status', label: 'Status', options: progressLabels },
    { key: 'targetDate', label: 'Target date', type: 'date' },
    { key: 'completedDate', label: 'Completion date', type: 'date', when: values => values.status === 'completed' },
    { key: 'description', label: 'Description', type: 'long' },
    { key: 'criteria', label: 'Completion criteria', type: 'long' },
  ],
  save: (values, projectId, sessionIds, id) => saveGrowth('milestones', {
    projectId, sessionIds, title: values.title!.trim(), status: values.status as ProgressStatus,
    description: optionalText(values.description ?? ''), criteria: optionalText(values.criteria ?? ''),
    targetDate: values.targetDate || null, completedDate: values.status === 'completed' ? values.completedDate || null : null,
  }, id),
  summary: item => item.targetDate && <span className="v2-summary-date"><Flag size={14} aria-hidden="true" /> {displayDate(item.targetDate)}</span>,
  order: (left, right) => (left.targetDate ?? '9999-12-31').localeCompare(right.targetDate ?? '9999-12-31'),
  body: item => <>
    <DetailText label="Description" text={item.description} />
    <DetailText label="Completion criteria" text={item.criteria} />
    {item.completedDate && <p className="v2-inline-link"><Check aria-hidden="true" size={16} /> Completed {displayDate(item.completedDate)}</p>}
  </>,
};

function formValues(record: GrowthRecord, fields: GrowthField[]): FormValue {
  return Object.fromEntries(fields.map(field => {
    const value: unknown = (record as unknown as Record<string, unknown>)[field.key];
    return [field.key, Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? value : ''];
  }));
}

function GrowthCard<T extends GrowthRecord>({ item, config, projects, opened, onEdit, onDelete }: {
  item: T; config: Config<T>; projects: Project[]; opened?: boolean; onEdit: () => void; onDelete: () => void;
}) {
  const status = 'status' in item ? item.status : '';
  const project = projects.find(candidate => candidate.id === item.projectId);
  return <details className="v2-growth-record" open={opened ? true : undefined}>
    <summary>
      <ChevronRight className="v2-record-chevron" size={18} aria-hidden="true" />
      <div className="v2-growth-record-title"><strong dir="auto">{config.title(item)}</strong>
        <div className="v2-growth-record-meta">
          {project && <span>{project.name}</span>}{config.summary?.(item)}
        </div>
      </div>
      {status && config.statusLabels && <span className={'v2-chip' + (status === 'completed' ? ' v2-chip-positive' : '')}>
        {config.statusLabels[status]}
      </span>}
    </summary>
    <div className="v2-growth-record-body">
      {config.body(item)}
      {item.sessionIds.length > 0 && <div><h4>Related sessions</h4>
        <div className="v2-chips">{item.sessionIds.map(id => <Link className="v2-chip" key={id} to={'/sessions/' + id}>Session {id}</Link>)}</div>
      </div>}
      <div className="v2-row-actions">
        <button className="button secondary" type="button" onClick={onEdit}>Edit {config.label}</button>
        <button className="button danger-outline" type="button" onClick={onDelete}>Delete {config.label}</button>
      </div>
    </div>
  </details>;
}

function GrowthRecords<T extends GrowthRecord>({ config, projects, projectId, initialSession, focusId }: WorkspaceProps & {
  config: Config<T>; projects: Project[];
}) {
  const [, setSearch] = useSearchParams();
  const [q, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [selectedProject, setSelectedProject] = useState('');
  const [offset, setOffset] = useState(0);
  const [editor, setEditor] = useState<T | 'new' | undefined>(initialSession ? 'new' : undefined);
  const [confirming, setConfirming] = useState<T>();
  const [notice, setNotice] = useState('');
  const load = useCallback((signal: AbortSignal) => focusId
    ? getGrowth<T>(config.resource, focusId, signal).then(item => ({
      data: [item], pagination: { offset: 0, limit: 20, hasMore: false },
    }))
    : listGrowth<T>(config.resource, signal, { projectId: projectId || selectedProject || undefined,
      q: q.trim() || undefined, status: status || undefined }, offset),
  [config.resource, projectId, selectedProject, q, status, offset, focusId]);
  const { result, retry } = useResource(load);
  const existing = editor === 'new' ? undefined : editor;
  function clearFocus() {
    setSearch(previous => {
      const next = new URLSearchParams(previous);
      for (const key of ['id', 'record', 'goal']) next.delete(key);
      return next;
    });
  }

  return <section className="v2-growth-workspace" aria-label={config.plural}>
    <div className="v2-growth-toolbar">
      {!focusId && <>
        <Field label={'Search ' + config.plural}>
          {binding => <input {...binding} type="search" value={q} maxLength={160}
            onChange={event => { setQuery(event.target.value); setOffset(0); }} />}
        </Field>
        {!projectId && <Field label="Project filter">
          {binding => <select {...binding} value={selectedProject} onChange={event => {
            setSelectedProject(event.target.value); setOffset(0);
          }}>
            <option value="">All projects</option>
            {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>}
        </Field>}
        {config.statusLabels && <Field label="Status">
          {binding => <select {...binding} value={status} onChange={event => { setStatus(event.target.value); setOffset(0); }}>
            <option value="">All statuses</option>
            {Object.entries(config.statusLabels!).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>}
        </Field>}
      </>}
      {focusId && <button type="button" className="button secondary" onClick={clearFocus}>View all {config.plural}</button>}
      {!focusId && !editor && <button type="button" className="button primary" onClick={() => setEditor('new')}>
        <Plus size={16} aria-hidden="true" /> New {config.label}</button>}
    </div>
    {notice && <p className="notice" role="status"><Check size={16} aria-hidden="true" /> {notice}</p>}
    {editor && <GrowthEditor key={existing?.id ?? 'new'} projects={projects} fields={config.fields}
      initial={existing ? formValues(existing, config.fields) : config.defaults}
      fixedProject={projectId} requiredProject={config.projectRequired} initialProject={existing ? existing.projectId ?? '' : selectedProject}
      initialSessions={existing?.sessionIds ?? (initialSession ? [initialSession] : [])}
      heading={existing ? 'Edit ' + config.label : 'New ' + config.label}
      onCancel={() => setEditor(undefined)} onSave={async (values, project, sessionIds) => {
        await config.save(values, project, sessionIds, existing?.id);
        setEditor(undefined); setNotice('Saved ' + config.label + '.'); retry();
      }} />}
    {result.status === 'loading' && <Loading>Loading {config.plural}…</Loading>}
    {result.status === 'error' && <Failure message={result.error.message} retry={retry} />}
    {result.status === 'ready' && (
      result.data.data.length
        ? <div className={'v2-growth-list' + (config.resource === 'milestones' ? ' v2-roadmap-list' : '')}>
          {(config.order ? [...result.data.data].sort(config.order) : result.data.data).map(item =>
            <GrowthCard key={item.id} item={item} config={config} projects={projects} opened={item.id === focusId}
              onEdit={() => setEditor(item)} onDelete={() => setConfirming(item)} />)}
        </div>
        : <Empty title={q || status || selectedProject ? 'No matching ' + config.plural + '.' : 'No ' + config.plural + ' yet.'} />
    )}
    {result.status === 'ready' && (offset > 0 || result.data.pagination.hasMore) && <div className="pagination">
      <span>Page {Math.floor(offset / result.data.pagination.limit) + 1}</span>
      <div className="v2-row-actions">
        <button className="button secondary" type="button" disabled={!offset}
          onClick={() => setOffset(previous => Math.max(previous - result.data.pagination.limit, 0))}>Previous page</button>
        <button className="button secondary" type="button" disabled={!result.data.pagination.hasMore}
          onClick={() => setOffset(previous => previous + result.data.pagination.limit)}>Next page</button>
      </div>
    </div>}
    {confirming && <ConfirmDelete title={'Delete ' + config.label + '?'} message={'Permanently delete this ' + config.label + '?'}
      action={'Delete ' + config.label} onDismiss={() => setConfirming(undefined)} onConfirm={async () => {
        await deleteGrowth(config.resource, confirming.id);
        setConfirming(undefined); setNotice('Deleted ' + config.label + '.');
        if (focusId) clearFocus();
        else retry();
      }} />}
  </section>;
}

function GrowthWorkspace<T extends GrowthRecord>(props: WorkspaceProps & { config: Config<T> }) {
  const { result, retry } = useResource(getProjectOptions);
  if (result.status === 'loading') return <Loading>Loading projects…</Loading>;
  if (result.status === 'error') return <Failure message={result.error.message} retry={retry} />;
  if (props.config.projectRequired && !result.data.length) {
    return <Empty title={'Create a project before adding ' + props.config.plural + '.'}>
      <Link className="button primary" to="/projects/new">New project</Link>
    </Empty>;
  }
  return <GrowthRecords key={[props.projectId, props.initialSession, props.focusId].join(':')}
    {...props} projects={result.data} />;
}

export function RoadmapPage() {
  const [search] = useSearchParams();
  const project = search.get('projectId') ?? '';
  const session = search.get('sessionId') ?? '';
  const record = search.get('id') ?? search.get('record') ?? search.get('goal') ?? '';
  return <>
    <PageHeader title="Roadmap" description="Track project milestones against target dates and explicit completion criteria." />
    <GrowthWorkspace config={milestoneConfig} projectId={isId(project) ? project : undefined}
      initialSession={isId(session) ? session : undefined} focusId={isId(record) ? record : undefined} />
  </>;
}

export function LearningPractice({ projectId, technology = '' }: { projectId?: string; technology?: string }) {
  const [active, setActive] = useState(technology.trim().normalize('NFC').toLowerCase());
  const load = useCallback((signal: AbortSignal) => Promise.all([
    getAllSessions({ projectId, status: 'final' }, signal), getProjectOptions(signal), metrics({ projectId }, signal),
  ]), [projectId]);
  const { result, retry } = useResource(load);
  if (result.status === 'loading') return <Loading>Loading practice history…</Loading>;
  if (result.status === 'error') return <Failure message={result.error.message} retry={retry} />;
  const [sessions, projects, analytics] = result.data;
  const allocated = new Map(analytics.byTechnology.map(item => [item.label.normalize('NFC').toLowerCase(), item.durationMinutes]));
  const summary = new Map<string, { title: string; count: number; projects: Set<string> }>();
  for (const session of sessions) {
    for (const title of session.technologies ?? []) {
      const key = title.normalize('NFC').toLowerCase();
      const row = summary.get(key) ?? { title, count: 0, projects: new Set<string>() };
      row.count++;
      row.projects.add(session.projectId);
      summary.set(key, row);
    }
  }
  const sorted = [...summary.entries()].sort((left, right) => right[1].count - left[1].count ||
    left[1].title.localeCompare(right[1].title));
  const current = active && summary.get(active);
  const related = sessions.filter(session => active
    ? session.technologies?.some(label => label.normalize('NFC').toLowerCase() === active)
    : Boolean(session.learningNotes?.trim()) || session.categories?.includes('Learning'));
  return <section className="v2-feature-panel v2-practice">
    <div className="v2-panel-title"><BookOpen size={19} aria-hidden="true" /><h2>Technology exposure</h2></div>
    <p className="v2-help">Practice time is shared across the technologies in each session.</p>
    {sorted.length > 0 && <div className="v2-option-chips">
      <button type="button" className="v2-chip" aria-pressed={!active} onClick={() => setActive('')}>Learning activity</button>
      {sorted.map(([key, value]) => <button type="button" className="v2-chip" key={key} aria-pressed={active === key}
        onClick={() => setActive(key)}>{value.title} <span>{value.count}</span></button>)}
    </div>}
    {current && <div className="v2-metric-strip">
      <div><strong>{current.count}</strong><span>Practice sessions</span></div>
      <div><strong>{formatDuration(allocated.get(active) ?? 0)}</strong><span>Allocated practice time</span></div>
      <div><strong>{current.projects.size}</strong><span>Related projects</span></div>
    </div>}
    <h3>Related sessions</h3>
    {related.length ? <ul className="v2-record-list">{related.slice(0, 8).map(session => <li key={session.id}>
      <Link className="text-link" to={'/sessions/' + session.id}>{sessionTitle(session)}</Link>
      <small>{projects.find(project => project.id === session.projectId)?.name} · {displayDate(session.sessionDate)}</small>
      {session.learningNotes && <p className="card-preview">{session.learningNotes}</p>}
    </li>)}</ul> : <p className="v2-help">Record a finalized session with a technology or a learning note to build this history.</p>}
  </section>;
}

export function LearningPage() {
  const [search] = useSearchParams();
  const project = search.get('projectId') ?? '';
  const projectId = isId(project) ? project : undefined;
  const technology = search.get('technology') ?? '';
  return <>
    <PageHeader title="Learning & Skills" description="Review what you practiced and revisit the related sessions." />
    <div className="v2-page-sections">
      <LearningPractice key={projectId + ':' + technology} projectId={projectId} technology={technology} />
    </div>
  </>;
}
