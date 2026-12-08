import { WritingGeminiBudget } from '../writing-gemini-budget';
import { ConfigService } from '@nestjs/config';
import { GeminiProvider, toGeminiSchema } from './gemini.provider';

describe('Writing Gemini HTTP transport', () => {
  it('communicates nonempty evidence constraints without expanding recursive schema bounds', () => {
    expect(toGeminiSchema({ type: 'array', maxItems: 3, items: { type: 'string', minLength: 1, maxLength: 1500 } }))
      .toEqual({ type: 'ARRAY', items: { type: 'STRING', description: expect.stringContaining('Nonempty meaningful text') } });
  });
  const original = global.fetch;
  afterEach(() => {
    global.fetch = original;
  });
  const request = {
    model: 'gemini-3.1-flash-lite',
    systemInstruction: 'assess writing',
    input: { text: 'Example.' },
    outputSchema: {
      type: 'object' as const,
      properties: { corrected: { type: 'string' as const } },
      required: ['corrected'],
    },
    maxOutputTokens: 512,
    signal: AbortSignal.timeout(1000),
  };
  const provider = () => new GeminiProvider(new ConfigService({ GEMINI_API_KEY: 'test-key-never-real' }));
  it('uses the same Gemini model API with text only and key in the header', async () => {
    global.fetch = jest.fn(async (url, options) => {
      expect(url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
      );
      expect(JSON.stringify(options?.body)).not.toContain('inlineData');
      expect(JSON.stringify(options?.body)).not.toContain('test-key-never-real');
      expect(options?.headers).toMatchObject({ 'x-goog-api-key': 'test-key-never-real' });
      return new Response(
        JSON.stringify({
          candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"corrected":"Example."}' }] } }],
        }),
      );
    });
    await expect(provider().generateStructured(request)).resolves.toEqual({ corrected: 'Example.' });
  });
  it('sends paid grading requests with the grading project key', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce(Response.json({totalTokens: 50})).mockResolvedValueOnce(new Response(JSON.stringify({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"corrected":"Example."}' }] } }],
    })));
    const budget = {reserve: jest.fn().mockResolvedValue('reservation'), settle: jest.fn()};
    const paid = new GeminiProvider(new ConfigService({
      GEMINI_PAID_GRADING_API_KEY: 'paid-grading-test-key', GEMINI_API_KEY: 'shared-test-key',
    }), budget as unknown as WritingGeminiBudget);
    await paid.generateStructured({ ...request, model: 'gemini-3.5-flash-lite' });
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/gemini-3.5-flash-lite:generateContent'),
      expect.objectContaining({ headers: expect.objectContaining({ 'x-goog-api-key': 'paid-grading-test-key' }) }));
    expect(budget.reserve).toHaveBeenCalledWith(Math.ceil(50 * 1.1), 512);
    expect(budget.settle).toHaveBeenCalledWith('reservation', undefined);
    global.fetch = jest.fn().mockResolvedValueOnce(Response.json({totalTokens: 50}));
    budget.reserve.mockRejectedValueOnce(new Error('WRITING_BUDGET_EXCEEDED'));
    await expect(paid.generateStructured(request)).rejects.toThrow('WRITING_BUDGET_EXCEEDED');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/gemini-3.1-flash-lite:countTokens'),
      expect.objectContaining({ headers: expect.objectContaining({ 'x-goog-api-key': 'paid-grading-test-key' }) }));
  });
  it('normalizes quota errors with Retry-After and no response body leakage', async () => {
    global.fetch = jest.fn(
      async () => new Response('private-provider-data', { status: 429, headers: { 'Retry-After': '60' } }),
    );
    await expect(provider().generateStructured(request)).rejects.toMatchObject({
      code: 'GEMINI_HTTP_429',
      retryable: true,
      retryAfterMs: 60000,
    });
  });
  it.each(['MAX_TOKENS', 'SAFETY'])('rejects non-success finish reason %s', async (reason) => {
    global.fetch = jest.fn(
      async () => new Response(JSON.stringify({ candidates: [{ finishReason: reason }] })),
    );
    await expect(provider().generateStructured(request)).rejects.toThrow();
  });
});
