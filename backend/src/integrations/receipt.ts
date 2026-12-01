import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { HttpError } from '../middleware/error-handler.ts';

export function issueReceipt(secret: string, purpose: string, data: unknown, ttlMs: number) {
  const encoded = Buffer.from(JSON.stringify({ expiresAt: Date.now() + ttlMs, data }), 'utf8').toString('base64url');
  return encoded + '.' + createHmac('sha256', secret).update(purpose + ':' + encoded).digest('base64url');
}

export function readReceipt<T>(secret: string, purpose: string, receipt: string, schema: z.ZodType<T>) {
  const fail = () => new HttpError(409, 'STALE_PROVIDER_CONTEXT', 'Refresh the selection or proposal before using it.');
  const match = /^([A-Za-z0-9_-]{1,90000})\.([A-Za-z0-9_-]{43})$/.exec(receipt);
  if (!match) throw fail();
  const [, encoded, signature] = match;
  const expected = createHmac('sha256', secret).update(purpose + ':' + encoded).digest();
  const received = Buffer.from(signature, 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(expected, received)) throw fail();
  const parsed = z.object({ expiresAt: z.number(), data: schema })
    .safeParse(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')));
  if (!parsed.success || parsed.data.expiresAt <= Date.now()) throw fail();
  return parsed.data.data;
}
