import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { HttpError } from '../middleware/error-handler.ts';
import { boundedJson } from './bounded-response.ts';

const responseSchema = z.object({
  status: z.string(),
  output: z.array(z.object({ type: z.string(), content: z.array(z.object({
    type: z.string(), text: z.string().optional(),
  })).optional() })).optional(),
});
const tokenUsage = z.object({ input_tokens: z.number().int().nonnegative(), output_tokens: z.number().int().nonnegative() });

export function createOpenAi(key: string | undefined, model: string | undefined, fetcher = fetch) {
  const configured = Boolean(key && model);
  async function generate(input: {
    name: string; schema: object; instruction: string; evidence: string; outputTokens: number; deadline: number; signal?: AbortSignal;
    dispatch?: (send: () => Promise<Response>) => Promise<Response>;
  }) {
    if (!configured) throw new HttpError(503, 'AI_UNAVAILABLE', 'AI generation is disabled.');
    const body = JSON.stringify({ model, store: false, truncation: 'disabled', max_output_tokens: input.outputTokens,
      input: [{ role: 'developer', content: input.instruction }, { role: 'user', content: input.evidence }],
      text: { format: { type: 'json_schema', name: input.name, strict: true, schema: input.schema } },
    });
    const started = Date.now();
    const traceId = randomUUID();
    let attempts = 0;
    let providerStatus: number | undefined;
    let usage: z.infer<typeof tokenUsage> | undefined;
    let outcome = 'completed';
    try {
      for (;;) {
        const remaining = input.deadline - Date.now();
        if (remaining <= 0 || input.signal?.aborted) throw new HttpError(504, 'AI_TIMEOUT', 'AI generation timed out or was cancelled.');
        const timer = AbortSignal.timeout(remaining);
        const signal = input.signal ? AbortSignal.any([timer, input.signal]) : timer;
        let response: Response;
        try {
          const send = () => {
            attempts++;
            return fetcher('https://api.openai.com/v1/responses', { method: 'POST', redirect: 'error', signal,
              headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body });
          };
          response = await (input.dispatch ? input.dispatch(send) : send());
          providerStatus = response.status;
          if (!response.ok) {
            const retryAfter = Number(response.headers.get('Retry-After'));
            const delay = retryAfter > 0 ? retryAfter * 1000 : 350;
            const errorBody = z.object({ error: z.object({ code: z.string().nullish() }) })
              .safeParse(await boundedJson(response, 64 * 1024).catch(() => null));
            const code = errorBody.success ? errorBody.data.error.code : null;
            const retry = (response.status === 503 || response.status === 429) && code !== 'insufficient_quota' &&
              attempts === 1 && delay + 1500 < remaining;
            if (retry && !input.signal?.aborted) {
              await new Promise<void>(resolve => setTimeout(resolve, delay));
              continue;
            }
            if (response.status === 429) throw new HttpError(429, 'AI_RATE_LIMITED', 'AI capacity is limited. Try again later.');
            throw new HttpError(502, 'AI_PROVIDER_UNAVAILABLE', 'The AI provider could not complete the request.');
          }
          const result = await boundedJson(response, 256 * 1024);
          const parsedUsage = z.object({ usage: tokenUsage }).safeParse(result);
          if (parsedUsage.success) usage = parsedUsage.data.usage;
          const parsed = responseSchema.safeParse(result);
          const messages = parsed.success ? parsed.data.output?.filter(item => item.type === 'message')
            .flatMap(item => item.content ?? []) : undefined;
          if (messages?.some(item => item.type === 'refusal')) throw new HttpError(422, 'AI_GENERATION_REFUSED', 'The provider declined this generation.');
          const texts = messages?.filter(item => item.type === 'output_text');
          if (!parsed.success || parsed.data.status !== 'completed' || texts?.length !== 1 || !texts[0]?.text) {
            throw new HttpError(502, 'AI_INVALID_RESPONSE', 'The AI provider returned an incomplete response.');
          }
          return JSON.parse(texts[0].text) as unknown;
        } catch (error) {
          if (signal.aborted) throw new HttpError(504, 'AI_TIMEOUT', 'AI generation timed out or was cancelled.');
          if (error instanceof HttpError) throw error;
          throw new HttpError(502, 'AI_INVALID_RESPONSE', 'The AI provider returned an unreadable response.');
        }
      }
    } catch (error) {
      outcome = error instanceof HttpError ? error.code : 'AI_INTERNAL_ERROR';
      throw error;
    } finally {
      console.info('AI generation', { traceId, model, schema: input.name, schemaVersion: 1, providerStatus,
        durationMs: Date.now() - started, retries: Math.max(0, attempts - 1), outcome, usage });
    }
  }
  return { configured, model, generate };
}

export type OpenAi = ReturnType<typeof createOpenAi>;
