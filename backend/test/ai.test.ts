import { expect, it, vi } from 'vitest';
import { createOpenAi } from '../src/integrations/openai.ts';
import { sanitizedEvidence } from '../src/domain/ai.ts';

const input = { name: 'fixture', schema: { type: 'object' }, instruction: 'Use evidence only.',
  evidence: 'fixture evidence', outputTokens: 1000, deadline: Date.now() + 10_000 };

it('uses structured foreground output and refuses incomplete output', async () => {
  const mock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ status: 'completed', output: [{ type: 'message',
      content: [{ type: 'output_text', text: JSON.stringify({ title: 'Work' }) }] }] }))
    .mockResolvedValueOnce(Response.json({ status: 'incomplete', output: [] }));
  const openai = createOpenAi('fixture-key', 'fixture-model', mock);
  await expect(openai.generate(input)).resolves.toEqual({ title: 'Work' });
  const request = JSON.parse(String(mock.mock.calls[0][1]?.body));
  expect(request).toMatchObject({ model: 'fixture-model', store: false, truncation: 'disabled',
    text: { format: { type: 'json_schema', strict: true } } });
  await expect(openai.generate(input)).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
});

it('drops common credential forms before evidence assembly', () => {
  expect(sanitizedEvidence('Work summary\nAPI_KEY = fixture\nAnother observation')).toBe('Work summary\nAnother observation');
});

it('reports refusals without returning provider text', async () => {
  const mock = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: 'completed', output: [
    { type: 'message', content: [{ type: 'refusal', refusal: 'fixture-private-detail' }] },
  ], usage: { input_tokens: 22, output_tokens: 5, extra: 'fixture-usage-detail' } }));
  const log = vi.spyOn(console, 'info').mockImplementation(() => {});
  try {
    await expect(createOpenAi('fixture-key', 'fixture-model', mock).generate(input)).rejects.toMatchObject({
      code: 'AI_GENERATION_REFUSED', message: 'The provider declined this generation.',
    });
    expect(log).toHaveBeenCalledExactlyOnceWith('AI generation', {
      traceId: expect.any(String), model: 'fixture-model', schema: input.name, schemaVersion: 1,
      providerStatus: 200, durationMs: expect.any(Number), retries: 0, outcome: 'AI_GENERATION_REFUSED',
      usage: { input_tokens: 22, output_tokens: 5 },
    });
  } finally {
    log.mockRestore();
  }
});

it('retries temporary availability once and stops cancelled or expired requests', async () => {
  const mock = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ error: { code: 'temporary' } }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ status: 'completed', output: [
      { type: 'message', content: [{ type: 'output_text', text: '{"title":"Recorded"}' }] },
    ] }));
  const openai = createOpenAi('fixture-key', 'fixture-model', mock);
  await expect(openai.generate({ ...input, deadline: Date.now() + 5000 })).resolves.toEqual({ title: 'Recorded' });
  expect(mock).toHaveBeenCalledTimes(2);
  await expect(openai.generate({ ...input, deadline: Date.now() })).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
  expect(mock).toHaveBeenCalledTimes(2);

  const controller = new AbortController();
  mock.mockImplementationOnce(async (_url, options) => {
    controller.abort();
    expect(options?.signal?.aborted).toBe(true);
    throw options?.signal?.reason;
  });
  await expect(openai.generate({ ...input, deadline: Date.now() + 5000, signal: controller.signal }))
    .rejects.toMatchObject({ code: 'AI_TIMEOUT' });
  expect(mock).toHaveBeenCalledTimes(3);
});
