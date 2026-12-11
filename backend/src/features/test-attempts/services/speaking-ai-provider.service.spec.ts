import { SpeakingAiProvider } from "./speaking-ai-provider.service";
import { SpeakingAiConfig } from "./speaking-ai-config.service";
import { SpeakingAudioService } from "./speaking-audio.service";
import {
  SpeakingGradingRepository,
  SpeakingJob,
} from "../repositories/speaking-grading.repository";
import { AssessmentPaper } from "../types/attempt.type";
import {
  finalizeSpeaking,
  CRITERIA_KEYS,
} from "../assessments/speaking-ai-policy";

const cacheKey = "__assessment:s1-v1:gemini-3.1-flash-lite:p1";
const paper: AssessmentPaper = {
  component: "SPEAKING",
  title: "Test",
  mode: "part1",
  parts: { "1": { questions: [{ key: "p1:q1", text: "What do you like?" }] } },
  items: [
    {
      key: "p1:q1",
      partNumber: 1,
      kind: "AUDIO",
      points: 0,
      sampleAnswer: "I like books.",
    },
  ],
};
const result = {
  responses: [
    {
      key: "p1:q1",
      status: "ASSESSED",
      criteria: {
        grammarVocabulary: 50,
        pronunciation: 50,
        fluency: 50,
        taskFulfillment: 50,
      },
      feedback: "Hãy bổ sung lý do: I like reading because it is relaxing.",
      qualityFlags: [],
      details: {
        criterionFeedback: Object.fromEntries(
          CRITERIA_KEYS.map((key) => [
            key,
            {
              comment: "Diễn đạt ý chính rõ ràng.",
              strengths: [],
              weaknesses: [],
              suggestions: ["Bổ sung lý do."],
            },
          ]),
        ),
        strengths: ["Diễn đạt rõ ý chính."],
        weaknesses: [],
        suggestions: [],
        suggestedAnswer: null,
      },
    },
  ],
  taskRatings: [
    {
      partNumber: 1,
      taskRating: 4,
      ratingDescriptorLevel: "A2.2",
      hasLanguage: true,
    },
  ],
  estimatedCefr: "B1",
  cefrReason: "Cần thêm bằng chứng.",
  partFeedback: [
    {
      partNumber: 1,
      overview: "Bạn trả lời rõ ý.",
      scoreReason: "Bạn nêu rõ sở thích trong câu trả lời.",
      nextLevelBarrier: "Câu trả lời còn thiếu phần giải thích.",
      strengths: [],
      weaknesses: [],
      suggestions: [],
    },
  ],
};
describe("Speaking provider integration contract (mock HTTP only)", () => {
  const original = global.fetch;
  afterEach(() => {
    global.fetch = original;
  });
  function gate(key: string) {
    return {
      placement: "TARGET",
      sustained: "YES",
      coherentTurn: "YES",
      questionAdequacy: [
        { key, status: "ADEQUATE", onTopic: "YES", evidenceIds: [key + ":e0"] },
      ],
      ...(key.startsWith("p4:") ? { lexicalChecks: [] } : {}),
      descriptorEvidence: ["TASK","VOCABULARY","GRAMMAR","FLUENCY","PRONUNCIATION"].map(criterion => ({
        questionKey: key, criterion, structure: "", evidenceId: key, level: "A1", accurate: "NO",
        transcriptReliable: "NO", observation: "Insufficient evidence.",
      })),
      detectedIssues: [],
    };
  }
  function fixture() {
    const config = {
      model: "gemini-3.1-flash-lite",
      groqKey: "groq-secret",
      geminiKey: "gemini-secret",
      inputRate: 0.5,
      outputRate: 1.5,
      cap: 1,
    };
    const audio = {
      measureNormalizedAudio: jest.fn(async () => ({
        durationSeconds: 5,
        activeSeconds: 4,
      })),
      normalize: jest.fn(async () => Buffer.from("audio")),
    };
    const jobs = {
      renew: jest.fn(),
      cache: jest.fn(async (job: SpeakingJob, key: string, value: string) => {
        job.responses[key] = value;
      }),
      reserve: jest.fn(async () => "ledger"),
      charge: jest.fn(),
      budget: jest.fn(async () => ({ used: 0, reserved: 0.03 })),
    };
    const provider = new SpeakingAiProvider(
      config as SpeakingAiConfig,
      audio as unknown as SpeakingAudioService,
      jobs as unknown as SpeakingGradingRepository,
    );
    const job: SpeakingJob = {
      attempt_id: "attempt",
      lease_token: "lease",
      failures: 1,
      responses: {},
    };
    return { provider, jobs, audio, job };
  }
  it("sends real audio, caches English transcript, reserves BEFORE generation and validates response", async () => {
    const { provider, jobs, job } = fixture();
    const fetchMock = jest.fn(async (url: string | URL | Request) => {
      const address = String(url);
      if (address.includes("groq.com"))
        return new Response(JSON.stringify({ text: "I like reading." }));
      if (address.endsWith(":countTokens"))
        return new Response(JSON.stringify({ totalTokens: 2000 }));
      expect(jobs.reserve).toHaveBeenCalledTimes(1);
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  { text: JSON.stringify({ ...result, gate: gate("p1:q1") }) },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 2000,
            candidatesTokenCount: 400,
            thoughtsTokenCount: 0,
          },
        }),
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;
    await expect(
      provider.assess(job, paper, [{ key: "p1:q1", mediaKey: "cloud-url" }]),
    ).resolves.toMatchObject({ responses: result.responses });
    expect(job.responses["p1:q1"]).toBe("I like reading.");
    const checkpoint = Object.keys(job.responses).find((k) =>
      k.endsWith(":p1"),
    )!;
    expect(JSON.parse(job.responses[checkpoint]).taskRatings[0]).toMatchObject({
      partNumber: 1,
      taskRating: 1,
      hasLanguage: true,
    });
    const savedFeedback = JSON.parse(job.responses[checkpoint]).partFeedback[0];
    expect(savedFeedback.scoreReason).toContain(result.partFeedback[0].scoreReason);
    expect(savedFeedback.nextLevelBarrier).toBeTruthy();
    const payload = JSON.parse(
      (fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(JSON.stringify(payload)).not.toContain("I like books.");
    expect(payload.systemInstruction.parts[0].text).not.toContain(
      "Speaking Task 4",
    );
    expect(jobs.reserve.mock.calls[0]).toBeDefined();
    expect(jobs.charge).toHaveBeenCalledWith(
      "ledger",
      0.0016,
      expect.objectContaining({ promptTokenCount: 2000 }),
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
  it("checkpoints sibling Parts and resumes only the failed Part with its own token count", async () => {
    const { provider, job, jobs } = fixture();
    const testPaper: AssessmentPaper = {
      ...paper,
      mode: "full",
      parts: {
        ...paper.parts,
        "2": { questions: [{ key: "p2:q1", text: "Describe this scene." }] },
      },
      items: [
        ...paper.items,
        { ...paper.items[0], key: "p2:q1", partNumber: 2 },
      ],
    };
    const recordings = testPaper.items.map((i) => ({
      key: i.key,
      mediaKey: i.key,
    }));
    for (const r of recordings) job.responses[r.key] = "I like reading.";
    let rejectSecond = true;
    const calls: string[] = [];
    global.fetch = jest.fn(async (url, init) => {
      const payload = JSON.parse(init!.body as string);
      if (String(url).endsWith("countTokens"))
        return new Response(JSON.stringify({ totalTokens: 200 }));
      const { partNumber, recordedKeys } = JSON.parse(
        payload.contents[0].parts[0].text,
      );
      const key = recordedKeys[0];
      calls.push(key);
      expect(recordedKeys).toEqual([key]);
      expect(
        payload.contents[0].parts.filter((p: any) => p.inlineData),
      ).toHaveLength(1);
      if (partNumber === 2 && rejectSecond)
        return new Response("{}", { status: 503 });
      const row = {
        responses: [{ ...result.responses[0], key }],
        partFeedback: [{ ...result.partFeedback[0], partNumber }],
        gate: gate(key),
      };
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ text: JSON.stringify(row) }] },
            },
          ],
        }),
      );
    });
    await expect(provider.assess(job, testPaper, recordings)).rejects.toThrow(
      "GEMINI_HTTP_503",
    );
    expect(Object.keys(job.responses).some((k) => k.endsWith(":p1"))).toBe(
      true,
    );
    rejectSecond = false;
    const final = await provider.assess(job, testPaper, recordings);
    expect(final.taskRatings?.map((r) => r.partNumber)).toEqual([1, 2]);
    expect(calls.filter((k) => k === "p1:q1")).toHaveLength(1);
    expect(calls.filter((k) => k === "p2:q1")).toHaveLength(2);
    expect(jobs.reserve).toHaveBeenCalledTimes(3);
    const cached = await provider.assess(job, testPaper, recordings);
    expect(cached.audit).toEqual(final.audit);
    expect(calls).toHaveLength(3);
  });
  it("completes four Parts concurrently, counts exact payloads, and replays checkpoints offline", async () => {
    const { provider, job, jobs } = fixture();
    const full: AssessmentPaper = {
      ...paper,
      mode: "full",
      items: [],
      parts: {},
    };
    for (const n of [1, 2, 3, 4]) {
      const questions = [1, 2, 3].map((i) => ({
        key: "p" + n + ":q" + i,
        text: "What do you think?",
      }));
      full.parts[String(n)] = {
        questions:
          n === 4 ? questions.map((q) => ({ text: q.text })) : questions,
      };
      for (const q of n === 4 ? questions.slice(0, 1) : questions) {
        full.items.push({ ...paper.items[0], partNumber: n, key: q.key });
        job.responses[q.key] = "She had been waiting.";
      }
    }
    const recordings = full.items.map((i) => ({ key: i.key, mediaKey: i.key }));
    const counts = new Map<number, string>();
    let generations = 0;
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => (release = resolve));
    global.fetch = jest.fn(async (url, init) => {
      const payload = JSON.parse(init!.body as string);
      if (String(url).endsWith("countTokens")) {
        if (payload.generateContentRequest) {
          const { model, ...request } = payload.generateContentRequest;
          const { partNumber } = JSON.parse(request.contents[0].parts[0].text);
          counts.set(partNumber, JSON.stringify(request));
        }
        return new Response(JSON.stringify({ totalTokens: 500 }));
      }
      const { partNumber, questions, recordedKeys } = JSON.parse(
        payload.contents[0].parts[0].text,
      );
      expect(counts.get(partNumber)).toBe(JSON.stringify(payload));
      if (++generations === 4) release();
      await barrier;
      const observations = gate(recordedKeys[0]);
      const reviews = payload.contents[0].parts.flatMap((part: {text?: string}) => {
        if (!part.text?.startsWith('{"decisiveGrammarCandidates":')) return [];
        return JSON.parse(part.text).decisiveGrammarCandidates.map((c: {candidate: string}) => ({
          candidate: c.candidate, verdict: "INSUFFICIENT", level: "A1", observation: "Insufficient context.",
        }));
      });
      if (reviews.length) Object.assign(observations, {grammarReviews: reviews});
      observations.questionAdequacy = questions.map(
        (q: { key: string; recordingKey: string }) => ({
          key: q.key,
          status: "ADEQUATE",
          onTopic: "YES",
          evidenceIds: [q.recordingKey + ":e0"],
        }),
      );
      const row = {
        gate: observations,
        partFeedback: [{ ...result.partFeedback[0], partNumber }],
        responses: recordedKeys.map((key: string) => ({
          ...result.responses[0],
          key,
        })),
      };
      return new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: { parts: [{ text: JSON.stringify(row) }] },
            },
          ],
        }),
      );
    });
    const start = Date.now();
    const final = await provider.assess(job, full, recordings);
    console.log(
      "Synthetic full Speaking assessment, mocked HTTP and media:",
      Date.now() - start,
      "ms",
    );
    expect(final.responses).toHaveLength(10);
    expect(final.taskRatings?.map((r) => r.partNumber)).toEqual([1, 2, 3, 4]);
    expect(jobs.reserve).toHaveBeenCalledTimes(4);
    expect(global.fetch).toHaveBeenCalledTimes(9);
    const replay = await provider.assess(job, full, recordings);
    expect(replay).toEqual(final);
    const published = finalizeSpeaking(
      full,
      job.responses,
      final,
      "offline-model",
      {
        schemaVersion: 1,
        method: "PENDING_AI",
        score: null,
        maxScore: 50,
        items: [],
        parts: [],
        counts: { correct: 0, incorrect: 0, skipped: 0 },
      },
    );
    expect(published.maxScore).toBe(50);
    expect(published.score).toBeNull();
    expect(published.speaking).toMatchObject({
      version: "speaking-rubric-v20-four-criteria",
      audit: final.audit,
    });
    expect(global.fetch).toHaveBeenCalledTimes(9);
    const p4Key = Object.keys(job.responses).find(k => k.startsWith("__assessment:") && k.endsWith(":p4"))!;
    job.responses[p4Key + ":previous"] = job.responses[p4Key];
    delete job.responses[p4Key];
    await provider.assess(job, full, recordings);
    expect(jobs.reserve).toHaveBeenCalledTimes(5);
    expect(global.fetch).toHaveBeenCalledTimes(11);
  });
  it("does not generate when budget reservation fails", async () => {
    const { provider, jobs, job } = fixture();
    job.responses["p1:q1"] = "I like reading.";
    jobs.reserve.mockRejectedValueOnce(new Error("SPEAKING_BUDGET_EXCEEDED"));
    const request = jest.fn(
      async () => new Response(JSON.stringify({ totalTokens: 2000 })),
    );
    global.fetch = request as unknown as typeof fetch;
    await expect(
      provider.assess(job, paper, [{ key: "p1:q1", mediaKey: "url" }]),
    ).rejects.toThrow("SPEAKING_BUDGET_EXCEEDED");
    expect(request).toHaveBeenCalledTimes(2);
    expect(jobs.charge).not.toHaveBeenCalled();
  });
  it("cached assessment makes retries idempotent without provider requests", async () => {
    const { provider, job, audio } = fixture();
    job.responses[cacheKey] = JSON.stringify({...result, audit: {1: {flags: [], reviewRequired: false}}});
    const request = jest.fn();
    global.fetch = request;
    await expect(
      provider.assess(job, paper, [{ key: "p1:q1", mediaKey: "url" }]),
    ).resolves.toMatchObject({ responses: result.responses });
    expect(request).not.toHaveBeenCalled();
    expect(audio.normalize).not.toHaveBeenCalled();
  });
  it("fails before audio processing or Groq calls when the model is unavailable", async () => {
    const { provider, job, audio, jobs } = fixture();
    const request = jest.fn(async () => new Response("{}", { status: 404 }));
    global.fetch = request as unknown as typeof fetch;
    await expect(
      provider.assess(job, paper, [{ key: "p1:q1", mediaKey: "url" }]),
    ).rejects.toThrow("GEMINI_HTTP_404");
    expect(request).toHaveBeenCalledTimes(1);
    expect(audio.normalize).not.toHaveBeenCalled();
    expect(jobs.reserve).not.toHaveBeenCalled();
  });
  it("preserves Retry-After on 503 without hidden provider retries", async () => {
    const { provider, job } = fixture();
    const request = jest.fn(
      async () =>
        new Response("{}", { status: 503, headers: { "Retry-After": "120" } }),
    );
    global.fetch = request as unknown as typeof fetch;
    await expect(
      provider.assess(job, paper, [{ key: "p1:q1", mediaKey: "url" }]),
    ).rejects.toMatchObject({
      code: "GEMINI_HTTP_503",
      retryable: true,
      retryAfterMs: 120000,
    });
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("reuses validated task ratings even when the optional CEFR opinion is missing", async () => {
    const { provider, job } = fixture();
    const cached = { ...result, estimatedCefr: null, audit: {1: {flags: [], reviewRequired: false}} };
    job.responses[cacheKey] = JSON.stringify(cached);
    global.fetch = jest.fn();
    await expect(
      provider.assess(job, { ...paper, mode: "full" }, [
        { key: "p1:q1", mediaKey: "url" },
      ]),
    ).resolves.toMatchObject({estimatedCefr:null, responses:cached.responses, audit:cached.audit});
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
