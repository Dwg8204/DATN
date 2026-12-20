import { Injectable, Optional } from '@nestjs/common';
import { EmbeddingService, normalizeEmbedding } from '../retrieval/embedding.service';
import { RedisCacheService } from '../../common/cache/redis-cache.service';

import { ConfigService } from '@nestjs/config';
import { AiProviderError } from '../ai-shared/ai-provider.error';
import { GeminiClient } from '../ai-shared/gemini-client.service';
import { GeminiGenerationService } from '../ai-shared/gemini-generation.service';
import { GeminiContent, GeminiMethod } from '../ai-shared/gemini.types';
import { chatError } from './chatbot.repository';

export type { GeminiContent } from '../ai-shared/gemini.types';
export type ChatCallContext = { userId: string; messageId: string };

const CHAT_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    text: { type: 'STRING' },
    citationIds: { type: 'ARRAY', items: { type: 'STRING' }, maxItems: 6 },
    actions: {
      type: 'ARRAY',
      maxItems: 3,
      items: {
        type: 'OBJECT',
        properties: { code: { type: 'STRING' }, attemptId: { type: 'STRING' } },
        required: ['code'],
      },
    },
  },
  required: ['text', 'citationIds', 'actions'],
};

@Injectable()
export class ChatbotProvider {
  constructor(
    private readonly config: ConfigService,
    private readonly client: GeminiClient,
    private readonly generation: GeminiGenerationService,
    @Optional() private readonly embeddings?: EmbeddingService,
    @Optional() private readonly cache?: RedisCacheService,

  ) {}

  get model() {
    return this.config.get<string>('CHATBOT_MODEL', 'gemini-3.5-flash-lite');
  }
  get enabled() {
    return String(this.config.get('CHATBOT_ENABLED', 'false')) === 'true';
  }

  assertReady() {
    if (!this.enabled) throw chatError('CHAT_DISABLED', 503);
    try {
      this.client.assertReady(this.model, this.client.paidChatEnabled);
    } catch (error) {
      throw toChatError(error);
    }
  }

  async generate(
    system: string,
    contents: GeminiContent[],
    tools: Record<string, unknown>[],
    ctx: ChatCallContext,
    signal: AbortSignal,
  ) {
    this.assertReady();
    try {
      const result = await this.generation.generate(
        {
          model: this.model,
          system,
          contents,
          tools,
          responseSchema: CHAT_RESPONSE_SCHEMA,
          context: {
            userId: ctx.userId,
            chatMessageId: ctx.messageId,
            purpose: 'CHAT',
            promptVersion: 'aptimate-chat-v1',
            errorCodePrefix: 'CHAT',
          },
        },
        signal,
      );
      return result.content;
    } catch (error) {
      throw toChatError(error);
    }
  }

  async request(
    model: string,
    method: GeminiMethod,
    body: unknown,
    signal: AbortSignal,
  ) {
    try {
      return await this.client.request(model, method, body, signal);
    } catch (error) {
      throw toChatError(error);
    }
  }

  async embed(text: string, query: boolean, signal: AbortSignal) {
    this.assertReady();
    signal.throwIfAborted();
    const load = () => (this.embeddings ?? new EmbeddingService(this.client)).embed(text, query, signal);
    try {
      return await (this.cache ? this.cache.getOrLoad('embedding:gemini-embedding-001:768:v1',
        JSON.stringify([query, text]), 86400, load, false,
        (value): value is number[] => Array.isArray(value) && value.length === 768
          && value.every(v => typeof v === 'number' && Number.isFinite(v))
          && Math.abs(Math.hypot(...value) - 1) < 0.001) : load());
    } catch (error) {
      throw toChatError(error);
    }

  }
}

function toChatError(error: unknown) {
  const reason =
    error instanceof AiProviderError ? error.reason : 'UNAVAILABLE';
  return chatError(`CHAT_${reason}`, 503);
}

export function normalizeVector(values: unknown): number[] {
  try{return normalizeEmbedding(values);}catch{throw chatError('CHAT_EMBEDDING_INVALID',502);}
}
