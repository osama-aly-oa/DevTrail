import { z } from 'zod';
import type { Database } from '../database.ts';
import { excerpt } from '../integrations/mock-ai.ts';
import type { MockAi } from '../integrations/mock-ai.ts';
import { HttpError } from '../middleware/error-handler.ts';
import { calendarDate, id } from '../validation.ts';
import { publicHistory, publicRecord } from './ai.ts';
import { overviewPeriod } from './analytics.ts';
import { dateForDatabase } from './date.ts';

export const insightsQuery = z.strictObject({ projectId: id.optional(), from: calendarDate.optional(), to: calendarDate.optional() })
  .refine(({ from, to }) => !from || !to || from <= to);

export async function getInsights(database: Database, mock: MockAi, filter: z.infer<typeof insightsQuery>) {
  const { projectId } = filter;
  const scope = { projectId: projectId?.toString() ?? null, ...overviewPeriod(filter) };
  const where = { projectId, status: 'final', sessionDate: {
    gte: scope.from ? dateForDatabase(scope.from) : undefined,
    lte: scope.to ? dateForDatabase(scope.to) : undefined,
  } };
  return database.prisma.$transaction(async tx => {
    const project = projectId === undefined ? null : await tx.project.findUnique({ where: { id: projectId },
      select: { name: true, description: true, technologies: true, status: true } });
    if (projectId !== undefined && !project) throw new HttpError(404, 'NOT_FOUND', 'Project not found.');
    const days = await tx.developmentSession.groupBy({ where, by: ['sessionDate'], _count: { _all: true }, _sum: { durationMinutes: true } });
    const projects = await tx.developmentSession.groupBy({ where, by: ['projectId'] });
    const examples = await tx.developmentSession.findMany({ where: { ...publicHistory, ...where },
      orderBy: [{ sessionDate: 'desc' }, { id: 'desc' }], take: 32,
      select: { id: true, title: true, workSummary: true, technologies: true, learningNotes: true,
        challengesNotes: true, difficulties: true, generatedFields: true } });
    const cited = new Set<bigint>();
    const eligible = examples.filter(row => publicRecord(row.generatedFields));
    function first(select: (row: typeof eligible[number]) => string | null) {
      for (const row of eligible) {
        const text = excerpt(select(row) ?? '', 60);
        if (text) { cited.add(row.id); return text; }
      }
    }
    const challenges = new Map<string, { text: string; ids: bigint[] }>();
    for (const row of eligible) {
      const text = excerpt(row.challengesNotes || row.difficulties || '', 5000);
      if (!text) continue;
      const key = text.toLowerCase();
      const item = challenges.get(key) ?? { text: excerpt(text, 58), ids: [] };
      item.ids.push(row.id);
      challenges.set(key, item);
    }
    const repeated = [...challenges.values()].sort((a, b) => b.ids.length - a.ids.length).find(item => item.ids.length > 1);
    repeated?.ids.slice(0, 5).forEach(id => cited.add(id));
    const response = mock.insight({ project, sessions: days.reduce((sum, item) => sum + item._count._all, 0), days: days.length,
      minutes: days.some(item => item._sum.durationMinutes !== null) ? days.reduce((sum, item) => sum + (item._sum.durationMinutes ?? 0), 0) : null,
      projects: projects.length, latest: first(row => row.title || row.workSummary), learning: first(row => row.learningNotes),
      challenge: first(row => row.challengesNotes || row.difficulties),
      technology: excerpt(project?.technologies[0] ?? eligible[0]?.technologies[0] ?? '', 45) || undefined,
      recurringChallenge: repeated ? { text: repeated.text, count: repeated.ids.length } : undefined,
    });
    return { scope, ...response, sourceSessionIds: [...cited].sort((a, b) => a < b ? -1 : 1).map(String) };
  }, { isolationLevel: 'RepeatableRead' });
}
