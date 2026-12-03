import pg from 'pg';
import { z } from 'zod';
import type { Database } from '../database.ts';
import { Prisma } from '../generated/prisma/client.ts';
import { calendarDate, id, pageFields, requiredText } from '../validation.ts';

export const knowledgeQuery = z.strictObject({
  ...pageFields, q: requiredText(160).optional(), kind: z.enum(['learning', 'challenge']).optional(),
  projectId: id.optional(), topic: requiredText(80).optional(), from: calendarDate.optional(), to: calendarDate.optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
}).refine(({ from, to }) => !from || !to || from <= to);

type Entry = {
  kind: 'learning' | 'challenge'; content: string; sessionId: string; sessionTitle: string | null;
  sessionDate: string; projectId: string; projectName: string; tags: string[];
};
type Summary = { learningNotes: number; challenges: number; topics: number };

function heading(entry: Entry) {
  const line = entry.content.trim().split(/\r?\n/, 1)[0]?.replace(/^#{1,6}\s+/, '').trim();
  const title = line && !line.startsWith('```') && /[\p{L}\p{N}]/u.test(line) ? line : entry.sessionTitle || 'Session #' + entry.sessionId;
  const characters = Array.from(title);
  if (characters.length <= 84) return title;
  const prefix = characters.slice(0, 84).join('');
  return (prefix.replace(/\s+\S*$/, '') || prefix).trimEnd() + '…';
}

// Match the whitespace accepted by the session writer's String.trim(), including historical raw values.
const whitespace = ' \t\n\v\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';

// Use the same case identity on UTF-8 databases initialized with different host locales.
function searchKey(value: Prisma.Sql) {
  return Prisma.sql`lower(normalize(${value}) COLLATE pg_catalog.pg_unicode_fast)`;
}

export async function getKnowledge(database: Database, input: z.infer<typeof knowledgeQuery>) {
  const schema = pg.escapeIdentifier(database.schema);
  const sessions = Prisma.raw(schema + '."development_session"');
  const projects = Prisma.raw(schema + '."project"');
  const conditions = [Prisma.sql`s.status = 'final'`, Prisma.sql`btrim(e.content, ${whitespace}) <> ''`];
  const source = Prisma.sql`FROM ${sessions} s CROSS JOIN LATERAL
    (VALUES ('learning', s."learningNotes"), ('challenge', s."challengesNotes")) e(kind, content)`;
  const library = Prisma.sql`${source} WHERE ${Prisma.join(conditions, ' AND ')}`;
  if (input.projectId) conditions.push(Prisma.sql`s."projectId" = ${input.projectId}`);
  if (input.from) conditions.push(Prisma.sql`s."sessionDate" >= ${input.from}::date`);
  if (input.to) conditions.push(Prisma.sql`s."sessionDate" <= ${input.to}::date`);
  if (input.kind) conditions.push(Prisma.sql`e.kind = ${input.kind}`);
  if (input.q) {
    const term = searchKey(Prisma.sql`${input.q}::text`);
    conditions.push(Prisma.sql`(strpos(${searchKey(Prisma.sql`e.content`)}, ${term}) > 0
      OR strpos(${searchKey(Prisma.sql`s.title`)}, ${term}) > 0
      OR EXISTS (SELECT 1 FROM unnest(s.tags) tag WHERE strpos(${searchKey(Prisma.sql`tag`)}, ${term}) > 0))`);
  }
  const scoped = Prisma.sql`${source} WHERE ${Prisma.join(conditions, ' AND ')}`;
  const tagLabel = Prisma.sql`normalize(btrim(tag, ${whitespace}))`;
  const tagKey = searchKey(Prisma.sql`btrim(tag, ${whitespace})`);
  if (input.topic) conditions.push(Prisma.sql`EXISTS (SELECT 1 FROM unnest(s.tags) tag
    WHERE ${tagKey} = ${searchKey(Prisma.sql`${input.topic}::text`)})`);
  const filtered = Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`;
  const direction = input.sort === 'oldest' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
  return database.prisma.$transaction(async tx => {
    const [summary] = await tx.$queryRaw<Summary[]>`
      WITH eligible AS (SELECT e.kind, s.tags ${library})
      SELECT count(*) FILTER (WHERE kind = 'learning')::int AS "learningNotes",
        count(*) FILTER (WHERE kind = 'challenge')::int AS challenges,
        (SELECT count(DISTINCT ${tagKey})::int FROM eligible, unnest(tags) tag WHERE ${tagLabel} <> '') AS topics
      FROM eligible`;
    const topics = await tx.$queryRaw<{ label: string; count: number }[]>`
      WITH eligible AS (SELECT s.id, e.kind, s.tags ${scoped})
      SELECT min(${tagLabel} COLLATE "C") AS label, count(DISTINCT (id, kind))::int AS count
      FROM eligible, unnest(tags) tag WHERE ${tagLabel} <> '' GROUP BY ${tagKey} ORDER BY count DESC, label`;
    const [matched] = await tx.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${source} ${filtered}`;
    const entries = await tx.$queryRaw<Entry[]>`
      SELECT s.id::text AS "sessionId", s.title AS "sessionTitle", s."sessionDate"::text AS "sessionDate",
        s."projectId"::text AS "projectId", p.name AS "projectName", s.tags, e.kind, e.content
      ${source} JOIN ${projects} p ON p.id = s."projectId" ${filtered}
      ORDER BY s."sessionDate" ${direction}, s."createdAt" ${direction}, s.id ${direction}, e.kind
      LIMIT ${input.limit} OFFSET ${input.offset}`;
    return { data: entries.map(entry => ({ ...entry, heading: heading(entry) })), summary, topics, total: matched!.total,
      pagination: { limit: input.limit, offset: input.offset, hasMore: input.offset + entries.length < matched!.total } };
  }, { isolationLevel: 'RepeatableRead' });
}
