import { WritingEvidenceError } from './writing-evidence.error';
import { isWritingInvalidOutput } from '../writing-retry.policy';
import { writingGate } from './writing-gate';
import { PREVIOUS_WRITING_GATE_VERSION, usesWritingGate, TEACHER_FEEDBACK, WRITING_GATE_VERSION, WRITING_SCALE_PROMPT_VERSION } from '../writing-prompt-version';
import { blankWritingRating, takeWritingRating, writingRatingProtocol } from './writing-task-rating';
import { TaskRating } from '../../test-attempts/policies/aptis-productive-scale';
import { WRITING_CEFR_DESCRIPTORS } from '../rubrics/writing-cefr-descriptors-v1';
import { withoutPartCefr, restorePartCefr, PART_OUTPUT_INSTRUCTION } from '../contracts/writing-part-output';
import { Inject, Injectable } from '@nestjs/common';
import { AI_PROVIDER, AiProvider } from '../../../common/ai/ai-provider.interface';
import { WritingInput } from '../contracts/writing-assessment-input';
import { WritingAssessment, WRITING_CRITERIA } from '../contracts/writing-assessment-output';
import { writingOutputSchema } from '../contracts/writing-assessment.schema';
import { WRITING_SYSTEM_PROMPT, WRITING_SYSTEM_PROMPT_V2, WRITING_SYSTEM_PROMPT_V3 } from '../prompts/writing-system-v1';
import { WritingJobConfig } from '../writing-ai-config.service';
import { WritingAssessmentValidator } from './writing-assessment-validator.service';
import { AiError } from '../../../common/ai/ai-error';
import { WRITING_SUMMARY_PROMPT_V1 } from '../prompts/writing-summary-v1';
import { evidenceIdSchema, resolveWritingEvidence, writingEvidenceCatalog, writingRepairInstruction,
  WritingPartFailure, WritingRetryFeedback, WRITING_EVIDENCE_IDS_INSTRUCTION } from './writing-evidence-ids';

export type WritingStageResults = {
  version: 1;
  inputHash: string;
  parts: Record<string, WritingAssessment>;
  ratings?: WritingAssessment['taskRatings'];
  final?: WritingAssessment;
};

export class WritingPartErrors extends AiError {
  constructor(readonly parts: WritingPartFailure[], readonly writingStage: string, primary: AiError, retryAfterMs?: number) {
    super(primary.code, primary.retryable, retryAfterMs, primary.validationRule);
    this.message = parts.map(p => p.stage + "=" + p.code).join(", ");
  }
}

@Injectable()
export class WritingAssessmentService {
  constructor(
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    private readonly validator: WritingAssessmentValidator,
  ) {}
  async assess(input: WritingInput, config: WritingJobConfig, feedback?: WritingRetryFeedback): Promise<WritingAssessment> {
    if (input.parts.every((part) => part.questions.every((question) => !question.response.trim())))
      return this.blank(input);
    const gated = usesWritingGate(config.promptVersion);
    const scaled = gated || config.promptVersion === WRITING_SCALE_PROMPT_VERSION;
    const partNumber = input.parts[0].partNumber as TaskRating['partNumber'];
    const { prompt, ratingSchema } = writingRatingProtocol(partNumber);
    const gate=gated?writingGate(input.parts[0]):undefined;
    const prompts: Record<string, string> = {
      [PREVIOUS_WRITING_GATE_VERSION]: WRITING_SYSTEM_PROMPT_V3.replace(WRITING_CEFR_DESCRIPTORS, '') + WRITING_EVIDENCE_IDS_INSTRUCTION + gate?.prompt,
      [WRITING_GATE_VERSION]: TEACHER_FEEDBACK + WRITING_SYSTEM_PROMPT_V3.replace(WRITING_CEFR_DESCRIPTORS, '') + WRITING_EVIDENCE_IDS_INSTRUCTION + gate?.prompt,
      [WRITING_SCALE_PROMPT_VERSION]: WRITING_SYSTEM_PROMPT_V3.replace(WRITING_CEFR_DESCRIPTORS, '').replace('No numeric score is requested.', '') + WRITING_EVIDENCE_IDS_INSTRUCTION
        + prompt,
      'writing-prompt-v1': WRITING_SYSTEM_PROMPT,
      'writing-prompt-v2': WRITING_SYSTEM_PROMPT_V2,
      'writing-prompt-v3': WRITING_SYSTEM_PROMPT_V3,
      'writing-prompt-v4-evidence-ids': WRITING_SYSTEM_PROMPT_V3 + WRITING_EVIDENCE_IDS_INSTRUCTION,
    };
    const systemInstruction = prompts[config.promptVersion];
    if (!systemInstruction) throw new Error('WRITING_PROMPT_VERSION_UNSUPPORTED');
    const useIds = ['writing-prompt-v4-evidence-ids', WRITING_SCALE_PROMPT_VERSION, PREVIOUS_WRITING_GATE_VERSION, WRITING_GATE_VERSION].includes(config.promptVersion);
    const catalog = useIds ? writingEvidenceCatalog(input, gate?.measurements) : [];
    const schema = writingOutputSchema(input.scope, true);
    const outputSchema = input.scope === 'PART' ? withoutPartCefr(useIds ? evidenceIdSchema(schema) : schema) : (useIds ? evidenceIdSchema(schema) : schema);
    if (gate) {
      outputSchema.properties!.gate=gate.schema;
      outputSchema.required!.push('gate');
    } else if (scaled) {
      outputSchema.properties!.rating = ratingSchema;
      outputSchema.required!.push('rating');
    }
    const value = await this.provider.generateStructured({
      model: config.model,
      systemInstruction: systemInstruction + (input.scope === 'PART' ? PART_OUTPUT_INSTRUCTION : ''),
      input: useIds ? { ...input, rubricVersion: config.rubricVersion, evidenceCatalog: catalog, ...(gate?{measurements:gate.measurements}:{}), repairInstruction: writingRepairInstruction(feedback) } : input,
      outputSchema,
      maxOutputTokens: config.maxOutputTokens,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    let ratings: WritingAssessment['taskRatings'];
    if (scaled) {
      ratings = [gate ? gate.rate(value,catalog) : takeWritingRating(value, partNumber, catalog)];
    }
    const restored = input.scope === 'PART' ? restorePartCefr(value) : value;
    const assessed = this.validator.validate(useIds ? resolveWritingEvidence(restored, schema, catalog) : restored, input);
    return ratings ? { ...assessed, taskRatings: ratings } : assessed;
  }
  async assessByParts(
    input: WritingInput,
    config: WritingJobConfig,
    inputHash: string,
    previous: WritingStageResults | undefined,
    save: (cache: WritingStageResults) => Promise<void>,
    beforeCall: (stage: string) => Promise<void>,
    feedback?: WritingRetryFeedback,
  ): Promise<WritingAssessment> {
    const cache: WritingStageResults = previous?.version === 1 && previous.inputHash === inputHash
      ? structuredClone(previous) : { version: 1, inputHash, parts: {} };
    const gated = usesWritingGate(config.promptVersion);
    const scaled = gated || config.promptVersion === WRITING_SCALE_PROMPT_VERSION;
    const withRatings = (assessment: WritingAssessment) => scaled ? { ...assessment, taskRatings: cache.ratings } : assessment;
    if (cache.final) return withRatings(this.validator.validate(structuredClone(cache.final), input));
    let pendingSave=Promise.resolve();
    const persist=()=>{const snapshot=structuredClone(cache);pendingSave=pendingSave.then(()=>save(snapshot));return pendingSave;};
    const runPart=async(part:WritingInput['parts'][number])=>{

      const partInput: WritingInput = { ...input, scope: 'PART', parts: [part] };
      let assessed: WritingAssessment;
      if (part.questions.every(question => !question.response.trim())) assessed = this.blank(partInput);
      else if (cache.parts[String(part.partNumber)])
        assessed = this.validator.validate(structuredClone(cache.parts[String(part.partNumber)]), partInput);
      else {
        await beforeCall(`part_${part.partNumber}`);

        const stage = "part_" + part.partNumber;
        const repair = feedback?.parts ? feedback.parts.find(p => p.stage === stage && isWritingInvalidOutput(p.code)) : feedback?.stage === stage ? feedback : undefined;
        assessed = await this.assess(partInput, config, repair);
        if (scaled) {
          const { taskRatings, ...feedbackOnly } = assessed;
          cache.ratings = [...(cache.ratings ?? []).filter(row => row.partNumber !== part.partNumber), ...taskRatings!];
          assessed = feedbackOnly;
        }
        cache.parts[String(part.partNumber)] = assessed;
        await persist();
      }
      if (scaled && part.questions.every(question => !question.response.trim())) {
        const number = part.partNumber as TaskRating['partNumber'];
        cache.ratings = [...(cache.ratings ?? []).filter(row => row.partNumber !== number), blankWritingRating(number)];
      }
      return assessed.details.parts;
    };
    const parts:WritingAssessment['details']['parts']=[];
    if(gated){
      const settled=await Promise.allSettled(input.parts.map(runPart));
      const failures: {stage: string; reason: unknown}[] = [];
      for (const [i, result] of settled.entries()) {
        if (result.status === "rejected") failures.push({stage: "part_" + input.parts[i].partNumber, reason: result.reason});
        else parts.push(...result.value);
      }
      if (failures.length === 1) {
        const {stage, reason} = failures[0];
        throw Object.assign(reason instanceof Error ? reason : new AiError("WRITING_AI_UNAVAILABLE", true), {writingStage: stage});
      }
      if (failures.length) {
        const errors = failures.map(({stage,reason}) => {
          const error = reason instanceof AiError ? reason : new AiError("WRITING_AI_UNAVAILABLE", true);
          const detail = {stage, code: error.code, rule: error.validationRule?.replace(/[^a-zA-Z0-9_.:[\]-]/g, "").slice(0,240) ?? error.code,
            ...(reason instanceof WritingEvidenceError ? reason.location : {})};
          return {error, detail};
        });
        // A validation error must not extend the retry budget of a provider outage.
        const primary = errors.find(({error}) => !error.retryable)
          ?? errors.find(({error}) => !isWritingInvalidOutput(error.code))
          ?? errors[0];
        throw new WritingPartErrors(errors.map(entry => entry.detail), primary.detail.stage, primary.error,
          Math.max(...errors.map(({error}) => error.retryAfterMs ?? 0)) || undefined);
      }
    }else for(const part of input.parts)parts.push(...await runPart(part));
    cache.ratings?.sort((a,b)=>a.partNumber-b.partNumber);
    const blank = this.blank(input);
    if (input.parts.every(part => part.questions.every(question => !question.response.trim()))) return withRatings(blank);
    if (input.scope === 'PART') return withRatings(cache.parts[String(input.parts[0].partNumber)]);
    await beforeCall('summary');
    const schema = writingOutputSchema('FULL_SKILL');
    const summarySchema = { type: 'object' as const, properties: { cefr: schema.properties!.cefr, summary: schema.properties!.summary }, required: ['cefr', 'summary'] };
    const useIds = ['writing-prompt-v4-evidence-ids', WRITING_SCALE_PROMPT_VERSION, PREVIOUS_WRITING_GATE_VERSION, WRITING_GATE_VERSION].includes(config.promptVersion);
    const catalog = useIds ? writingEvidenceCatalog(input) : [];
    const raw = await this.provider.generateStructured({
      model: config.model, systemInstruction: (config.promptVersion === WRITING_GATE_VERSION ? TEACHER_FEEDBACK : '') + WRITING_SUMMARY_PROMPT_V1 + (useIds ? WRITING_EVIDENCE_IDS_INSTRUCTION : ''),
      input: { ...input, ...(useIds ? { evidenceCatalog: catalog, repairInstruction: writingRepairInstruction(feedback?.stage === 'summary' ? feedback : undefined) } : {}), validatedPartFeedback: parts.map(part => ({ partNumber: part.partNumber, overview: part.overview,
        questions: part.questions.map(question => ({ questionKey: question.questionKey, responseStatus: question.responseStatus,
          criteria: question.criteria })) })) },
      outputSchema: useIds ? evidenceIdSchema(summarySchema) : summarySchema,
      maxOutputTokens: config.maxOutputTokens, signal: AbortSignal.timeout(config.timeoutMs),
    });
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).some(key => !['cefr', 'summary'].includes(key)))
      throw new AiError('AI_INVALID_RESPONSE', true, undefined, 'SUMMARY_SHAPE');
    const resolved = useIds ? resolveWritingEvidence(raw, summarySchema, catalog) : raw;
    const result = this.validator.validate({ ...blank, details: { parts }, cefr: (resolved as any).cefr, summary: (resolved as any).summary }, input);
    cache.final = result;
    await persist();
    return withRatings(result);
  }
  blank(input: WritingInput): WritingAssessment {
    const vi = input.feedbackLocale === 'vi';
    const comment = vi ? 'Bạn chưa nộp nội dung trả lời.' : 'No response was submitted.';
    const suggestion = vi
      ? 'Hãy trả lời đầy đủ yêu cầu của từng câu hỏi.'
      : 'Respond to the requirements of each question.';
    return {
      schemaVersion: 1,
      scope: input.scope,
      feedbackLocale: input.feedbackLocale,
      cefr: {
        level: null,
        status: input.scope === 'PART' ? 'NOT_APPLICABLE' : 'INSUFFICIENT_EVIDENCE',
        reason: input.scope === 'PART' ? 'PART_SCOPE' : 'NO_RESPONSE',
        rationale: null,
        evidence: [],
        limitations: [],
      },
      summary: {
        overallComment: comment,
        partSummaries: input.parts.map((part) => ({
          partNumber: part.partNumber,
          comment,
        })),
        priorities: [suggestion],
      },
      details: {
        parts: input.parts.map((part) => ({
          partNumber: part.partNumber,
          overview: comment,
          strengths: [],
          weaknesses: [],
          suggestions: [suggestion],
          questions: part.questions.map((question) => ({
            questionKey: question.questionKey,
            responseStatus: 'BLANK',
            comment,
            criteria: WRITING_CRITERIA.map((criterion) => ({
              criterion,
              judgment: criterion === 'TASK' ? 'NEEDS_IMPROVEMENT' : 'NOT_ASSESSABLE',
              comment,
              evidenceQuotes: [],
            })),
            strengths: [],
            weaknesses: [],
            corrections: [],
            taskIssues: [comment],
            suggestions: [suggestion],
            suggestedRevision: null,
          })),
        })),
      },
    };
  }
}
