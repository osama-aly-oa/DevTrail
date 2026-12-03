import pg from 'pg';
import { z } from 'zod';
import { Prisma } from '../generated/prisma/client.ts';
import type { Database } from '../database.ts';
import { HttpError } from '../middleware/error-handler.ts';
import { dateForDatabase, shiftCalendarDate } from './date.ts';

type Mode = 'daily' | 'weekly';
export const journeyActivity = z.enum(['all', 'sessions', 'learning', 'challenges']);
type Activity = z.infer<typeof journeyActivity>;
type Scope = { mode: Mode; projectId?: bigint; activity?: Activity };
type Page = Scope & { limit: number; before?: string; after?: string };
type Counts = { key: string; finalizedSessionCount: number; timedSessionCount: number; recordedMinutes: number | null };
type Highlight = { kind: 'work' | 'learning' | 'challenge' | 'concept'; text: string; sessionId: string };
type Source = {
  id: bigint; sessionDate: Date; projectId: bigint; title: string | null; durationMinutes: number | null;
};
type EvidenceSource = Source & { workSummary: string; learningNotes: string | null;
  challengesNotes: string | null; difficulties: string | null; technologies: string[] };

export function journeyEvidence(work: string, learning: string | null, challenge: string | null, difficulty: string | null) {
  return { work: work.trim(), learning: learning?.trim() || null,
    challenges: [...new Set([challenge?.trim(), difficulty?.trim()].filter((text): text is string => Boolean(text)))] };
}

export function stationKey(date: string, mode: Mode) {
  return mode === 'daily' ? date : shiftCalendarDate(date, -((dateForDatabase(date).getUTCDay() + 6) % 7));
}

export function sessionReference({ id, sessionDate, projectId, title, durationMinutes }: Source) {
  return { id: id.toString(), projectId: projectId.toString(), sessionDate: sessionDate.toISOString().slice(0, 10),
    title, recordedMinutes: durationMinutes };
}

function station(counts: Counts, mode: Mode, highlights: Highlight[]) {
  return { ...counts, startDate: counts.key, endDate: shiftCalendarDate(counts.key, mode === 'weekly' ? 6 : 0), highlights };
}

export function createJourney(database: Database) {
  const table = Prisma.raw(pg.escapeIdentifier(database.schema) + '."development_session"');
  const day = (mode: Mode) => mode === 'weekly'
    ? Prisma.sql`date_trunc('week', "sessionDate"::timestamp)::date`
    : Prisma.sql`"sessionDate"`;
  function filter({ projectId, activity }: Scope) {
    const project = projectId === undefined ? Prisma.empty : Prisma.sql`AND "projectId" = ${projectId}`;
    const notes = activity === 'learning' ? Prisma.sql`AND "learningNotes" ~ '[^[:space:]]'`
      : activity === 'challenges' ? Prisma.sql`AND ("challengesNotes" ~ '[^[:space:]]' OR difficulties ~ '[^[:space:]]')`
      : Prisma.empty;
    return Prisma.sql`status = 'final' ${project} ${notes}`;
  }
  const counts = Prisma.sql`count(*)::int AS "finalizedSessionCount", count("durationMinutes")::int AS "timedSessionCount",
    sum("durationMinutes")::double precision AS "recordedMinutes"`;
  async function highlights(tx: Prisma.TransactionClient, scope: Scope, keys: string[]) {
    const result = new Map<string, Highlight[]>();
    if (!keys.length) return result;
    const { mode, activity } = scope;
    const group = day(mode);
    const from = keys[0];
    const to = station({ key: keys.at(-1)!, finalizedSessionCount: 0, timedSessionCount: 0, recordedMinutes: null }, mode, []).endDate;
    const entries = await tx.$queryRaw<{
      key: string; id: string; work: string; learning: string | null; challenge: string | null; difficulty: string | null; concepts: string[];
    }[]>`
      SELECT * FROM (
        SELECT (${group})::text AS key, id::text, left("workSummary", 220) AS work,
          left("learningNotes", 180) AS learning, left("challengesNotes", 180) AS challenge,
          left(difficulties, 180) AS difficulty, technologies[1:3] AS concepts,
          row_number() OVER (PARTITION BY ${group} ORDER BY "sessionDate", id) AS rank
        FROM ${table} WHERE ${filter(scope)}
          AND "sessionDate" BETWEEN ${from}::date AND ${to}::date
      ) bounded WHERE rank <= 3 ORDER BY key, rank
    `;
    for (const entry of entries) {
      const items = result.get(entry.key) ?? [];
      const evidence = journeyEvidence(entry.work, entry.learning, entry.challenge, entry.difficulty);
      if ((!activity || activity === 'all' || activity === 'sessions') && evidence.work) items.push({ kind: 'work', text: evidence.work, sessionId: entry.id });
      if (activity !== 'sessions' && activity !== 'challenges' && evidence.learning) items.push({ kind: 'learning', text: evidence.learning, sessionId: entry.id });
      if (activity !== 'sessions' && activity !== 'learning' && evidence.challenges.length) items.push({ kind: 'challenge', text: evidence.challenges[0], sessionId: entry.id });
      if ((!activity || activity === 'all' || activity === 'sessions') && entry.concepts.length) items.push({ kind: 'concept', text: entry.concepts.join(', '), sessionId: entry.id });
      result.set(entry.key, items);
    }
    return result;
  }
  return {
    list: (input: Page) => database.prisma.$transaction(async tx => {
      const { mode, projectId, before, after, limit } = input;
      const group = day(mode);
      const boundary = before ? Prisma.sql`AND ${group} < ${before}::date`
        : after ? Prisma.sql`AND ${group} > ${after}::date` : Prisma.empty;
      const [range] = await tx.$queryRaw<{ first: string | null; current: string | null }[]>`
        SELECT min(${group})::text AS first, max(${group})::text AS current
        FROM ${table} WHERE ${filter(input)}
      `;
      const rows = await tx.$queryRaw<Counts[]>`
        SELECT (${group})::text AS key, ${counts}
        FROM ${table} WHERE ${filter(input)} ${boundary}
        GROUP BY ${group} ORDER BY key ${after ? Prisma.sql`ASC` : Prisma.sql`DESC`} LIMIT ${limit}
      `;
      if (!after) rows.reverse();
      const firstKey = rows[0]?.key;
      const lastKey = rows.at(-1)?.key;
      const excerpts = await highlights(tx, input, rows.map(row => row.key));
      return {
        mode, projectId: projectId?.toString() ?? null, firstStationKey: range.first, currentStationKey: range.current,
        stations: rows.map(row => station(row, mode, excerpts.get(row.key) ?? [])),
        nextBefore: firstKey && range.first && firstKey > range.first ? firstKey : null,
        nextAfter: lastKey && range.current && lastKey < range.current ? lastKey : null,
      };
    }, { isolationLevel: 'RepeatableRead' }),
    details: (input: Scope & { date: string; offset: number; limit: number }) => database.prisma.$transaction(async tx => {
      const { mode, date, offset, limit } = input;
      if (stationKey(date, mode) !== date) throw new HttpError(400, 'INVALID_INPUT', 'Choose a Monday for a weekly station.');
      const to = shiftCalendarDate(date, mode === 'weekly' ? 6 : 0);
      const conditions = Prisma.sql`${filter(input)} AND "sessionDate" BETWEEN ${date}::date AND ${to}::date`;
      const [row] = await tx.$queryRaw<Counts[]>`
        SELECT ${date}::text AS key, ${counts} FROM ${table}
        WHERE ${conditions}
      `;
      if (!row.finalizedSessionCount) throw new HttpError(404, 'NOT_FOUND', 'Journey station not found.');
      const records = await tx.$queryRaw<EvidenceSource[]>`
        SELECT id, "projectId", "sessionDate", title, "durationMinutes", "workSummary", "learningNotes", "challengesNotes", difficulties, technologies
        FROM ${table} WHERE ${conditions} ORDER BY "sessionDate", id LIMIT ${limit + 1} OFFSET ${offset}
      `;
      const excerpts = await highlights(tx, input, [date]);
      return {
        data: { station: station(row, mode, excerpts.get(date) ?? []), items: records.slice(0, limit).map(record => ({
          ...sessionReference(record), ...journeyEvidence(record.workSummary, record.learningNotes, record.challengesNotes, record.difficulties),
          concepts: record.technologies,
        })) },
        pagination: { offset, limit, hasMore: records.length > limit },
      };
    }, { isolationLevel: 'RepeatableRead' }),
  };
}
