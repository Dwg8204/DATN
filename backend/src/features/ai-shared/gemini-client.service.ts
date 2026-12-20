import type { BudgetScope } from './ai-request-recorder.service';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiProviderError, toAiProviderError } from './ai-provider.error';
import { GeminiRateLimiter } from './gemini-rate-limiter.service';
import { GeminiMethod, GeminiResponse } from './gemini.types';

const METHODS = new Set<GeminiMethod>([
  'generateContent',
  'embedContent',
  'batchEmbedContents',
  'countTokens',
]);

@Injectable()
export class GeminiClient {
  constructor(
    private readonly config: ConfigService,
    private readonly limiter: GeminiRateLimiter,
  ) {}

  get paidChatEnabled() {
    return String(this.config.get('CHATBOT_PAID_ENABLED', false)) === 'true';
  }

  get paidEmbeddingEnabled() {
    return String(this.config.get('EMBEDDING_PAID_ENABLED', false)) === 'true';
  }

  get paidPersonalizationEnabled() {
    return String(this.config.get('PERSONALIZATION_PAID_ENABLED', false)) === 'true';
  }

  assertReady(model: string, paidChat = false, paidPersonalization = false) {
    const paidEmbedding = model === 'gemini-embedding-001' && this.paidEmbeddingEnabled;
    if (paidEmbedding || paidPersonalization) {
      if (!/^[\w.-]+$/.test(model) ||
          (paidPersonalization && !this.paidPersonalizationEnabled) ||
          this.config.get<string>('GEMINI_PAID_GRADING_API_KEY', '').length < 20)
        throw new AiProviderError('CONFIG_INVALID');
      return;
    }
    if (paidChat) {
      if (!this.paidChatEnabled || model !== 'gemini-3.5-flash-lite' ||
          this.config.get<string>('GEMINI_PAID_GRADING_API_KEY', '').length < 20)
        throw new AiProviderError('CONFIG_INVALID');
      return;
    }
    if (
      !/^[\w.-]+$/.test(model) ||
      this.config.get('GEMINI_BILLING_TIER') !== 'FREE' ||
      String(this.config.get('GEMINI_FREE_PROJECT_CONFIRMED')) !== 'true' ||
      String(this.config.get('GEMINI_PAID_PROJECT_CONFIRMED', 'false')) ===
        'true' ||
      !this.config.get('GEMINI_API_KEY')
    ) {
      throw new AiProviderError('CONFIG_INVALID');
    }
  }

  async request(
    model: string,
    method: GeminiMethod,
    body: unknown,
    signal: AbortSignal,
    billing?: { scope: BudgetScope; reserve: (limit: number) => Promise<void> },
  ): Promise<GeminiResponse> {
    const paidEmbedding = this.paidEmbeddingEnabled && model === 'gemini-embedding-001';
    const paidPersonalization = billing?.scope === 'PERSONALIZATION';
    this.assertReady(model, billing?.scope === 'CHATBOT', paidPersonalization);
    const paid = paidEmbedding || !!billing;
    if (paidEmbedding && method !== 'countTokens' && billing?.scope !== 'EMBEDDING')
      throw new AiProviderError('CONFIG_INVALID');
    if (billing?.scope === 'EMBEDDING' && (!paidEmbedding || method !== 'batchEmbedContents'))
      throw new AiProviderError('CONFIG_INVALID');
    if (billing && billing.scope !== 'EMBEDDING' &&
        (method !== 'generateContent' || model !== 'gemini-3.5-flash-lite'))
      throw new AiProviderError('CONFIG_INVALID');
    const quotaKey = paid && !paidEmbedding ? 'paid:' + model : model;
    if (!METHODS.has(method)) throw new AiProviderError('CONFIG_INVALID');
    try {
      signal.throwIfAborted();
      this.limiter.acquire(quotaKey);
      if (billing) {
        const fallback = billing.scope === 'PERSONALIZATION' ? 5 : 2;
        await billing.reserve(Number(this.config.get(billing.scope + '_DAILY_BUDGET_USD', fallback)));
        signal.throwIfAborted();
      }
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:${method}`,
        {
          method: 'POST',
          redirect: 'error',
          signal,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': this.config.get<string>(paid ? 'GEMINI_PAID_GRADING_API_KEY' : 'GEMINI_API_KEY', ''),
          },
          body: JSON.stringify(body),
        },
      );
      if (response.status === 429) {
        const delay = Math.max(
          retryDelay(response.headers?.get('retry-after')),
          await providerRetryDelay(response),
        );
        this.limiter.defer(quotaKey, delay);
        throw new AiProviderError('QUOTA', delay);
      }
      if (!response.ok)
        throw new AiProviderError(`PROVIDER_${response.status}`);
      return (await response.json()) as GeminiResponse;
    } catch (error) {
      throw toAiProviderError(error, signal);
    }
  }
}

// Read only the duration; never log or persist upstream messages/project IDs.
async function providerRetryDelay(response: Response): Promise<number> {
  try {
    const body = await response.json();
    const details = body?.error?.details;
    if (!Array.isArray(details)) return 0;
    const seconds = details
      .filter(
        (detail: any) =>
          detail?.['@type'] === 'type.googleapis.com/google.rpc.RetryInfo',
      )
      .map((detail: any) => /^(\d+(?:\.\d+)?)s$/.exec(detail.retryDelay ?? ''))
      .map((match: RegExpExecArray | null) => (match ? Number(match[1]) : 0));
    return Math.min(86400000, Math.max(0, ...seconds) * 1000);
  } catch {
    return 0;
  }
}

function retryDelay(value?: string | null): number {
  if (!value?.trim()) return 60_000;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(1000, delay) : 60_000;
}
