import { useSearchParams } from 'react-router';
import { isId } from '../../shared/domain';
import { Empty, Failure, Field, Loading, PageHeader } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { getProjectOptions } from '../projects/api';
import { CalendarJourney } from './CalendarJourney';
import { EvolutionPage } from './EvolutionPage';

export function JourneyPage() {
  const [query, setQuery] = useSearchParams();
  const rawProject = query.get('projectId') ?? '';
  const projectId = isId(rawProject) ? rawProject : undefined;
  const evolution = query.get('mode') === 'evolution';
  const mode = query.get('mode') === 'weekly' ? 'weekly' : 'daily';
  const { result: projects, retry } = useResource(getProjectOptions);
  function change(next: { mode?: string; projectId?: string }) {
    const params = new URLSearchParams({ mode: next.mode ?? (evolution ? 'evolution' : mode) });
    const id = next.projectId ?? projectId;
    if (id) params.set('projectId', id);
    setQuery(params);
  }
  return <>
    <PageHeader title="Development Journey" description="Follow your recorded work and revisit the sessions behind each station." />
    <div className="journey-modes">
      <div className="journey-mode-options" role="group" aria-label="Journey mode">
        {(['daily', 'weekly', 'evolution'] as const).map(value => <button key={value} type="button" aria-pressed={(evolution ? 'evolution' : mode) === value}
          className="button" onClick={() => change({ mode: value })}>
          {value === 'daily' ? 'Daily' : value === 'weekly' ? 'Weekly' : 'Project Evolution'}
        </button>)}
      </div>
      <Field label="Project">{binding => <select {...binding} value={projectId ?? ''} disabled={projects.status !== 'ready'}
        onChange={event => change({ projectId: event.target.value })}>
        <option value="">All Projects</option>
        {projects.status !== 'ready' && projectId && <option value={projectId}>Selected project</option>}
        {projects.status === 'ready' && projects.data.map(project => <option value={project.id} key={project.id}>{project.name}</option>)}
      </select>}</Field>
    </div>
    {projects.status === 'error' && <Failure message={projects.error.message} retry={retry} />}
    {evolution ? projectId ? <EvolutionPage key={projectId} projectId={projectId} /> : projects.status === 'loading'
      ? <Loading>Loading projects…</Loading> : <Empty title="Choose one project to view its Evolution." />
      : <CalendarJourney key={mode + '/' + rawProject} mode={mode} projectId={projectId} />}
  </>;
}
