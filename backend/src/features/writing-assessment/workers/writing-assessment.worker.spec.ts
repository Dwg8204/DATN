import { ConfigService } from '@nestjs/config';
import { WritingAiConfig } from '../writing-ai-config.service';
import { WritingAssessmentWorker } from './writing-assessment.worker';
import {
  WritingGradingJobsRepository,
  WritingJob,
  writingInputHash,
} from '../repositories/writing-grading-jobs.repository';
import { WritingInputBuilder } from '../services/writing-input-builder.service';
import { WritingAssessmentService } from '../services/writing-assessment.service';
import { WritingAssessmentValidator } from '../services/writing-assessment-validator.service';
import { writingFixture } from '../testing/writing.fixture';
import { evidenceFixture, sampleTaskRating } from '../testing/writing-evidence.fixture';
import { writingEvidenceCatalog } from '../services/writing-evidence-ids';

describe('Writing worker validates before persistence', () => {
  it.each(['writing-prompt-v6-evidence-gated', 'writing-prompt-v7-teacher-feedback'])(
    'restarts pending %s parts with the current prompt and a distinct checkpoint hash', async version => {
      const f = writingFixture(2);
      const config = new WritingAiConfig(new ConfigService());
      const current = config.snapshot('vi');
      const previous = { ...current, promptVersion: version };
      const inputHash = writingInputHash(f.input, previous);
      const checkpoint = { version: 1, inputHash, parts: {} };
      const job = { id: 'job', attempt_id: 'attempt', config_snapshot: previous,
        input_hash: inputHash, stage_results: checkpoint, attempt_count: 1 };
      const store = { claim: jest.fn().mockResolvedValue(job),
        context: jest.fn().mockResolvedValue({snapshot:f.snapshot, answers:f.answers, scope:'PART',
          result:{method:'PENDING_AI',parts:[],items:[]}}), fail: jest.fn().mockResolvedValue(undefined) };
      const assessor = { assessByParts: jest.fn().mockRejectedValue(new Error('offline stop')) };
      const worker = new WritingAssessmentWorker(config, store as unknown as WritingGradingJobsRepository,
        new WritingInputBuilder(), assessor as unknown as WritingAssessmentService);
      await worker.runOnce();
      const expectedHash = writingInputHash(f.input, current);
      expect(expectedHash).not.toBe(inputHash);
      expect(assessor.assessByParts).toHaveBeenCalledWith(f.input, current, expectedHash, checkpoint,
        expect.any(Function), expect.any(Function), undefined);
    });
  it('allows invalid output through run seven, stops at eight, and only persists valid feedback', async () => {
    const fixture = writingFixture(2);
    const config = new WritingAiConfig(new ConfigService());
    const snapshot = { ...config.snapshot('vi'), promptVersion: 'writing-prompt-v5-aptis-scales' };
    const job: WritingJob = {
      id: 'job',
      attempt_id: 'attempt',
      assessment_revision: 2,
      input_hash: writingInputHash(fixture.input, snapshot),
      config_snapshot: snapshot,
      attempt_count: 1,
      lease_token: 'lease',
      error_code: null,
    };
    const store = {
      claim: jest.fn(async () => job),
      context: jest.fn(async () => ({
        snapshot: fixture.snapshot,
        answers: fixture.answers,
        scope: 'PART',
        result: { method: 'PENDING_AI', parts: [], items: [] },
      })),
      fail: jest.fn(async () => undefined),
      finish: jest.fn(async () => undefined),
      checkpoint: jest.fn(async () => undefined),
    };
    const bad = structuredClone(fixture.result);
    bad.summary.overallComment = ' ';
    const provider = { generateStructured: jest.fn().mockResolvedValue(evidenceFixture(bad, writingEvidenceCatalog(fixture.input))) };
    const worker = new WritingAssessmentWorker(
      config,
      store as unknown as WritingGradingJobsRepository,
      new WritingInputBuilder(),
      new WritingAssessmentService(provider, new WritingAssessmentValidator()),
    );
    await worker.runOnce();
    expect(store.finish).not.toHaveBeenCalled();
    expect(store.fail).toHaveBeenLastCalledWith(job, 'AI_INVALID_RESPONSE', true, expect.any(Number), expect.objectContaining({ stage: 'part_2' }));
    job.attempt_count = 7;
    await worker.runOnce();
    expect(store.fail).toHaveBeenLastCalledWith(job, 'AI_INVALID_RESPONSE', true, expect.any(Number), expect.objectContaining({ stage: 'part_2' }));
    job.attempt_count = 8;
    await worker.runOnce();
    expect(store.fail).toHaveBeenLastCalledWith(job, 'AI_INVALID_RESPONSE', false, expect.any(Number), expect.objectContaining({ stage: 'part_2' }));
    const catalog = writingEvidenceCatalog(fixture.input);
    provider.generateStructured.mockResolvedValue({ ...evidenceFixture(fixture.result, catalog), rating: sampleTaskRating(2, catalog) });
    await worker.runOnce();
    expect(store.finish).toHaveBeenCalledWith(job, expect.objectContaining({ score: 5, maxScore: 5 }));
  });
});
