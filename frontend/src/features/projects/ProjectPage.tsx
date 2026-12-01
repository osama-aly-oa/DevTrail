import { useCallback, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, ChevronDown, FileText, GitFork, Pencil, Plus, Trash2 } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { ApiError } from '../../shared/api';
import { displayTimestamp, isId, todayInIstanbul } from '../../shared/domain';
import { ConfirmDelete, Failure, Field, Loading, Notice, PageHeader } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { ChallengeWorkspace, LearningPractice, LearningWorkspace, MilestoneWorkspace } from '../growth/GrowthPages';
import { dateLabel, dateRange, finalizedSessionsPath, formatDuration, listPage, metrics, overviewMetrics, overviewPath, shiftDate, weekStart } from '../overview/data';
import type { Breakdown, OverviewMetrics } from '../overview/data';
import { SessionHistory } from '../sessions/SessionHistory';
import { associateRepository, disconnectRepository, getGitHubActivity, getGitHubRepository } from '../github/api';
import { GitHubActivityLinks } from '../github/GitHubPicker';
import { externalUrl, failureMessage } from '../v2/format';
import { Markdown } from '../v2/Markdown';
import { deleteProject, getProject, projectStatuses } from './api';
import type { Project } from './api';
import '../v2/features.css';
import './projects.css';

const tabs = {
  journey: 'Project overview', analytics: 'Analytics', github: 'GitHub',
} as const;
const historicalTabs = { milestones: 'Roadmap', challenges: 'Challenges', learning: 'Learning outcomes', insights: 'Insights' } as const;
const allTabs = { ...tabs, ...historicalTabs };

function ProjectActivity({ data, projectId, today }: { data: OverviewMetrics; projectId: string; today: string }) {
  const currentWeek = weekStart(today);
  const firstWeek = shiftDate(currentWeek, -21);
  const counts = new Map<string, number>();
  for (const day of data.days) {
    if (day.date < firstWeek) continue;
    const week = weekStart(day.date);
    counts.set(week, (counts.get(week) ?? 0) + day.sessionCount);
  }
  const weeks = [0, 7, 14, 21].map(offset => {
    const from = shiftDate(firstWeek, offset);
    return { from, to: from === currentWeek ? today : shiftDate(from, 6), count: counts.get(from) ?? 0 };
  });
  const peak = Math.max(1, ...weeks.map(week => week.count));
  const latest = data.recentSessions[0];

  return <div className="project-activity">
    <div className="project-activity-heading"><h3>Recent activity</h3><span>Finalized sessions by week</span></div>
    {counts.size > 0 ? <ol className="project-activity-weeks">
      {weeks.map(week => <li key={week.from}>
        <Link to={finalizedSessionsPath({ from: week.from, to: week.to, projectId })}
          aria-label={`${dateLabel(week.from)} to ${dateLabel(week.to)}, ${week.count} ${week.count === 1 ? 'session' : 'sessions'}`}>
          <time dateTime={week.from}>{dateLabel(week.from)}</time><span>{week.count}</span>
          <i aria-hidden="true" style={{ '--week-fill': `${week.count / peak * 100}%` } as React.CSSProperties} />
        </Link>
      </li>)}
    </ol> : <p className="muted">No finalized sessions in the last four weeks.</p>}
    {latest && <Link className="text-link project-latest" to={'/sessions/' + latest.id}>
      <span><small>Latest session · {dateLabel(latest.sessionDate)}</small>
        <strong>{latest.title || latest.workSummaryExcerpt || 'Untitled session'}</strong></span>
      <ArrowUpRight size={14} aria-hidden="true" />
    </Link>}
  </div>;
}

function ProjectSummary({ project }: { project: Project }) {
  const today = todayInIstanbul();
  const load = useCallback((signal: AbortSignal) => overviewMetrics({ projectId: project.id, to: today }, signal), [project.id, today]);
  const { result, retry } = useResource(load);
  const repository = project.repositoryUrl && externalUrl(project.repositoryUrl);
  return <section className="v2-feature-panel project-overview" aria-labelledby="project-overview-heading">
    <div className="project-overview-main">
      <div className="project-overview-heading">
        <h2 id="project-overview-heading">Recorded progress</h2>
        {project.status && <span className="project-status" data-status={project.status}>{projectStatuses[project.status]}</span>}
      </div>
      {project.description && <Markdown text={project.description} />}
      {Boolean(project.technologies?.length) && <div className="v2-chips" aria-label="Technology stack">
        {project.technologies?.map(technology => <span className="v2-chip" key={technology}>{technology}</span>)}
      </div>}
      {result.status === 'loading' && <Loading>Loading project activity…</Loading>}
      {result.status === 'error' && <Failure message={result.error.message} retry={retry} />}
      {result.status === 'ready' && <div className="v2-metric-strip project-metrics">
        <div><strong>{result.data.totals.recordedMinutes === null ? '—' : formatDuration(result.data.totals.recordedMinutes)}</strong><span>Recorded development time</span></div>
        <div><strong>{result.data.totals.finalizedSessionCount}</strong><span>Finalized sessions</span></div>
        <div><strong>{result.data.totals.activeDays}</strong><span>Active days</span></div>
      </div>}
      <div className="project-overview-links">
        <Link className="button secondary" to={'/journey?projectId=' + project.id}>View Journey <ArrowRight size={15} aria-hidden="true" /></Link>
        {repository && <a className="text-link v2-inline-link" href={repository} target="_blank" rel="noreferrer">
          <GitFork size={15} aria-hidden="true" /> Repository <ArrowUpRight size={13} aria-hidden="true" /></a>}
      </div>
      <p className="project-meta">Created <time dateTime={project.createdAt}>{displayTimestamp(project.createdAt)}</time>
        {' · Updated '}<time dateTime={project.updatedAt}>{displayTimestamp(project.updatedAt)}</time></p>
    </div>
    {result.status === 'ready' && <ProjectActivity data={result.data} projectId={project.id} today={today} />}
  </section>;
}

function ActivityBreakdown({ title, rows, projectId, filter, range }: {
  title: string; rows: Breakdown[]; projectId: string; filter: 'technology' | 'category'; range?: { from: string; to: string };
}) {
  const scale = Math.max(1, ...rows.map(row => row.durationMinutes));
  return <section className="v2-feature-panel v2-project-breakdown">
    <h3>{title}</h3>
    {!rows.length && <p className="v2-help">Nothing recorded for this range.</p>}
    {rows.map(row => <div className="v2-bar-row" key={row.label}>
      {row.label === 'Unspecified' ? <span>{row.label}</span> : <Link className="text-link" to={'/sessions?' +
        new URLSearchParams({ projectId, ...range, [filter]: row.label, status: 'final' })}>{row.label}</Link>}
      <span aria-hidden="true"><i style={{ width: (row.durationMinutes / scale * 100) + '%' }} /></span>
      <strong>{formatDuration(row.durationMinutes)}</strong>
    </div>)}
  </section>;
}

function ProjectAnalytics({ projectId }: { projectId: string }) {
  const [search, setSearch] = useSearchParams();
  const requested = search.get('period') ?? 'all';
  const period = ['7', '30', '365'].includes(requested) ? requested : 'all';
  const range = period === 'all' ? undefined : dateRange(Number(period));
  const load = useCallback(async (signal: AbortSignal) => {
    const filters = { projectId, ...(period === 'all' ? {} : dateRange(Number(period))) };
    const [overview, breakdown] = await Promise.all([
      overviewMetrics({ to: todayInIstanbul(), ...filters }, signal), metrics(filters, signal),
    ]);
    return { totals: overview.totals, byTechnology: breakdown.byTechnology, byCategory: breakdown.byCategory };
  }, [projectId, period]);
  const { result, retry } = useResource(load);
  return <section className="v2-page-sections">
    <div className="v2-growth-toolbar">
      <Field label="Activity period">
        {binding => <select {...binding} value={period} onChange={event => setSearch(event.target.value === 'all'
          ? { tab: 'analytics' } : { tab: 'analytics', period: event.target.value })}>
          <option value="all">All time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option>
          <option value="365">Last 365 days</option>
        </select>}
      </Field>
      <Link className="text-link v2-inline-link" to={overviewPath(projectId, period === 'all' ? 30 : Number(period))}>
        {period === 'all' ? 'View last 30 days in Overview' : 'View project activity'} <ArrowUpRight size={14} aria-hidden="true" />
      </Link>
    </div>
    {result.status === 'loading' && <Loading>Loading project analytics…</Loading>}
    {result.status === 'error' && <Failure message={result.error.message} retry={retry} />}
    {result.status === 'ready' && <>
      <div className="v2-metric-strip">
        <div><strong>{result.data.totals.recordedMinutes === null ? '—' : formatDuration(result.data.totals.recordedMinutes)}</strong><span>Recorded development time</span></div>
        <div><strong>{result.data.totals.finalizedSessionCount}</strong><span>Finalized sessions</span></div>
        <div><strong>{result.data.totals.activeDays}</strong><span>Active days</span></div>
      </div>
      <div className="v2-project-breakdowns">
        <ActivityBreakdown title="Time by technology" rows={result.data.byTechnology} projectId={projectId} filter="technology" range={range} />
        <ActivityBreakdown title="Time by activity" rows={result.data.byCategory} projectId={projectId} filter="category" range={range} />
      </div>
    </>}
  </section>;
}

function ProjectGitHub({ projectId }: { projectId: string }) {
  const load = useCallback((signal: AbortSignal) => getGitHubRepository(projectId, signal), [projectId]);
  const { result, retry } = useResource(load);
  const hasRepository = result.status === 'ready' && !!result.data;
  const historicalActivity = useResource(useCallback(async (signal: AbortSignal) =>
    hasRepository ? (await getGitHubActivity(projectId, signal, 0, 12)).data : [], [hasRepository, projectId]));
  const [owner, setOwner] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  async function connect() {
    setError('');
    setBusy(true);
    try { await associateRepository(projectId, owner.trim(), name.trim()); retry(); }
    catch (error) { setError(failureMessage(error)); }
    finally { setBusy(false); }
  }
  if (result.status === 'loading') return <Loading>Loading GitHub repository…</Loading>;
  if (result.status === 'error') return <Failure message={result.error.message} retry={retry} />;
  const repo = result.data;
  if (!repo) return <form className="v2-feature-panel form-stack" onSubmit={event => { event.preventDefault(); void connect(); }}>
    <h2>Connect a GitHub repository</h2>
    <Field label="GitHub owner">{bind => <input {...bind} value={owner} onChange={event => setOwner(event.target.value)} required />}</Field>
    <Field label="Repository name">{bind => <input {...bind} value={name} onChange={event => setName(event.target.value)} required />}</Field>
    {error && <p role="alert" className="inline-error">{error}</p>}
    <button className="button primary" disabled={busy}>Connect repository</button>
  </form>;
  const url = externalUrl(repo.url);
  return <section className="v2-feature-panel form-stack">
    <h2 className="v2-panel-title"><GitFork size={19} aria-hidden="true" /> {repo.owner}/{repo.name}</h2>
    {repo.description && <p>{repo.description}</p>}
    <p className="v2-help">{repo.isPrivate ? 'Private repository' : 'Public repository'}
      {repo.defaultBranch && ' · Default branch ' + repo.defaultBranch}</p>
    {!repo.repositoryId && <p>Reconnect this repository to verify its current GitHub identity.</p>}
    <div className="v2-row-actions">
      {url && <a className="button secondary" href={url} target="_blank" rel="noreferrer">Open repository <ArrowUpRight size={14} aria-hidden="true" /></a>}
      <button className="button secondary" type="button" onClick={() => setConfirming(true)}>Disconnect repository</button>
    </div>
    {historicalActivity.result.status === 'ready' && historicalActivity.result.data.length > 0 &&
      <GitHubActivityLinks entries={historicalActivity.result.data} />}
    {historicalActivity.result.status === 'error' &&
      <Failure message={historicalActivity.result.error.message} retry={historicalActivity.retry} />}
    {confirming && <ConfirmDelete title="Disconnect repository?" message="Saved session evidence will remain accessible."
      action="Disconnect repository" onDismiss={() => setConfirming(false)} onConfirm={async () => {
        await disconnectRepository(projectId);
        setConfirming(false);
        retry();
      }} />}
  </section>;
}

function ProjectInsights({ projectId }: { projectId: string }) {
  const load = useCallback((signal: AbortSignal) => listPage<{ id: string; title: string; updatedAt: string }>(
    '/insights', signal, { projectId, limit: 8 }), [projectId]);
  const { result, retry } = useResource(load);
  return <section className="v2-feature-panel form-stack">
    <h2 className="v2-panel-title"><FileText size={19} aria-hidden="true" /> Project insights</h2>
    <div className="v2-row-actions">
      <Link className="button primary" to={'/insights?projectId=' + projectId}>Open insights workspace</Link>
      <Link className="button secondary" to={'/reports?projectId=' + projectId}>Create a project report</Link>
    </div>
    {result.status === 'loading' && <Loading>Loading saved insights…</Loading>}
    {result.status === 'error' && <Failure message={result.error.message} retry={retry} />}
    {result.status === 'ready' && (result.data.data.length
      ? <ul className="v2-record-list">{result.data.data.map(insight => <li key={insight.id}>
        <Link className="text-link" to={'/insights?record=' + insight.id}>{insight.title}</Link>
        <small>{displayTimestamp(insight.updatedAt)}</small>
      </li>)}</ul>
      : <p className="v2-help">No insights have been saved for this project.</p>)}
  </section>;
}

function ProjectDetail({ project }: { project: Project }) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const requested = search.get('tab') ?? '';
  const tab = Object.hasOwn(allTabs, requested) ? requested as keyof typeof allTabs : 'journey';
  const isHistorical = Object.hasOwn(historicalTabs, tab);
  const historyMenu = useRef<HTMLDetailsElement>(null);
  const [confirming, setConfirming] = useState(false);
  const path = '/projects/' + project.id;

  function closeHistoryMenu() {
    const menu = historyMenu.current;
    if (!menu?.open) return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
  }

  async function remove() {
    await deleteProject(project.id);
    void navigate('/projects', { replace: true, state: { notice: 'Project deleted.' } });
  }

  return (
    <>
      <PageHeader title={project.name} overline={<Link className="back-link" to="/projects">Projects</Link>}
        actions={(
          <>
            <Link to={path + '/edit'} className="button secondary"><Pencil aria-hidden="true" size={16} /> Edit project</Link>
            <Link to={'/sessions/new?projectId=' + project.id} className="button primary"><Plus aria-hidden="true" size={18} /> Log session</Link>
          </>
        )} />
      <Notice />
      <nav className="v2-project-tabs" aria-label="Project workspace">
        {Object.entries(tabs).map(([key, label]) => <Link key={key} to={key === 'journey' ? path : path + '?tab=' + key}
          aria-current={tab === key ? 'page' : undefined}>{label}</Link>)}
        <details ref={historyMenu} className="project-history-menu" data-active={isHistorical || undefined}
          onKeyDown={event => { if (event.key === 'Escape') closeHistoryMenu(); }}>
          <summary>{isHistorical ? historicalTabs[tab as keyof typeof historicalTabs] : 'Historical records'}
            <ChevronDown size={14} aria-hidden="true" /></summary>
          <div className="surface project-history-links">
            {Object.entries(historicalTabs).map(([key, label]) => <Link key={key} to={path + '?tab=' + key} onClick={closeHistoryMenu}
              aria-current={tab === key ? 'page' : undefined}>{label}</Link>)}
          </div>
        </details>
      </nav>
      {tab === 'journey' && <>
        <ProjectSummary project={project} />
        <section aria-labelledby="project-history-heading" className="journey">
          <h2 id="project-history-heading" className="section-heading">Session history</h2>
          <SessionHistory project={project} />
        </section>
        <div className="project-delete-action">
          <button type="button" className="button danger-outline" onClick={() => setConfirming(true)}>
            <Trash2 aria-hidden="true" size={16} /> Delete project
          </button>
        </div>
      </>}
      {tab === 'analytics' && <ProjectAnalytics projectId={project.id} />}
      {tab === 'milestones' && <MilestoneWorkspace projectId={project.id} />}
      {tab === 'challenges' && <ChallengeWorkspace projectId={project.id} />}
      {tab === 'learning' && <div className="v2-page-sections">
        <LearningPractice projectId={project.id} />
        <section><h2 className="section-heading">Learning goals</h2><LearningWorkspace projectId={project.id} /></section>
      </div>}
      {tab === 'github' && <ProjectGitHub projectId={project.id} />}
      {tab === 'insights' && <ProjectInsights projectId={project.id} />}
      {confirming && <ConfirmDelete title="Delete project?" action="Delete project"
        message={'Permanently delete “' + project.name + '”? Remove its sessions, milestones, and challenges first.'}
        onConfirm={remove} onDismiss={() => setConfirming(false)} />}
    </>
  );
}

export function ProjectPage() {
  const { projectId = '' } = useParams();
  const load = useCallback((signal: AbortSignal) => {
    if (!isId(projectId)) return Promise.reject(new ApiError(404, 'NOT_FOUND', 'Project not found.'));
    return getProject(projectId, signal);
  }, [projectId]);
  const { result, retry } = useResource(load);

  if (result.status === 'ready') return <ProjectDetail key={result.data.id} project={result.data} />;
  return (
    <>
      <PageHeader title="Project" overline={<Link className="back-link" to="/projects">Projects</Link>} />
      {result.status === 'loading'
        ? <Loading>Loading project…</Loading>
        : <Failure message={result.error.message} retry={result.error.status === 404 ? undefined : retry} />}
    </>
  );
}
