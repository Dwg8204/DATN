import { Injectable } from '@nestjs/common';
import { AiProviderError, toAiProviderError } from './ai-provider.error';
import { AiRequestRecorder } from './ai-request-recorder.service';
import { GeminiClient } from './gemini-client.service';
import { GeminiGenerationInput } from './gemini.types';

@Injectable()
export class GeminiGenerationService {
  constructor(
    private readonly client: GeminiClient,
    private readonly recorder: AiRequestRecorder,
  ) {}

  async generate(input: GeminiGenerationInput, signal: AbortSignal) {
    const paidChat = input.context.purpose === 'CHAT' && this.client.paidChatEnabled;
    const purpose = input.context.purpose;
    const paidPersonalization = this.client.paidPersonalizationEnabled &&
      (purpose.startsWith('PERSONAL_') || purpose === 'TOPIC_TAGGING');
    this.client.assertReady(input.model, paidChat, paidPersonalization);
    const request = {
      systemInstruction: { parts: [{ text: input.system }] },
      contents: input.contents,
      ...(input.tools?.length
        ? { tools: [{ functionDeclarations: input.tools }] }
        : {}),
      generationConfig: {
        temperature: input.temperature ?? 0.2,
        maxOutputTokens: input.maxOutputTokens ?? 4096,
        responseMimeType: 'application/json',
        responseSchema: input.responseSchema,
      },
    };
    const requestId = paidPersonalization
      ? await this.recorder.start(input, request, 'gemini', true)
      : await this.recorder.start(input, request);
    try {
      const args = [input.model, 'generateContent', request, signal] as const;
      // Reserve conservatively using serialized bytes before sending text.
      const scope = paidChat ? 'CHATBOT' : paidPersonalization ? 'PERSONALIZATION' : null;
      const body = scope
        ? await this.client.request(...args, {
            scope,
            reserve: limit => this.recorder.reserve(
              requestId, scope, limit, Buffer.byteLength(JSON.stringify(request)), request.generationConfig.maxOutputTokens,
            ),
          })
        : await this.client.request(...args);
      const usage = body.usageMetadata ?? {};
      const amount = scope ? await this.recorder.settle(requestId, scope, usage) : 0;
      signal.throwIfAborted();
      const candidate = body.candidates?.[0];
      if (
        body.promptFeedback?.blockReason ||
        candidate?.finishReason === 'SAFETY'
      ) {
        throw new AiProviderError('SAFETY');
      }
      if (
        !candidate?.content?.parts?.length ||
        candidate.finishReason !== 'STOP'
      ) {
        throw new AiProviderError('INCOMPLETE');
      }
      await this.recorder.complete(requestId, usage, amount);
      // Do not reconstruct parts: Gemini needs opaque thought signatures and call IDs on subsequent turns.
      return { requestId, content: candidate.content, usage };
    } catch (error) {
      const failure = toAiProviderError(error, signal);
      await this.recorder.fail(
        requestId,
        `${input.context.errorCodePrefix ?? 'AI'}_${failure.reason}`,
      );
      throw failure;
    }
  }
}
