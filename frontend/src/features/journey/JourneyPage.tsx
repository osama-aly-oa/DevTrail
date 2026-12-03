import { useSearchParams } from 'react-router';
import { isId } from '../../shared/domain';
import { Empty, Failure, Field, Loading } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { getProjectOptions } from '../projects/api';
import { CalendarJourney } from './CalendarJourney';
import { EvolutionPage } from './EvolutionPage';
import { activities } from './api';
import type { JourneyActivity } from './api';

export function JourneyPage() {
  const [query, setQuery] = useSearchParams();
  const rawProject = query.get('projectId') ?? '';
  const projectId = isId(rawProject) ? rawProject : undefined;
  const evolution = query.get('mode') === 'evolution';
  const mode = query.get('mode') === 'weekly' ? 'weekly' : 'daily';
  const requestedActivity = query.get('activity') ?? '';
  const activity: JourneyActivity = Object.hasOwn(activities, requestedActivity) ? requestedActivity as JourneyActivity : 'all';
  const { result: projects, retry } = useResource(getProjectOptions);
  function change(next: { mode?: string; projectId?: string; activity?: JourneyActivity }) {
    const params = new URLSearchParams({ mode: next.mode ?? (evolution ? 'evolution' : mode) });
    const id = next.projectId ?? projectId;
    if (id) params.set('projectId', id);
    const scope = next.activity ?? activity;
    if (scope !== 'all') params.set('activity', scope);
    setQuery(params);
  }
  return <div className="journey-page">
    <header className="journey-modes">
      <h1><span aria-hidden="true" />Development Journey</h1>
      <div className="journey-mode-options" role="group" aria-label="Journey mode">
        {(['daily', 'weekly', 'evolution'] as const).map(value => <button key={value} type="button" aria-pressed={(evolution ? 'evolution' : mode) === value}
          className="button" onClick={() => change({ mode: value })}>
          {value === 'daily' ? 'Daily' : value === 'weekly' ? 'Weekly' : 'Project Evolution'}
        </button>)}
      </div>
      <div className="journey-filters">
      <Field label="Project">{binding => <select {...binding} value={projectId ?? ''} disabled={projects.status !== 'ready'}
        onChange={event => change({ projectId: event.target.value })}>
        <option value="">All Projects</option>
        {projects.status !== 'ready' && projectId && <option value={projectId}>Selected project</option>}
        {projects.status === 'ready' && projects.data.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}
      </select>}</Field>
      <Field label="Activity type">{binding => <select {...binding} value={activity}
        onChange={event => change({ activity: event.target.value as JourneyActivity })}>
        {Object.entries(activities).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select>}</Field>
      </div>
    </header>
    {projects.status === 'error' && <Failure message={projects.error.message} retry={retry} />}
    {evolution ? projectId ? <EvolutionPage key={projectId} projectId={projectId} activity={activity} /> : projects.status === 'loading'
      ? <Loading>Loading projects…</Loading> : <Empty title="Choose one project to view its Evolution." />
      : <CalendarJourney key={mode + '/' + rawProject + '/' + activity} mode={mode} projectId={projectId} activity={activity} />}
  </div>;
}
