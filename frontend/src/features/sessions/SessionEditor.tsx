import { useRef, useState } from 'react';
import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { CheckCircle2, ChevronDown, FileText, GitBranch, NotebookPen, Save } from 'lucide-react';
import { Link } from 'react-router';
import { isCalendarDate, optionalText, textError, todayInIstanbul } from '../../shared/domain';
import { Field, focusInvalid } from '../../shared/ui';
import type { Project } from '../projects/api';
import { externalUrl, splitList } from '../v2/format';
import { categories } from './api';
import type { DevelopmentSession, SessionInput } from './api';
import type { GitHubSelection, SavedContext } from '../github/api';
import { SessionGithubContext } from '../github/SessionGithubContext';
import { SessionStudio } from './SessionStudio';
import { proposalFields, proposalMetadataFields } from './ai';
import type { Approval, ProposalField, ProposalValues } from './ai';
import '../v2/features.css';
import './studio.css';

export const sessionTextFields = [
  { name: 'title', label: 'Session title', max: 160 },
  { name: 'workSummary', label: 'Work summary', max: 5_000 },
  { name: 'technicalDecisions', label: 'Technical decisions', max: 5_000 },
  { name: 'learningNotes', label: 'Learning notes', max: 5_000 },
  { name: 'challenges', label: 'Challenges', max: 5_000 },
] as const;

type SessionTextField = typeof sessionTextFields[number]['name'];
export type SessionDraft = Record<SessionTextField, string> & {
  projectId: string; sessionDate: string; durationMinutes: string;
  technologies: string; tags: string; categories: string[]; references: string;
  githubSelection?: GitHubSelection;
  approved?: {
    fields: Partial<Record<ProposalField, { receipt: string; value: string | string[] }[]>>;
    originals: Partial<Pick<SessionDraft, ProposalField>>;
  };
};

export function makeSessionDraft(session?: DevelopmentSession, projectId = ''): SessionDraft {
  return {
    projectId: session?.projectId ?? projectId,
    sessionDate: session?.sessionDate ?? todayInIstanbul(),
    durationMinutes: session?.durationMinutes?.toString() ?? '',
    title: session?.title ?? '',
    workSummary: session?.workSummary ?? '',
    learningNotes: session?.learningNotes ?? '',
    technicalDecisions: session?.technicalDecisions ?? '',
    challenges: session?.challenges ?? '',
    technologies: session?.technologies?.join(', ') ?? '',
    tags: session?.tags?.join(', ') ?? '',
    categories: session?.categories ?? [],
    references: session?.references?.join('\n') ?? '',
  };
}

export function SessionEditor({ projects, draft, onEdit, onSave, busy, error, finalized, sessionId, revision, returnUrl, savedContext }: {
  projects: Project[]; draft: SessionDraft; onEdit: Dispatch<SetStateAction<SessionDraft>>;
  onSave: (data: SessionInput) => void; busy: boolean; error: string; finalized?: boolean; returnUrl?: string;
  sessionId?: string; revision?: number; savedContext?: SavedContext;
}) {
  const [errors, setErrors] = useState<Partial<Record<keyof SessionDraft, string>>>({});
  const githubDetails = useRef<HTMLDetailsElement>(null);
  const [editorVersion, setEditorVersion] = useState(0);
  const [metadataOpen, setMetadataOpen] = useState(true);
  const pending = draft.approved;
  const values: ProposalValues = {
    ...Object.fromEntries(sessionTextFields.map(({ name }) => [name, draft[name].trim() || undefined])),
    technologies: splitList(draft.technologies).map(label => label.normalize('NFC')),
    tags: splitList(draft.tags).map(label => label.normalize('NFC')),
    categories: draft.categories,
  };
  const accepted = pending ? proposalFields.filter(key => pending.fields[key] && values[key]?.length) : [];
  const generationValues = { ...values };
  for (const { name } of sessionTextFields) {
    // Keep prior generated wording out of the evidence, including wording derived from private context.
    if (pending?.fields[name]) generationValues[name] = pending.originals[name]?.trim() || undefined;
  }
  const omitMetadataEvidence = proposalMetadataFields.filter(field => pending?.fields[field]);
  function edit<K extends keyof SessionDraft>(field: K, value: SessionDraft[K]) {
    setEditorVersion(version => version + 1);
    setErrors(current => current[field] ? { ...current, [field]: undefined } : current);
    onEdit(current => ({ ...current, [field]: value, ...(field === 'projectId' ? { githubSelection: undefined, approved: undefined }
      : field === 'sessionDate' ? { approved: undefined } : {}) }));
  }
  function applyProposals(proposed: Partial<Record<ProposalField, { receipt: string; value: string | string[] }>>) {
    onEdit(current => {
      const fields = { ...current.approved?.fields };
      const originals = { ...current.approved?.originals };
      const changes: Partial<Pick<SessionDraft, ProposalField>> = {};
      for (const field of proposalFields) {
        const approval = proposed[field];
        if (!approval) continue;
        const suggestion = approval.value;
        if (field === 'categories') {
          if (!Array.isArray(suggestion)) continue;
          originals.categories ??= current.categories;
          changes[field] = [...new Set([...current[field], ...suggestion])];
        } else if (field === 'technologies' || field === 'tags') {
          if (!Array.isArray(suggestion)) continue;
          originals[field] ??= current[field];
          changes[field] = splitList([current[field], ...suggestion].join(', ')).join(', ');
        } else if (typeof suggestion === 'string') {
          originals[field] ??= current[field];
          changes[field] = suggestion;
        } else {
          continue;
        }
        fields[field] = Array.isArray(suggestion) ? [...(fields[field] ?? []), approval] : [approval];
      }
      return { ...current, ...changes, approved: { originals, fields } };
    });
  }
  function undoProposals() {
    setEditorVersion(version => version + 1);
    onEdit(current => ({ ...current, ...current.approved?.originals, approved: undefined }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const status = submitter instanceof HTMLButtonElement && submitter.value === 'draft' ? 'draft' :
      finalized || (submitter instanceof HTMLButtonElement && submitter.value === 'final') ? 'final' : 'draft';
    const durationMinutes = draft.durationMinutes.trim() ? Number(draft.durationMinutes) : null;
    const references = splitList(draft.references, 'links');
    const technologies = splitList(draft.technologies);
    const tags = splitList(draft.tags);
    const nextErrors: typeof errors = {
      projectId: projects.some(project => project.id === draft.projectId) ? undefined : 'Choose a project.',
      sessionDate: !isCalendarDate(draft.sessionDate) ? 'Enter a valid session date.' :
        draft.sessionDate > todayInIstanbul() ? 'Choose today or an earlier date in Europe/Istanbul.' : undefined,
      durationMinutes: durationMinutes !== null && (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440)
        ? 'Enter a whole number from 1 to 1440.' : undefined,
      references: references.length > 24 || references.some(value => !externalUrl(value) || value.length > 2048)
        ? 'Enter up to 24 HTTP or HTTPS links, one per line.' : undefined,
      technologies: technologies.length > 24 || technologies.some(value => textError(value, 'Technology', 80))
        ? 'Enter up to 24 technologies with at most 80 characters each.' : undefined,
      tags: tags.length > 24 || tags.some(value => textError(value, 'Tag', 80))
        ? 'Enter up to 24 tags with at most 80 characters each.' : undefined,
    };
    for (const { name, label, max } of sessionTextFields) {
      nextErrors[name] = textError(draft[name], label, max, (name === 'workSummary' || name === 'title') && status === 'final');
    }
    setErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) {
      if (nextErrors.references || nextErrors.technologies || nextErrors.tags) setMetadataOpen(true);
      focusInvalid(event.currentTarget);
      return;
    }
    const approvals = new Map<string, Approval>();
    for (const field of accepted) {
      const suggestions = pending?.fields[field] ?? [];
      for (const { receipt, value } of suggestions) {
        const approval = approvals.get(receipt) ?? { receipt, keys: [], editedKeys: [] };
        const exact = suggestions.length === 1 && JSON.stringify(values[field]) === JSON.stringify(value);
        if (exact) approval.keys.push(field);
        else (approval.editedKeys ??= []).push(field);
        approvals.set(receipt, approval);
      }
    }
    const [firstApproval, ...additional] = approvals.values();
    onSave({
      projectId: draft.projectId, sessionDate: draft.sessionDate, durationMinutes, status, references, technologies, tags,
      title: optionalText(draft.title), workSummary: draft.workSummary.trim(),
      technicalDecisions: optionalText(draft.technicalDecisions), learningNotes: optionalText(draft.learningNotes),
      challenges: optionalText(draft.challenges), categories: draft.categories,
      githubSelection: draft.githubSelection,
      generatedFields: firstApproval && { ...firstApproval, additional: additional.length ? additional : undefined },
    });
  }

  const ready = Boolean(draft.title.trim() && draft.workSummary.trim());

  return <form className="form-stack session-editor" aria-label="Session Studio" onSubmit={submit} noValidate>
    <section className="studio-session-context studio-surface" aria-labelledby="studio-context-heading">
      <div className="studio-section-header">
        <h2 id="studio-context-heading">Session details</h2>
        {sessionId && <span className={finalized ? 'v2-chip v2-chip-positive' : 'v2-chip v2-chip-accent'}>{finalized ? 'Finalized' : 'Draft'}</span>}
      </div>
      <div className="form-grid studio-context-grid">
      <Field label="Project" error={errors.projectId}>
        {binding => <select {...binding} name="projectId" required value={draft.projectId} disabled={accepted.length > 0}
          onChange={event => edit('projectId', event.target.value)}>
          <option value="">Choose a project</option>
          {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
        </select>}
      </Field>
      <div className="field studio-branch-field">
        <span className="design-eyebrow">Branch source</span>
        <button type="button" className="button secondary" aria-label="Open GitHub branch context" onClick={() => {
          if (!githubDetails.current) return;
          githubDetails.current.open = true;
          githubDetails.current.querySelector<HTMLElement>('summary')?.focus();
        }}><GitBranch size={16} aria-hidden="true" /><span>{draft.githubSelection ? `${draft.githubSelection.commitShas.length} commits selected` : savedContext?.branch || 'Choose branch'}</span></button>
      </div>
      <Field label="Session date" error={errors.sessionDate}>
        {binding => <input {...binding} type="date" name="sessionDate" min="0001-01-01" max={todayInIstanbul()} required
          value={draft.sessionDate} disabled={accepted.length > 0} onChange={event => edit('sessionDate', event.target.value)} />}
      </Field>
      <Field label="Duration in minutes" error={errors.durationMinutes} optional>
        {binding => <input {...binding} name="durationMinutes" type="number" min={1} max={1440} step={1}
          value={draft.durationMinutes} onChange={event => edit('durationMinutes', event.target.value)} />}
      </Field>
      </div>
      {accepted.length > 0 && <div className="studio-applied" role="status">
        <span><CheckCircle2 size={17} aria-hidden="true" /> {accepted.length} {accepted.length === 1 ? 'proposal' : 'proposals'} applied. Save or undo to change the project or date.</span>
        <button type="button" className="text-link" onClick={undoProposals}>Undo applied proposals</button>
      </div>}
    </section>
    <div className="studio-tools" aria-label="Session tools">
      <SessionGithubContext key={'github-' + draft.projectId} detailsRef={githubDetails} projectId={draft.projectId} selection={draft.githubSelection}
        savedContext={savedContext} onChange={selection => edit('githubSelection', selection)} />
      <SessionStudio key={'studio-' + draft.projectId} projectId={draft.projectId} sessionDate={draft.sessionDate}
        sessionId={sessionId} revision={revision} selection={draft.githubSelection} editorVersion={editorVersion}
        savedCommitCount={savedContext?.archivedAt === null ? savedContext.commits.length : 0}
        savedBranch={savedContext?.archivedAt === null ? savedContext.branch ?? undefined : undefined}
        values={values} generationValues={generationValues} omitMetadataEvidence={omitMetadataEvidence} onApply={applyProposals} />
    </div>
    <div className="studio-workspace" aria-label="Session documentation">
      <section className="studio-writing" aria-label="Work and decisions">
        <div className="studio-writing-card studio-surface">
          <Field label="Session title" error={errors.title}>
            {binding => <input {...binding} name="title" dir="auto" placeholder="What did you work on?"
              value={draft.title} onChange={event => edit('title', event.target.value)} />}
          </Field>
        </div>
        <div className="studio-writing-card studio-surface">
          <Field label="Work summary" error={errors.workSummary}>
            {binding => <textarea {...binding} name="workSummary" rows={6} dir="auto" placeholder="Record what changed and why it mattered."
              value={draft.workSummary} onChange={event => edit('workSummary', event.target.value)} />}
          </Field>
        </div>
        <div className="studio-writing-card studio-surface">
          <Field label="Technical decisions" error={errors.technicalDecisions} optional>
            {binding => <textarea {...binding} name="technicalDecisions" rows={5} dir="auto" value={draft.technicalDecisions}
              onChange={event => edit('technicalDecisions', event.target.value)} />}
          </Field>
        </div>
        <details className="studio-metadata studio-surface" open={metadataOpen} onToggle={event => setMetadataOpen(event.currentTarget.open)}>
          <summary><NotebookPen size={16} aria-hidden="true" /><span>Tags, categories and references</span><ChevronDown size={16} aria-hidden="true" /></summary>
          <div className="studio-metadata-content">
            <div className="form-grid studio-metadata-grid">
              <Field label="Technologies" error={errors.technologies} optional>
                {binding => <input {...binding} name="technologies" placeholder="React, PostgreSQL" value={draft.technologies}
                  onChange={event => edit('technologies', event.target.value)} />}
              </Field>
              <Field label="Tags" error={errors.tags} optional>
                {binding => <input {...binding} name="tags" placeholder="accessibility, testing" value={draft.tags}
                  onChange={event => edit('tags', event.target.value)} />}
              </Field>
            </div>
            <fieldset className="v2-option-field">
              <legend>Activity categories</legend>
              <div className="v2-option-chips">{categories.map(category => <label key={category}>
                <input type="checkbox" checked={draft.categories.includes(category)} onChange={event => edit('categories',
                  event.target.checked ? [...draft.categories, category] : draft.categories.filter(value => value !== category))} />
                <span>{category}</span>
              </label>)}</div>
            </fieldset>
            <Field label="Reference links" error={errors.references} optional>
              {binding => <textarea {...binding} name="references" placeholder="One URL per line"
                value={draft.references} rows={2} onChange={event => edit('references', event.target.value)} />}
            </Field>
          </div>
        </details>
      </section>
      <aside className="studio-writing" aria-label="Learning and challenges">
        {sessionTextFields.slice(3).map(({ name, label }) => <div className="studio-writing-card studio-surface" key={name}>
          <Field label={label} error={errors[name]} optional>
            {binding => <textarea {...binding} name={name} rows={6} dir="auto" value={draft[name]}
              onChange={event => edit(name, event.target.value)} />}
          </Field>
        </div>)}
      </aside>
    </div>
    {error && <p className="inline-error" role="alert">{error}</p>}
    <div className="studio-dock studio-surface">
      <div className="studio-dock-note">
        {ready ? <CheckCircle2 size={16} aria-hidden="true" /> : <FileText size={16} aria-hidden="true" />}
        <span>{finalized ? 'Finalized session' : ready ? 'Title and summary ready' : 'A draft only needs a project and date'}</span>
      </div>
      <div className="form-actions">
        {returnUrl && <Link className="button secondary" to={returnUrl}>Cancel</Link>}
        {!finalized && <button className="button secondary" type="submit" value="draft" disabled={busy}>Save draft</button>}
        <button className="button primary" type="submit" value="final" disabled={busy}>
          <Save size={16} aria-hidden="true" /> {busy ? 'Saving…' : finalized ? 'Save changes' : 'Finalize session'}
        </button>
        {finalized && <button className="button secondary" type="submit" value="draft" disabled={busy}>Move to draft</button>}
      </div>
    </div>
  </form>;
}
