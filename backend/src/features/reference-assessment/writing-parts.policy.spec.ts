import { sampleTaskRating } from '../writing-assessment/testing/writing-evidence.fixture';
import { applyWritingScale } from '../writing-assessment/services/writing-scale-result';
import { AiError } from '../../common/ai/ai-error';
import { WritingAssessmentService } from '../writing-assessment/services/writing-assessment.service';
import { WritingAssessmentValidator } from '../writing-assessment/services/writing-assessment-validator.service';
import { writingFixture } from '../writing-assessment/testing/writing.fixture';
import { assessWritingByParts, WritingPartsCache } from './writing-parts.policy';

function fixture() {
  const { input, result } = writingFixture();
  const validator = new WritingAssessmentValidator();
  const provider = { generateStructured: jest.fn(async (request: any) => {
    if (request.input.scope === 'FULL_SKILL') {
      const cefr:any=structuredClone(result.cefr);
      cefr.evidence=cefr.evidence.map(({quote,...entry}:any)=>({...entry,evidenceId:request.input.evidenceCatalog.find((e:any)=>e.questionKey===entry.questionKey && e.text===quote)?.id ?? request.input.evidenceCatalog.find((e:any)=>e.questionKey===entry.questionKey)?.id ?? 'invalid'}));
      return { cefr, summary: structuredClone(result.summary) };
    }
    const part = request.input.parts[0];
    const blank = new WritingAssessmentService({} as any, validator).blank({ ...input, scope: 'PART', parts: [part] });
    return {
      ...(request.outputSchema.properties.rating ? { rating: sampleTaskRating(part.partNumber, request.input.evidenceCatalog) } : {}),
      schemaVersion: 1, cefr: blank.cefr, overallComment: 'Báº¡n diá»…n Ä‘áº¡t Ä‘Æ°á»£c Ã½ chÃ­nh.', priorities: ['Luyá»‡n thÃªm thÃ¬.'],
      parts: [{ partNumber: part.partNumber, comment: 'Báº¡n nÃªu Ä‘Æ°á»£c Ã½ chÃ­nh.', suggestions: [],
        questions: part.questions.map((q: any) => ({ questionKey: q.questionKey, comment: 'Báº¡n nÃªu Ä‘Æ°á»£c Ã½ chÃ­nh.', suggestions: [], suggestedRevision:'Yesterday I went to the club.',
          criteria: Object.fromEntries(result.details.parts[0].questions[0].criteria.map(c => [c.criterion,
            { judgment: 'ADEQUATE', comment: 'Cáº§n sá»­a thÃ¬.', evidenceId: request.input.evidenceCatalog.find((e:any)=>e.questionKey===q.questionKey && e.text==='Yesterday')!.id }])) })) }],
    };
  }) };
  return { input, result, provider, validator };
}

describe('Groq per-Part resumable Writing', () => {
  it('scores a synthetic full paper with the same Appendix H policy and restores ratings from checkpoint', async () => {
    const h = fixture();
    let cache: WritingPartsCache | undefined;
    const run = () => assessWritingByParts(h.provider, h.input, 'replacement-model', 'hash', cache,
      async saved => { cache = saved; }, async () => {}, true);
    const result = await run();
    expect(applyWritingScale(result)).toMatchObject({ score: 42, maxScore: 50 });
    expect(applyWritingScale(result).writing.cefr.level).toBe('B2');
    expect((await run()).taskRatings).toEqual(result.taskRatings);
    expect(h.provider.generateStructured).toHaveBeenCalledTimes(5);
  });
  it('retains Part 1 after invalid Part 2 evidence and resumes Part 2 with stage logs and revisions',async()=>{
    const h=fixture(); let checkpoint:WritingPartsCache|undefined;
    const real=h.provider.generateStructured.getMockImplementation()!;
    h.provider.generateStructured.mockImplementation(async request=>{
      const raw=await real(request);
      if('parts' in raw && request.input.scope==='PART' && request.input.parts[0].partNumber===2)
        raw.parts![0].questions[0].criteria.GRAMMAR.evidenceId='invented';
      return raw;
    });
    await expect(assessWritingByParts(h.provider,h.input,'model','hash',undefined,async cache=>{checkpoint=cache;})).rejects.toThrow('AI_WRITING_EVIDENCE_INVALID');
    expect(Object.keys(checkpoint!.parts)).toEqual(['1']);
    h.provider.generateStructured.mockReset().mockImplementation(real);
    const stages:string[]=[];
    const result=await assessWritingByParts(h.provider,h.input,'model','hash',checkpoint,async()=>{},async(stage,event)=>{stages.push(stage+':'+event);});
    expect(stages[0]).toBe('part_2:started');
    expect(stages.at(-1)).toBe('synthesis:completed');
    expect(h.provider.generateStructured).toHaveBeenCalledTimes(4);
    expect(result.details.parts[1].questions[0].suggestedRevision).toBe('Yesterday I went to the club.');
  });
  it('checkpoints compact synthesis after token rejection and resumes only synthesis', async () => {
    const h = fixture(); let checkpoint: WritingPartsCache | undefined;
    const real = h.provider.generateStructured.getMockImplementation()!;
    h.provider.generateStructured.mockImplementation(async request => {
      if (request.input.scope === 'FULL_SKILL') throw new AiError('GROQ_HTTP_413', false, undefined, 'TOKEN_LIMIT_EXCEEDED');
      return real(request);
    });
    await expect(assessWritingByParts(h.provider, h.input, 'model', 'hash', undefined,
      async c => { checkpoint = c; })).rejects.toThrow('GROQ_RATE_WAIT');
    expect(Object.keys(checkpoint!.parts)).toHaveLength(4);
    expect(checkpoint!.synthesisMode).toBe('compact');
    const savedParts = structuredClone(checkpoint!.parts);
    h.provider.generateStructured.mockReset().mockImplementation(async request => {
      const raw = await real(request);
      raw.cefr.evidence = raw.cefr.evidence.map((e: any) => ({ ...e,
        evidenceId: request.input.evidenceCatalog.find((c: any) => c.questionKey === e.questionKey)!.id }));
      return raw;
    });
    const result = await assessWritingByParts(h.provider, h.input, 'model', 'hash', checkpoint, async c => { checkpoint = c; });
    expect(h.provider.generateStructured).toHaveBeenCalledTimes(1);
    const sent = h.provider.generateStructured.mock.calls[0][0];
    expect(sent.input.parts.flatMap((p: any) => p.questions.map((q: any) => q.response)))
      .toEqual(h.input.parts.flatMap(p => p.questions.map(q => q.response)));
    expect(result.details.parts).toEqual(Object.values(savedParts).flatMap(p => p.details.parts));
    expect(result.cefr.level).toBe('B1');
  });
  it('does not loop on a compact request that still exceeds the provider limit', async () => {
    const h = fixture(); let checkpoint: WritingPartsCache | undefined;
    const real = h.provider.generateStructured.getMockImplementation()!;
    h.provider.generateStructured.mockImplementation(async request => {
      if (request.input.scope === 'FULL_SKILL') throw new AiError('GROQ_HTTP_413', false, undefined, 'TOKEN_LIMIT_EXCEEDED');
      return real(request);
    });
    await expect(assessWritingByParts(h.provider, h.input, 'model', 'hash', undefined, async c => { checkpoint = c; })).rejects.toThrow('GROQ_RATE_WAIT');
    h.provider.generateStructured.mockClear();
    await expect(assessWritingByParts(h.provider, h.input, 'model', 'hash', checkpoint, async () => {})).rejects.toThrow('GROQ_HTTP_413');
    expect(h.provider.generateStructured).toHaveBeenCalledTimes(1);
  });
  it('uses four independent Parts and one synthesis, preserving all six criteria and full CEFR', async () => {
    const h = fixture(), saves: WritingPartsCache[] = [];
    const result = await assessWritingByParts(h.provider, h.input, 'model', 'hash', undefined, async cache => { saves.push(cache); });
    expect(h.provider.generateStructured).toHaveBeenCalledTimes(5);
    const synthesis = h.provider.generateStructured.mock.calls[4][0];
    expect(synthesis.maxOutputTokens).toBe(1200);
    for (const p of h.input.parts) for (const q of p.questions)
      expect(synthesis.input.evidenceCatalog.filter((e: any) => e.questionKey === q.questionKey).length).toBeLessThanOrEqual(4);
    expect(result.details.parts).toHaveLength(4);
    expect(result.details.parts[0].questions[0].criteria).toHaveLength(6);
    expect(result.cefr.level).toBe('B1');
    expect(saves.at(-1)?.final).toBeDefined();
    h.provider.generateStructured.mockClear();
    const cached = await assessWritingByParts(h.provider, h.input, 'model', 'hash', saves.at(-1), async () => undefined);
    expect(cached.cefr.level).toBe('B1');
    expect(h.provider.generateStructured).not.toHaveBeenCalled();
  });
  it.each(['GROQ_RATE_WAIT', 'GROQ_DAILY_WAIT'])('checkpoints before %s and resumes without calling successful Parts again', async code => {
    const h = fixture(); let checkpoint: WritingPartsCache | undefined;
    const real = h.provider.generateStructured.getMockImplementation()!;
    h.provider.generateStructured.mockImplementation(async request => {
      if (request.input.parts[0]?.partNumber === 2) throw new AiError(code, true, 65000);
      return real(request);
    });
    await expect(assessWritingByParts(h.provider, h.input, 'model', 'hash', undefined, async cache => { checkpoint = cache; })).rejects.toThrow(code);
    expect(Object.keys(checkpoint!.parts)).toEqual(['1']);
    h.provider.generateStructured.mockReset().mockImplementation(real);
    await assessWritingByParts(h.provider, h.input, 'model', 'hash', checkpoint, async cache => { checkpoint = cache; });
    expect(h.provider.generateStructured).toHaveBeenCalledTimes(4);
    expect(h.provider.generateStructured.mock.calls[0][0].input.parts[0].partNumber).toBe(2);
  });
  it('does not fabricate feedback for blank Parts and rejects invented synthesis evidence', async () => {
    const h = fixture();
    for (const part of h.input.parts) if (part.partNumber !== 2) for (const q of part.questions) { q.response = ''; q.wordCount = 0; }
    const real = h.provider.generateStructured.getMockImplementation()!;
    h.provider.generateStructured.mockImplementation(async request => {
      if (request.input.scope === 'FULL_SKILL') {
        const raw = await real(request);
        raw.cefr.evidence[0].evidenceId = 'invented'; return raw;
      }
      return real(request);
    });
    await expect(assessWritingByParts(h.provider, h.input, 'model', 'hash', undefined, async () => undefined)).rejects.toThrow('AI_WRITING_EVIDENCE_INVALID');
    expect(h.provider.generateStructured).toHaveBeenCalledTimes(2);
  });
});
