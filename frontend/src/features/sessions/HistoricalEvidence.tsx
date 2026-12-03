import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { Failure } from '../../shared/ui';
import { useResource } from '../../shared/useResource';
import { listPage } from '../overview/data';
import { Markdown } from '../v2/Markdown';

const evidencePath = '/historical-session-evidence';
type HistoricalRecord = {
  id: string; sessionIds: string[];
} & ({ recordKind: 'reflection'; question: string; answer: string; feedback: string | null }
  | { recordKind: 'challenge'; title: string; description: string; rootCause: string | null;
      investigation: string | null; solution: string | null; lessons: string | null });

export function HistoricalEvidence({ sessionId, projectId, learning, challenge }: {
  sessionId?: string; projectId?: string; learning?: string | null; challenge?: string | null;
}) {
  const [offset, setOffset] = useState(0);
  const load = useCallback((signal: AbortSignal) => listPage<HistoricalRecord>(evidencePath, signal,
    { sessionId, projectId, offset, limit: 10 }), [sessionId, projectId, offset]);
  const { result, retry } = useResource(load);
  if (result.status === 'error') return <Failure message="Historical notes could not be loaded." retry={retry} />;
  if (result.status !== 'ready' || (!result.data.data.length && !offset)) return null;
  return <section>
    <details className="v2-growth-record" open={offset > 0 ? true : undefined}>
      <summary>Historical notes</summary>
      <div className="v2-growth-record-body">
        {result.data.data.map(record => {
          const reflection = record.recordKind === 'reflection';
          const copied = reflection ? learning === 'Historical reflection\n\n' + record.answer
            : challenge === 'Historical challenge\n\n' + record.title + '\n\n' + record.description;
          const notes = reflection ? [['Answer', copied ? null : record.answer], ['Feedback', record.feedback]] : [
            ['Description', copied ? null : record.description], ['Root cause', record.rootCause], ['Investigation', record.investigation],
            ['Historical solution', record.solution], ['Lessons', record.lessons],
          ];
          return <details key={record.recordKind + '/' + record.id}>
            <summary>{reflection ? record.question : record.title}</summary>
            <div className="v2-growth-record-body">
              {copied && <p className="v2-help">This note appears in the session documentation.</p>}
              {notes.map(([label, text]) => text && <div key={label}><strong>{label}</strong><Markdown text={text} /></div>)}
              {record.sessionIds.some(id => id !== sessionId) && <div className="v2-chips">{record.sessionIds.filter(id => id !== sessionId)
                .map(id => <Link className="v2-chip" key={id} to={'/sessions/' + id}>Session {id}</Link>)}</div>}
            </div>
          </details>;
        })}
        <div className="v2-row-actions">
          {offset > 0 && <button className="text-link" type="button" onClick={() => setOffset(offset - 10)}>Previous notes</button>}
          {result.data.pagination.hasMore && <button className="text-link" type="button" onClick={() => setOffset(offset + 10)}>More notes</button>}
        </div>
      </div>
    </details>
  </section>;
}
