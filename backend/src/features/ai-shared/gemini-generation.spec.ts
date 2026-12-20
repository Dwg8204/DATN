import { EmbeddingService } from "../retrieval/embedding.service";
import { AiRequestRecorder } from "./ai-request-recorder.service";
import { ConfigService } from "@nestjs/config";
import { DataSource } from "typeorm";
import { AiProviderError } from "./ai-provider.error";
import { createGeminiServices } from "./create-gemini-services";
import { GeminiGenerationInput } from "./gemini.types";

const input: GeminiGenerationInput = {
  model: "test-model",
  system: "private system prompt",
  contents: [{ role: "user", parts: [{ text: "private snapshot" }] }],
  responseSchema: {
    type: "OBJECT",
    properties: { summary: { type: "STRING" } },
    required: ["summary"],
  },
  context: {
    userId: "test-user",
    purpose: "PERSONAL_COMMENT",
    promptVersion: "test-v1",
  },
};

function fixture() {
  const query = jest.fn().mockResolvedValue([]);
  const config = new ConfigService({
    GEMINI_API_KEY: "test-only",
    GEMINI_BILLING_TIER: "FREE",
    GEMINI_FREE_PROJECT_CONFIRMED: true,
  });
  return {
    ...createGeminiServices(config, { query } as unknown as DataSource),
    query,
  };
}

describe("Shared generation and request recording", () => {
  afterEach(() => jest.restoreAllMocks());

  test("supports feature-specific schema/purpose without a chat message and returns the recorded request ID", async () => {
    const { client, generation, query } = fixture();
    const content = {
      role: "model" as const,
      parts: [{ text: '{"summary":"Hello"}', thoughtSignature: "opaque" }],
    };
    const request = jest.spyOn(client, "request").mockResolvedValue({
      candidates: [{ finishReason: "STOP", content }],
      usageMetadata: {
        promptTokenCount: 123,
        candidatesTokenCount: 45,
        cachedContentTokenCount: 67,
        thoughtsTokenCount: 8,
      },
    });
    const result = await generation.generate(
      input,
      new AbortController().signal,
    );
    expect(result.content).toBe(content);
    expect(request).toHaveBeenCalledWith(
      "test-model",
      "generateContent",
      expect.objectContaining({
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: input.responseSchema,
          temperature: 0.2,
          maxOutputTokens: 4096,
        },
      }),
      expect.any(AbortSignal),
    );
    expect(request.mock.calls[0][2]).not.toHaveProperty("tools");
    const [insert, params] = query.mock.calls[0];
    expect(insert).toContain("'RUNNING'");
    expect(params).toEqual([
      result.requestId,
      "test-user",
      "PERSONAL_COMMENT",
      "test-model",
      null,
      expect.stringMatching(/^[a-f0-9]{64}$/),
      JSON.stringify({ promptVersion: "test-v1", model: "test-model" }),
      "gemini",
      JSON.stringify({ tier: "FREE" }),
    ]);
    expect(JSON.stringify(query.mock.calls)).not.toMatch(
      /private system prompt|private snapshot|test-only/,
    );
    expect(query.mock.calls[1][1]).toEqual([
      result.requestId,
      123,
      45,
      67,
      8,
      0,
    ]);
  });

  test("records quota failure once and exposes backoff to the caller without retrying", async () => {
    const { client, generation, query } = fixture();
    const request = jest
      .spyOn(client, "request")
      .mockRejectedValue(new AiProviderError("QUOTA", 120_000));
    await expect(
      generation.generate(input, new AbortController().signal),
    ).rejects.toMatchObject({ reason: "QUOTA", retryAfterMs: 120_000 });
    expect(request).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[1][1]).toEqual([expect.any(String), "AI_QUOTA"]);
  });

  test("does not call Gemini when initial request recording fails", async () => {
    const { client, generation, query } = fixture();
    query.mockRejectedValueOnce(new Error("database unavailable"));
    const request = jest.spyOn(client, "request");
    await expect(
      generation.generate(input, new AbortController().signal),
    ).rejects.toThrow("database unavailable");
    expect(request).not.toHaveBeenCalled();
  });

  test("does not mark a late aborted response completed", async () => {
    const { client, generation, query } = fixture();
    const controller = new AbortController();
    jest.spyOn(client, "request").mockImplementation(async () => {
      controller.abort();
      return {
        candidates: [
          {
            finishReason: "STOP",
            content: { role: "model", parts: [{ text: "{}" }] },
          },
        ],
      };
    });
    await expect(
      generation.generate(input, controller.signal),
    ).rejects.toMatchObject({ reason: "TIMEOUT" });
    expect(query.mock.calls[1][1]).toEqual([expect.any(String), "AI_TIMEOUT"]);
  });
});

describe("Paid Gemini daily spending", () => {
  afterEach(() => jest.restoreAllMocks());

  test.each([
    ["CHAT", "CHATBOT", 2],
    ["PERSONAL_PLAN", "PERSONALIZATION", 5],
    ["TOPIC_TAGGING", "PERSONALIZATION", 5],
    ["PERSONAL_EXPLAIN", "PERSONALIZATION", 5],
    ["RAG_EMBEDDING", "EMBEDDING", 2],
  ] as const)("%s uses the %s budget", async (purpose, scope, limit) => {
    for (const allowed of [true, false]) {
      const query = jest.fn().mockResolvedValue([]);
      const reserve = jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(allowed ? [{ id: "ok" }] : []);
      const db = {
        query,
        transaction: (run: (manager: { query: typeof reserve }) => Promise<void>) => run({ query: reserve }),
      };
      const config = new ConfigService({
        PERSONALIZATION_PAID_ENABLED: true,
        EMBEDDING_PAID_ENABLED: true,
        CHATBOT_PAID_ENABLED: true,
        CHATBOT_DAILY_BUDGET_USD: 2,
        GEMINI_PAID_GRADING_API_KEY: "test-key-paid-chat-only",
      });
      const { generation, client } = createGeminiServices(
        config,
        db as unknown as DataSource,
      );
      const send = jest.spyOn(global, "fetch").mockResolvedValue(
        new Response(
          JSON.stringify({
            embeddings: [{ values: Array(768).fill(1) }],
            candidates: [
              { finishReason: "STOP", content: { parts: [{ text: "ok" }] } },
            ],
            usageMetadata: {
              promptTokenCount: 100,
              candidatesTokenCount: 15,
              thoughtsTokenCount: 5,
            },
          }),
        ),
      );
      const result =
        scope === "EMBEDDING"
          ? new EmbeddingService(
              client,
              new AiRequestRecorder(db as unknown as DataSource),
            ).embed("test", true, new AbortController().signal)
          : generation.generate(
              {
                ...input,
                model: "gemini-3.5-flash-lite",
                context: { ...input.context, purpose },
              },
              new AbortController().signal,
            );
      if (allowed) {
        await result;
        expect(send.mock.calls[0][1]?.headers).toMatchObject({
          "x-goog-api-key": "test-key-paid-chat-only",
        });
        expect(query.mock.calls[1][1][1]).toBeCloseTo(
          scope === "EMBEDDING" ? 0.000015 : 0.00008,
          8,
        );
      } else {
        await expect(result).rejects.toMatchObject({ reason: "QUOTA" });
        expect(send).not.toHaveBeenCalled();
      }
      expect(reserve.mock.calls[1][1].slice(3)).toEqual([limit, scope]);
      jest.restoreAllMocks();
    }
  });
});
