import { toGeminiSchema } from "../../../common/ai/providers/gemini.provider";
import { Injectable, Logger, Optional } from "@nestjs/common";
import { SharedSpeakingTranscript } from "./shared-speaking-transcript.service";
import { AssessmentPaper } from "../types/attempt.type";
import {
  AiAssessment,
  SPEAKING_RESPONSE_SCHEMA,
  validateSpeakingAssessment,
} from "../assessments/speaking-ai-policy";
import {
  SpeakingGradingRepository,
  SpeakingJob,
} from "../repositories/speaking-grading.repository";
import { SpeakingAiConfig } from "./speaking-ai-config.service";
import { SpeakingAudioService } from "./speaking-audio.service";
import { AiError } from "../../../common/ai/ai-error";
import { parseRetryAfter } from "../assessments/speaking-retry";
import {
  PartNumber,
  Question,
  SPEAKING_GATE_VERSION,
  SPEAKING_PART_VERSIONS,
  speakingGate,
  speechEvidence,
} from "../assessments/speaking-gate";
import { taskDescriptors } from "../policies/aptis-productive-scale";

type GeminiPart =
  { text: string } | { inlineData: { mimeType: string; data: string } };
type GeminiResult = {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string }> };
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  };
};

@Injectable()
export class SpeakingAiProvider {
  private readonly logger = new Logger(SpeakingAiProvider.name);
  private modelVerifiedUntil = 0;
  constructor(
    private readonly config: SpeakingAiConfig,
    private readonly audio: SpeakingAudioService,
    private readonly jobs: SpeakingGradingRepository,
    @Optional() private readonly sharedTranscript?: SharedSpeakingTranscript,
  ) {}

  private async gemini<T>(method: string, body: unknown): Promise<T> {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.config.model}:${method}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.config.geminiKey,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90_000),
        redirect: "error",
      },
    );
    if (!response.ok)
      throw new AiError(
        `GEMINI_HTTP_${response.status}`,
        response.status === 429 || response.status >= 500,
        parseRetryAfter(response.headers?.get("retry-after") ?? null),
      );
    return (await response.json()) as T;
  }

  async transcribe(
    job: SpeakingJob,
    key: string,
    bytes: Buffer,
  ): Promise<string> {
    if (Object.prototype.hasOwnProperty.call(job.responses, key))
      return job.responses[key];
    await this.jobs.renew(job);
    if (this.sharedTranscript?.enabled) {
      const transcript = await this.sharedTranscript.get(
        job.attempt_id,
        key,
        async () => bytes,
      );
      await this.jobs.cache(job, key, transcript);
      return transcript;
    }
    const form = new FormData();
    form.set(
      "file",
      new Blob([new Uint8Array(bytes)], { type: "audio/mpeg" }),
      "recording.mp3",
    );
    form.set("model", "whisper-large-v3");
    form.set("language", "en");
    form.set("response_format", "verbose_json");
    form.set("temperature", "0");
    const response = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${this.config.groqKey}` },
        body: form,
        signal: AbortSignal.timeout(90_000),
        redirect: "error",
      },
    );
    if (!response.ok) throw new Error(`GROQ_HTTP_${response.status}`);
    const result = (await response.json()) as { text?: unknown };
    if (typeof result.text !== "string" || result.text.length > 20_000)
      throw new Error("GROQ_INVALID_RESPONSE");
    await this.jobs.cache(job, key, result.text.trim());
    return result.text.trim();
  }

  async assess(
    job: SpeakingJob,
    paper: AssessmentPaper,
    recordings: Array<{ key: string; mediaKey: string }>,
  ): Promise<AiAssessment> {
    const expectedParts = [
      ...new Set(paper.items.map((item) => item.partNumber)),
    ];
    const groups = expectedParts.map((n) => ({
      number: n as PartNumber,
      recordings: recordings.filter((r) =>
        paper.items.some((i) => i.key === r.key && i.partNumber === n),
      ),
    }));
    const checkpoint = (n: PartNumber, version = SPEAKING_PART_VERSIONS[n]) =>
      "__assessment:" +
      version +
      ":" +
      this.config.model +
      ":p" +
      n;
    const savedPart = (n: PartNumber) => job.responses[checkpoint(n)];
    const missing = groups.some((g) => g.recordings.length && !savedPart(g.number));
    // Check inference access before downloading media or using Groq quota.
    if (missing && Date.now() >= this.modelVerifiedUntil) {
      await this.gemini("countTokens", {
        contents: [
          {
            role: "user",
            parts: [{ text: "Speaking model availability check" }],
          },
        ],
      });
      this.modelVerifiedUntil = Date.now() + 5 * 60_000;
    }
    const settled = await Promise.allSettled(
      groups.map(async (g) => {
        if (!g.recordings.length)
          return {
            responses: [],
            taskRatings: [
              {
                partNumber: g.number,
                taskRating: 0,
                ratingDescriptorLevel: taskDescriptors("SPEAKING", g.number)[0],
                hasLanguage: false,
              },
            ],
            partFeedback: [],
            estimatedCefr: null,
            cefrReason: "",
          } as AiAssessment;
        const cache = savedPart(g.number);
        if (cache) {
          const stored = JSON.parse(cache);
          const validated = validateSpeakingAssessment(
            stored,
            g.recordings.map((r) => r.key),
            true,
            [g.number],
          );
          const audit = stored.audit?.[g.number];
          if (
            !audit ||
            !Array.isArray(audit.flags) ||
            typeof audit.reviewRequired !== "boolean"
          )
            throw Error("SPEAKING_CHECKPOINT_INVALID");
          return {
            ...validated,
            taskRatings: validated.taskRatings!.map((row) => ({
              ...row,
              reviewRequired: audit.reviewRequired,
            })),
            audit: stored.audit,
          };
        }
        const result = await this.assessPart(
          job,
          paper,
          g.number,
          g.recordings,
        );
        await this.jobs.cache(
          job,
          checkpoint(g.number),
          JSON.stringify(result),
        );
        return result;
      }),
    );
    const completed = settled.map((r) => {
      if (r.status === "rejected") throw r.reason;
      return r.value;
    });
    return {
      version: SPEAKING_GATE_VERSION,
      responses: completed.flatMap((r) => r.responses),
      taskRatings: completed.flatMap((r) => r.taskRatings ?? []),
      partFeedback: completed.flatMap((r) => r.partFeedback ?? []),
      audit: Object.assign({}, ...completed.map((r) => r.audit)),
      estimatedCefr: null,
      cefrReason: "Mức CEFR được quy đổi từ điểm từng Part.",
    };
  }

  private async assessPart(
    job: SpeakingJob,
    paper: AssessmentPaper,
    number: PartNumber,
    recordings: Array<{ key: string; mediaKey: string }>,
  ): Promise<AiAssessment> {
    const keys = recordings.map((r) => r.key);
    const part = paper.parts[String(number)] as {
      imageUrl?: string;
      imageUrls?: string[];
      questions: Array<{ key?: string; text: string }>;
      topic?: string;
    };
    const questions: Question[] = part.questions.map((q, i) => ({
      key: q.key ?? "p" + number + ":q" + (i + 1),
      recordingKey: number === 4 ? keys[0] : q.key!,
      text: q.text,
    }));
    const evidence: ReturnType<typeof speechEvidence>[] = [];
    const parts: GeminiPart[] = [
      {
        text: JSON.stringify({
          partNumber: number,
          questions,
          topic: part.topic,
          recordedKeys: keys,
        }),
      },
    ];
    let mediaBytes = 0;
    await this.jobs.renew(job);
    const urls = [
      ...(part.imageUrl ? [part.imageUrl] : []),
      ...(part.imageUrls ?? []),
    ];
    for (const url of urls) {
      // Published picture tasks must include their actual image. A missing/unsupported image fails explicitly.
      const bytes = await this.audio.download(url, true);
      const mimeType = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
        ? "image/jpeg"
        : bytes
              .subarray(0, 8)
              .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          ? "image/png"
          : bytes.subarray(0, 4).toString() === "RIFF" &&
              bytes.subarray(8, 12).toString() === "WEBP"
            ? "image/webp"
            : null;
      if (!mimeType) throw new Error("TASK_IMAGE_INVALID");
      mediaBytes += bytes.length;
      if (mediaBytes > 12 * 1024 * 1024)
        throw new Error("ASSESSMENT_MEDIA_TOO_LARGE");
      parts.push(
        {
          text: `Task image for Part ${number}, image ${urls.indexOf(url) + 1}`,
        },
        { inlineData: { mimeType, data: bytes.toString("base64") } },
      );
    }
    for (const recording of recordings) {
      await this.jobs.renew(job);
      const bytes = await this.audio.normalize(recording.mediaKey);
      mediaBytes += bytes.length;
      if (mediaBytes > 12 * 1024 * 1024)
        throw new Error("ASSESSMENT_MEDIA_TOO_LARGE");
      const transcript = await this.transcribe(job, recording.key, bytes);
      const prompt = [
        part.topic,
        ...questions
          .filter((q) => q.recordingKey === recording.key)
          .map((q) => q.text),
      ]
        .filter(Boolean)
        .join(" ");
      const measured = speechEvidence(
        recording.key,
        prompt,
        transcript,
        await this.audio.measureNormalizedAudio(bytes),
      );
      evidence.push(measured);
      parts.push(
        {
          text: JSON.stringify({
            recordingKey: recording.key,
            transcript,
            measurements: measured,
          }),
        },
        {
          inlineData: {
            mimeType: "audio/mpeg",
            data: bytes.toString("base64"),
          },
        },
      );
    }
    const partGrammarCandidates = evidence.flatMap(recording =>
      recording.grammarCitations.map(citation => ({ recordingKey: recording.key, ...citation })),
    );
    parts.push({ text: JSON.stringify({ partGrammarCandidates }) });
    const gate = speakingGate(number, questions, evidence);
    if (gate.decisiveGrammarCandidates.length) parts.push({text: JSON.stringify({decisiveGrammarCandidates: gate.decisiveGrammarCandidates})});
    const base = SPEAKING_RESPONSE_SCHEMA.properties;
    if (gate.passageGuide.length) parts.push({ text: JSON.stringify({ partOneCitationGuide: gate.passageGuide }) });
    const payload = {
      systemInstruction: { parts: [{ text: gate.prompt }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0,
        candidateCount: 1,
        maxOutputTokens: 16384,
        thinkingConfig: { thinkingLevel: "minimal" },
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          required: ["gate", "responses", "partFeedback"],
          properties: {
            gate: toGeminiSchema(gate.schema),
            partFeedback: base.partFeedback,
            responses: {
              ...base.responses,
              items: {
                ...base.responses.items,
                properties: {
                  ...base.responses.items.properties,
                  key: { type: "STRING", enum: keys },
                },
              },
            },
          },
        },
      },
    };
    await this.jobs.renew(job);
    const count = await this.gemini<{ totalTokens?: number }>("countTokens", {
      generateContentRequest: {
        model: `models/${this.config.model}`,
        ...payload,
      },
    });
    if (
      !Number.isSafeInteger(count.totalTokens) ||
      count.totalTokens! <= 0 ||
      count.totalTokens! > 100_000
    )
      throw new Error("AI_TOKEN_COUNT_INVALID");
    // Unified input rate is conservatively >= audio rate; reserve output ceiling and a 10% input margin.
    const ceiling =
      Math.ceil(
        ((count.totalTokens! * 1.1 * this.config.inputRate +
          16384 * this.config.outputRate) /
          1_000_000) *
          1e8,
      ) / 1e8;
    const ledgerId = await this.jobs.reserve(
      job,
      ceiling,
      this.config.model,
      {
        partNumber: number,
        promptVersion: SPEAKING_PART_VERSIONS[number],
        billingTier: this.config.tier ?? "PAID",
        policyVersion: this.config.policyVersion,
        inputRate: this.config.inputRate,
        outputRate: this.config.outputRate,
        countTokens: count.totalTokens,
        outputLimit: 16384,
        groqModel: "whisper-large-v3",
        groqTier: "FREE",
      },
      this.config.cap,
    );
    const budget = await this.jobs.budget();
    if (budget.used + budget.reserved >= this.config.cap * 0.5)
      this.logger.warn(
        `Speaking AI budget: ${budget.used + budget.reserved >= this.config.cap * 0.8 ? "80%" : "50%"} threshold reached. See admin speaking-grading/budget.`,
      );
    // Ambiguous failures retain the entire reservation; never release spend that might have been billed.
    const response = await this.gemini<GeminiResult>(
      "generateContent",
      payload,
    );
    const usage = response.usageMetadata;
    if (
      usage &&
      Number.isSafeInteger(usage.promptTokenCount) &&
      Number.isSafeInteger(usage.candidatesTokenCount) &&
      usage.promptTokenCount! >= 0 &&
      usage.candidatesTokenCount! >= 0 &&
      (!usage.thoughtsTokenCount || usage.thoughtsTokenCount >= 0)
    ) {
      const actual =
        (usage.promptTokenCount! * this.config.inputRate +
          (usage.candidatesTokenCount! + (usage.thoughtsTokenCount ?? 0)) *
            this.config.outputRate) /
        1_000_000;
      await this.jobs.charge(ledgerId, Math.ceil(actual * 1e8) / 1e8, usage);
      if (actual > ceiling) throw new Error("AI_COST_ESTIMATE_EXCEEDED");
    } else await this.jobs.charge(ledgerId, ceiling, { estimated: true });
    const candidate = response.candidates?.[0];
    if (candidate?.finishReason !== "STOP")
      throw new Error("AI_RESPONSE_INCOMPLETE");
    let decoded: unknown;
    try {
      decoded = JSON.parse(
        candidate.content?.parts?.map((part) => part.text ?? "").join("") ?? "",
      );
    } catch {
      throw new Error("AI_INVALID_RESPONSE");
    }
    const raw = decoded as {
      gate: unknown;
      responses: unknown;
      partFeedback: unknown;
    };
    const placeholder = {
      partNumber: number,
      taskRating: 0,
      hasLanguage: false,
      ratingDescriptorLevel: taskDescriptors("SPEAKING", number)[0],
    };
    if (!raw || !Array.isArray(raw.responses))
      throw new Error("AI_INVALID_RESPONSE");
    const result = validateSpeakingAssessment(
      {
        ...raw,
        taskRatings: [placeholder],
        estimatedCefr: null,
        cefrReason: "",
      },
      keys,
      true,
      [number],
    );
    const learnerFeedback = [result.partFeedback, ...result.responses.map(r => [r.feedback, r.details])];
    if (/\b(?:[AB][12]|C[12])\b/i.test(JSON.stringify(learnerFeedback)))
      throw new Error("AI_INVALID_RESPONSE");
    const { rating, overview, audit } = gate.rate(
      raw.gate,
      new Set(
        result.responses
          .filter((r) => r.status === "ASSESSED")
          .map((r) => r.key),
      ),
      true,
    );
    const feedback = result.partFeedback![0];
    if (!feedback.scoreReason || feedback.nextLevelBarrier === undefined)
      throw new Error("AI_INVALID_RESPONSE");
    result.taskRatings = [rating];
    feedback.scoreReason = overview + " " + feedback.scoreReason.slice(0, 900);
    if (rating.taskRating === taskDescriptors("SPEAKING", number).length - 1)
      feedback.nextLevelBarrier = null;
    else if (audit.reasons.length)
      feedback.nextLevelBarrier = audit.reasons.join(" ");
    else if (!feedback.nextLevelBarrier && rating.hasLanguage)
      throw new Error("AI_INVALID_RESPONSE");
    if (audit.strategy)
      result.partFeedback![0].suggestions = [
        ...result.partFeedback![0].suggestions.slice(0, 2),
        audit.strategy.text.slice(0, 900),
      ];
    result.audit = { [number]: audit };
    return result;
  }
}
