import { activityCategories } from '../validation.ts';

export const mockModel = 'devtrail-mock-v1';

export const textFields = ['title', 'workSummary', 'technicalDecisions', 'learningNotes', 'challenges'] as const;
export const metadataFields = ['technologies', 'tags', 'categories'] as const;
export const proposalFields = [...textFields, ...metadataFields] as const;
export type ProposalField = typeof proposalFields[number];
type MetadataField = typeof metadataFields[number];
export type Evidence = { id: string; text: string };
type Attribution = { evidenceIds: string[]; basis: 'observed' | 'inferred' };
type TextProposal = Attribution & { text: string };
type MetadataProposal = Attribution & { items: string[] };
export type Proposal = TextProposal | MetadataProposal;
type StudioProposals = Partial<Record<typeof textFields[number], TextProposal | null> & Record<MetadataField, MetadataProposal | null>>;
type Metadata = Partial<Record<MetadataField, string[]>>;
type MetadataHistory = Evidence & Metadata;
type Project = { name: string; description: string | null; status: string; technologies: string[] };
type StudioContext = { project: Project; current: Partial<Record<typeof textFields[number], Evidence>>; work: Evidence[];
  commits: Evidence[]; branch?: Evidence; metadata?: Metadata; metadataEvidence?: Evidence[]; recent?: MetadataHistory[];
  history: { work?: Evidence; learning?: Evidence; challenge?: Evidence }; target?: ProposalField; variant?: number };
type StageSource = { id: string; date: string; title: string; work: string; learning: string; challenge: string; concepts: string[] };
type InsightContext = { project: Project | null; sessions: number; days: number; minutes: number | null; projects: number;
  latest?: string; learning?: string; challenge?: string; recurringChallenge?: { text: string; count: number }; technology?: string };

export function sanitizedEvidence(text: string) {
  const safe = text.replace(/\r\n/g, '\n').replace(/[\u0000\p{Surrogate}]/gu, '')
    .replace(/-----BEGIN [^-\n]+PRIVATE KEY-----[\s\S]*?(?:-----END [^-\n]+PRIVATE KEY-----|$)/gi, '');
  return safe.split('\n').filter(line => !/(?:gh[pousr]_|github_pat_|sk-(?:proj-)?[a-z\d_-]{12,}|\b(?:api[_-]?key|secret|password|token)\s*[:=]|authorization:\s*bearer\b)/i.test(line)).join('\n').trim();
}

export function excerpt(value: string, length: number) {
  if (length < 1) return '';
  const chars = Array.from(sanitizedEvidence(value).replace(/\s+/g, ' '));
  if (chars.length <= length) return chars.join('');
  const prefix = chars.slice(0, length - 1).join('');
  const boundary = prefix.lastIndexOf(' ');
  return (boundary > length / 2 ? prefix.slice(0, boundary) : prefix).trimEnd() + '…';
}

const recorded = (source?: Evidence): TextProposal | null => source
  ? { text: source.text, evidenceIds: [source.id], basis: 'observed' } : null;
const suggested = (text: string, ...sources: (Evidence | undefined)[]): TextProposal => ({ text,
  evidenceIds: [...new Set(sources.flatMap(source => source ? [source.id] : []))], basis: 'inferred' });
const quote = (text: string) => '“' + text + '”';
const example = (source?: Evidence) => source ? quote(excerpt(source.text, 120)) : '';

const technologyNames = [
  ['TypeScript', 'tsc'], ['JavaScript', 'ECMAScript'], ['React', 'ReactJS', 'React.js'], ['Node.js', 'NodeJS', 'node js'],
  ['PostgreSQL', 'Postgres'], ['Prisma'], ['Express', 'Express.js'], ['Vite'], ['Playwright'], ['Vitest'], ['Tailwind CSS', 'Tailwind'],
  ['Python'], ['Django'], ['FastAPI'], ['Rust'], ['Go', 'Golang'], ['Java'], ['Kotlin'], ['Swift'], ['C#', 'CSharp'],
  ['.NET', 'dotnet'], ['Docker'], ['Kubernetes', 'k8s'], ['Redis'], ['SQLite'], ['MySQL'], ['GraphQL'], ['GitHub Actions'],
] as const;

const categorySignals: Record<typeof activityCategories.options[number], RegExp> = {
  'Feature Development': /\b(add(?:ed|ing)?|implement\w*|features?|introduced?|support(?:ed)?)\b/i,
  'Bug Fixing': /\b(fix(?:e[ds]|ing)?|bugs?|debug\w*|regressions?|errors?|crash\w*)\b/i,
  'Learning': /\b(learn\w*|stud(?:y|ied)|tutorials?|experiment\w*|practic\w*)\b/i,
  'Refactoring': /\b(refactor\w*|simplif\w*|extract\w*|deduplicat\w*)\b/i,
  'Testing': /\b(tests?|tested|testing|fixtures?|coverage|assertions?|specs?)\b/i,
  'Architecture & System Design': /\b(architect\w*|system[ -]design|data[ -]model\w*|schema\w*)\b/i,
  'Documentation': /\b(docs?|document(?:ation|ed|ing)?|readme|guides?|changelog)\b/i,
  'DevOps & Deployment': /\b(devops|deploy\w*|docker|kubernetes|pipelines?|ci|cd|releases?)\b/i,
  'Code Review': /\b(review\w*|pull[ -]requests?|code[ -]review)\b/i,
};

const topicTags = {
  accessibility: /\b(accessib\w*|aria|a11y|screen[ -]reader)\b/i,
  analytics: /\b(analytics|metrics|heatmaps?)\b/i,
  api: /\b(api|endpoints?|routes?|graphql)\b/i,
  authentication: /\b(auth(?:entication|orization)?|login|sign[ -]in|oauth)\b/i,
  'bug-fix': categorySignals['Bug Fixing'],
  database: /\b(database\w*|sql|queries|schema\w*|migrations?)\b/i,
  documentation: categorySignals.Documentation,
  parser: /\b(pars(?:e|er|ing)|tokeni[sz]\w*|tokens?)\b/i,
  performance: /\b(performance|latency|cach\w*|profil\w*)\b/i,
  refactoring: categorySignals.Refactoring,
  testing: categorySignals.Testing,
  validation: /\b(validat\w*|constraints?)\b/i,
};

const labelKey = (label: string) => label.normalize('NFC').toLowerCase();
function metadataKey(field: MetadataField, label: string) {
  const key = labelKey(label);
  const aliases = field === 'technologies' ? technologyNames.find(names => names.some(name => labelKey(name) === key)) : undefined;
  return aliases ? labelKey(aliases[0]) : key;
}
const mentions = (text: string, label: string) => new RegExp(
  String.raw`(?<![\p{L}\p{N}])${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`, 'iu',
).test(text);

function metadataProposals(context: StudioContext, choose: (length: number) => number) {
  const { project, current, work, commits, branch, metadata, metadataEvidence = [], recent = [], target, variant } = context;
  const active = [...work, ...Object.values(current), ...commits, ...(branch ? [branch] : []), ...metadataEvidence];
  const projectSource = { id: 'project', text: [project.name, project.description].filter(Boolean).join(' ') };
  type Candidate = { label: string; score: number; source: Evidence };
  const candidates: Record<MetadataField, Map<string, Candidate>> = { technologies: new Map(), tags: new Map(), categories: new Map() };
  function offer(field: MetadataField, raw: string, score: number, source: Evidence) {
    const label = sanitizedEvidence(raw).normalize('NFC');
    if (!label || Array.from(label).length > 80 || /[,\r\n]|:\/\/|^www\./i.test(label)) return;
    if (field === 'categories' && !activityCategories.safeParse(label).success) return;
    const key = metadataKey(field, label);
    const prior = candidates[field].get(key);
    if (!prior || prior.score < score) {
      candidates[field].set(key, { label, score, source });
    }
  }

  const mentionedInWork = (label: string) => active.find(source => mentions(source.text, label));
  for (const label of project.technologies) {
    const source = mentionedInWork(label);
    offer('technologies', label, source ? 5 : 2, source ?? projectSource);
  }
  for (const names of technologyNames) {
    const configured = project.technologies.find(label => names.some(name => labelKey(name) === labelKey(label)));
    const source = active.find(item => names.some(name => (name !== 'Go' || configured) && mentions(item.text, name)));
    if (source) offer('technologies', configured ?? names[0], 5, source);
  }
  for (const previous of recent) {
    const related = active.some(source => (source.text.match(/[\p{L}\p{N}]{4,}/gu) ?? [])
      .some(word => !/^(?:added|this|that|with|from|work|update[ds]?|using|review\w*|tests?|fixe[ds])$/i.test(word) && mentions(previous.text, word)));
    for (const field of metadataFields) {
      for (const label of previous[field] ?? []) {
        const source = mentionedInWork(label);
        if (source || related) offer(field, label, source ? 5 : 3, source ?? previous);
      }
    }
  }
  for (const [label, pattern] of Object.entries(topicTags)) {
    const source = active.find(item => pattern.test(item.text));
    if (source || pattern.test(projectSource.text)) offer('tags', label, source ? 4 : 1, source ?? projectSource);
  }
  for (const label of activityCategories.options) {
    const source = active.find(item => categorySignals[label].test(item.text) ||
      (label === 'Learning' && item === current.learningNotes));
    if (source) offer('categories', label, 4, source);
  }

  const proposals: Partial<Record<MetadataField, MetadataProposal>> = {};
  for (const field of metadataFields) {
    if (target && target !== field) continue;
    const existing = new Set((metadata?.[field] ?? []).map(labelKey));
    const existingKeys = new Set((metadata?.[field] ?? []).map(label => metadataKey(field, label)));
    const ranked = [...candidates[field].entries()].filter(([key]) => !existingKeys.has(key)).map(([, item]) => item)
      .sort((a, b) => b.score - a.score);
    const selected = [];
    const remaining = (field === 'categories' ? activityCategories.options.length : 24) - existing.size;
    if (target === field && variant !== undefined && remaining > 0 && ranked.length) {
      // Leave other supported additions available for the next targeted review.
      selected.push(ranked[(Math.max(0, variant - 1)) % Math.min(3, ranked.length)]);
    } else while (ranked.length && selected.length < Math.min(3, remaining)) {
      const tieCount = ranked.filter(item => item.score === ranked[0].score).length;
      selected.push(ranked.splice(choose(tieCount), 1)[0]);
    }
    if (selected.length) proposals[field] = { items: selected.map(item => item.label),
      evidenceIds: [...new Set(selected.map(item => item.source.id))], basis: 'inferred' };
  }
  return proposals;
}

export function createMockAi(choose = (length: number) => Math.floor(Math.random() * length)) {
  const pick = <T>(options: readonly T[]): T => options[choose(options.length)];

  function propose(context: StudioContext): StudioProposals {
    const { project, current, work, commits, branch, history, target, variant } = context;
    const select = <T>(options: readonly T[]): T => variant === undefined ? pick(options) : options[variant % options.length];
    const projectName = excerpt(project.name, 64) || 'this project';
    const currentWork = current.workSummary ?? work[0];
    const cues = [
      { source: current.learningNotes, label: 'Recorded learning' },
      { source: current.challenges, label: 'Recorded challenge' },
      { source: current.technicalDecisions, label: 'Recorded decision' },
    ];
    const subject = current.title ?? currentWork ?? commits[0] ?? cues.find(cue => cue.source)?.source;
    const topic = example(currentWork ?? commits[0] ?? history.work ?? subject);
    const technology = excerpt(project.technologies[0] ?? '', 45);
    const plan = technology ? technology + ' work in ' + projectName : projectName;
    const hasTopic = Boolean(topic || technology || project.description);
    const brief = currentWork ? excerpt(currentWork.text, 380) : '';
    const noteDetails = work.filter(item => item !== currentWork).slice(0, 3);
    const commitsText = commits.slice(0, 4).map(commit => quote(excerpt(commit.text, 150))).join(', ');
    const git = commitsText ? select([
      'Selected GitHub evidence records ' + commitsText + '.',
      'The selected commit summaries describe ' + commitsText + '.',
      'The selected commits document ' + commitsText + '.',
    ]) : '';
    const summaryParts = [brief ? select([
      'Session notes record ' + quote(brief) + '.',
      'Documented work in ' + projectName + ' includes ' + quote(brief) + '.',
      'The session record describes ' + quote(brief) + '.',
    ]) : '', ...noteDetails.map(detail => 'Also noted ' + quote(excerpt(detail.text, 180)) + '.'), git];
    const summaryEvidence = [currentWork, ...noteDetails, ...commits.slice(0, 4)];
    if (!brief && !git) {
      if (current.title) {
        const title = quote(excerpt(current.title.text, 160));
        summaryParts.push(select(['The session title gives the focus as ' + title + '.', 'The documented focus in ' + projectName + ' is ' + title + '.']));
        summaryEvidence.push(current.title);
      }
      for (const { source, label } of cues) {
        if (!source) continue;
        const detail = quote(excerpt(source.text, 180));
        summaryParts.push(select([label + ' · ' + detail + '.', 'The session includes this ' + label.toLowerCase() + ' · ' + detail + '.']));
        summaryEvidence.push(source);
      }
      if (!summaryParts.some(Boolean) && branch) {
        const name = quote(excerpt(branch.text, 160));
        summaryParts.push(select(['Selected GitHub branch · ' + name + '.', 'The selected branch in ' + projectName + ' is ' + name + '.']));
        summaryEvidence.push(branch);
      }
    }
    const summary = summaryParts.filter(Boolean).join(' ');
    const title = subject && excerpt(subject.text, 105);
    const reviewedNote = (source: Evidence | undefined, label: string) => source && target && variant
      ? { text: select([source.text, label + ' for this session · ' + excerpt(source.text, 1000),
        'Session ' + label.toLowerCase() + ' · ' + excerpt(source.text, 1000)]), evidenceIds: [source.id], basis: 'observed' as const }
      : recorded(source);
    const values = {
      title: current.title && !(target === 'title' && variant) ? recorded(current.title) : subject && title ? {
        text: target === 'title' && variant ? select([title, excerpt(projectName + ' · ' + title, 160),
          excerpt(title + ' · ' + projectName, 160)]) : select([title, excerpt(projectName + ' · ' + title, 160)]),
        evidenceIds: [subject.id], basis: 'observed',
      } : null,
      workSummary: summary ? { text: summary, evidenceIds: [...new Set(summaryEvidence.flatMap(item => item ? [item.id] : []))], basis: 'observed' } : null,
      technicalDecisions: reviewedNote(current.technicalDecisions, 'Decision') ?? (hasTopic ? suggested(topic ? select([
        'For ' + topic + ', consider recording the chosen approach and one trade-off.',
        'Before the next change involving ' + topic + ', compare two approaches and note why one fits.',
      ]) : 'Record the constraint and trade-off behind the next decision in ' + plan + '.', currentWork, commits[0], history.work, subject) : null),
      learningNotes: reviewedNote(current.learningNotes, 'Learning') ?? (hasTopic || history.learning ? suggested(history.learning ? select([
        'Revisit the earlier learning note ' + example(history.learning) + ' and try it in a small example.',
        'Use ' + example(history.learning) + ' as a follow-up topic and record what you can now explain.',
      ]) : topic ? select(['Explore ' + topic + ' in isolation and note a technique worth reusing.',
        'Try a small example related to ' + topic + ' and write down what it clarifies.']) : select([
        'Write a small ' + plan + ' example that explains one new concept.', 'Pick one technique from ' + plan + ' to practice and explain.']),
      history.learning ?? currentWork ?? commits[0] ?? history.work ?? subject) : null),
      challenges: reviewedNote(current.challenges, 'Challenge') ?? (hasTopic || history.challenge ? suggested(history.challenge ? select([
        'Check whether the previously recorded difficulty ' + example(history.challenge) + ' recurs in this work.',
        'Before continuing, try a focused check for ' + example(history.challenge) + ' and record the result.',
      ]) : topic ? select(['A possible challenge is verifying the expected behavior for ' + topic + '. Define a check before the next change.',
        'For ' + topic + ', identify one boundary case that might be hard to verify and plan a focused check.']) : select([
        'A possible challenge in ' + plan + ' is unclear acceptance criteria. Write down one expected result before starting.',
        'Before the next change in ' + plan + ', identify one constraint and how to verify it.']),
      history.challenge ?? currentWork ?? commits[0] ?? history.work ?? subject) : null),
      technologies: null, tags: null, categories: null,
      ...metadataProposals(context, choose),
    } satisfies Required<StudioProposals>;
    return target ? { [target]: values[target] } : values;
  }

  async function stages(sources: StageSource[]) {
    const days: StageSource[][] = [];
    for (const source of sources) {
      const last = days.at(-1);
      if (last?.[0].date === source.date) last.push(source);
      else days.push([source]);
    }
    const count = Math.min(days.length, 12, Math.max(2, Math.ceil(sources.length / 4)));
    return Array.from({ length: count }, (_, index) => {
      const members = days.slice(Math.floor(index * days.length / count), Math.floor((index + 1) * days.length / count)).flat();
      const representative = pick([members[0], members.at(-1)!]);
      const concepts = new Map<string, string[]>();
      const challenges = new Map<string, { text: string; count: number }>();
      for (const member of members) {
        for (const label of new Set([...member.concepts, ...(member.learning ? ['Learning · ' + member.learning] : [])])) {
          const ids = concepts.get(label) ?? [];
          ids.push(member.id);
          concepts.set(label, ids);
        }
        if (member.challenge) {
          const key = member.challenge.toLowerCase();
          const item = challenges.get(key) ?? { text: member.challenge, count: 0 };
          item.count++;
          challenges.set(key, item);
        }
      }
      const challenge = [...challenges.values()].sort((a, b) => b.count - a.count)[0];
      const summary = [pick(['Recorded work includes ', 'A documented focus was ']) + quote(representative.work) + '.',
        challenge ? (challenge.count > 1 ? 'Recurring recorded challenge ' : 'Recorded challenge ') + quote(challenge.text) + '.' : ''];
      return {
        title: representative.title || excerpt(representative.work, 100), summary: summary.filter(Boolean).join(' '),
        sessionIds: members.map(member => member.id), accomplishments: members.filter(member => member !== representative).slice(0, 12)
          .map(member => ({ text: member.work, sessionIds: [member.id] })),
        concepts: [...concepts].slice(0, 12).map(([text, sessionIds]) => ({ text, sessionIds })),
      };
    });
  }

  function insight(context: InsightContext) {
    const { project, sessions, days, minutes, projects, latest, learning, challenge, recurringChallenge, technology } = context;
    const label = project ? excerpt(project.name, 50) || 'this project' : 'the workspace';
    const retrospective = project?.status === 'completed' || project?.status === 'archived';
    if (!sessions) return { status: 'empty' as const, observation: null,
      shortRecommendation: retrospective ? 'Write a retrospective' : 'Log a session',
      recommendation: retrospective
        ? 'Write a short retrospective for ' + label + ' from the work you want to remember.'
        : 'Finalize a session for ' + label + ' and record one result' + (technology ? ' from your ' + technology + ' work.' : '.') };
    const plural = (count: number, name: string) => count + ' ' + name + (count === 1 ? '' : 's');
    const observations = [label + ' · ' + plural(sessions, 'finalized session') + ' on ' + plural(days, 'active day') +
      (project ? '' : ' across ' + plural(projects, 'project')) + (minutes === null ? '.' : ' · ' + plural(minutes, 'recorded minute') + '.')];
    if (latest) observations.push('Recent work · ' + quote(latest) + '.');
    if (recurringChallenge) observations.push('Recorded in at least ' + plural(recurringChallenge.count, 'session') + ' · ' + quote(recurringChallenge.text) + '.');
    else if (learning) observations.push('Recorded learning · ' + quote(learning) + '.');
    const blocker = recurringChallenge?.text ?? challenge;
    const next = blocker ? [
      'Run one focused check for ' + quote(blocker) + ' and record the outcome in the next session.',
      'Break ' + quote(blocker) + ' into a small test you can repeat in the next session.',
    ] : learning ? [
      'Apply ' + quote(learning) + ' to one small change and record what you learned.',
      'Revisit ' + quote(learning) + ' in a short practice session and compare the result.',
    ] : latest ? ['Follow up on ' + quote(latest) + ' with one next action and a check you can repeat.',
      'Record a small before-and-after observation for ' + quote(latest) + '.'] : [
      'Add a short work note to the next ' + (technology ? technology + ' ' : '') + 'session for ' + label + '.',
      'Schedule the next small task for ' + label + ' and record the result and time spent.',
    ];
    const topic = blocker ?? learning ?? latest ?? technology;
    const action = blocker ? 'Check' : learning ? 'Practice' : 'Review';
    const shortRecommendation = topic ? action + ' ' + quote(excerpt(topic, 20)) : 'Record one result';
    return { status: 'ready' as const, observation: observations.join(' '), recommendation: pick(next), shortRecommendation };
  }

  return { propose, stages, insight };
}

export type MockAi = ReturnType<typeof createMockAi>;
