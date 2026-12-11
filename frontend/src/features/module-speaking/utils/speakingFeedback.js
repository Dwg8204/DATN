export function speakingCriterionLabel(assessment, key) {
  const value = assessment?.criteria?.[key];
  const unavailable = assessment?.qualityFlags?.some(flag =>
    flag === 'NO_SPEECH' || flag === 'INSUFFICIENT_EVIDENCE');
  if (unavailable || !Number.isFinite(value) || value < 0 || value > 100)
    return 'writingAi.NOT_ASSESSABLE';
  if (value >= 90) return 'speakingDetailedFeedback.excellent';
  if (value >= 75) return 'writingAi.STRONG';
  if (value >= 50) return 'writingAi.ADEQUATE';
  return 'writingAi.NEEDS_IMPROVEMENT';
}

const criteria = ['grammarVocabulary', 'pronunciation', 'fluency', 'taskFulfillment'];

// Rank recurring observations first and sample across Parts before taking a second
// observation from one Part. Shared findings appear once in the whole report.
function reportFindings(assessment) {
  const parts = assessment.partFeedback ?? [];
  const used = new Set();
  const fields = [
    ['strengths', 'writingAi.strengths'], ['weaknesses', 'writingAi.weaknesses'],
    ['scoreReason', 'speakingDetailedFeedback.scoreReason'],
    ['nextLevelBarrier', 'speakingDetailedFeedback.nextLevelBarrier'],
    ['suggestions', 'writingAi.priorities'],
  ];
  return fields.flatMap(([field, title]) => {
    if (assessment.transcriptOnly && ['scoreReason','nextLevelBarrier'].includes(field)) return [];
    const findings = new Map();
    for (const part of parts) {
      const values = [part[field] ?? (field === 'scoreReason' ? part.overview : [])].flat();
      const seen = new Set();
      values.forEach((value, index) => {
        if (typeof value !== 'string') return;
        const text = value.trim().replace(/^Bạn đáp ứng yêu cầu ở [0-9]+\/[0-9]+ câu hỏi\.\s*/u, '');
        const key = text.toLocaleLowerCase().replace(/[.!?]+$/, '');
        if (!key || seen.has(key) || used.has(key)) return;
        seen.add(key);
        const item = findings.get(key) ?? {key, text, count:0, index};
        item.count++;
        item.index = Math.min(item.index,index);
        findings.set(key,item);
      });
    }
    const selected = [...findings.values()].sort((a,b) => b.count-a.count || a.index-b.index).slice(0,2);
    selected.forEach(item => used.add(item.key));
    return selected.length ? [{title, text:selected.map(item => item.text).join(' ')}] : [];
  });
}

export function speakingOverallReport(assessment, t) {
  if (assessment?.provider !== 'LLM') return null;
  const findings = reportFindings(assessment);
  if (assessment.transcriptOnly) return assessment.overallSummary
    ? { summary: assessment.overallSummary, ...(findings.length && {findings}) } : null;

  const message = (key, values) => t('speakingDetailedFeedback.report.' + key, values);
  const ratings = assessment.taskRatings ?? [];
  if (ratings.some(row => !row.hasLanguage)) {
    return {
      summary: message(ratings.some(row => row.hasLanguage) ? 'partial' : 'noSpeech'),
      practice: message('recording'), findings,
    };
  }
  const ranked = criteria.filter(key => Number.isFinite(assessment.criteria?.[key]))
    .sort((a, b) => assessment.criteria[b] - assessment.criteria[a]);
  if (ranked.length !== criteria.length || (!ratings.length && !ranked.some(key => assessment.criteria[key] > 0))) return null;

  const best = ranked[0], focus = ranked[ranked.length - 1];
  const level = key => t(speakingCriterionLabel(assessment, key));
  const sameLevel = speakingCriterionLabel(assessment, best) === speakingCriterionLabel(assessment, focus);
  const name = key => t('ragAdmin.criteria.' + key);
  const summary = sameLevel
    ? message('balanced', { level: level(best) })
    : message('profile', { best: name(best), bestLevel: level(best), focus: name(focus), focusLevel: level(focus) });
  const flags = assessment.qualityFlags ?? [];
  const grammarLimited = flags.includes('GRAMMAR_TARGET_LEVEL_MISSING');
  const questions = Object.values(assessment.audit ?? {}).flatMap(part => part.questionAdequacy ?? []);
  const coverage = questions.length ? message('answered', {
    count: questions.filter(q => q.onTopic === 'YES' && q.status !== 'OFF_TOPIC' && q.status !== 'MISSING').length,
    total: questions.length,
  }) : '';
  const limitation = grammarLimited ? message('grammarLimit') :
    flags.includes('RATING_CAPPED_EVIDENCE') ? message('evidenceLimit') : '';
  const reason = [coverage, limitation].filter(Boolean).join(' ');
  let priority = focus;
  if (assessment.criteria[best] === assessment.criteria[focus])
    priority = assessment.criteria[best] < 50 ? 'foundation' : 'balanced';
  if (grammarLimited) priority = 'grammarVocabulary';
  const practice = message('practice.' + priority);
  return { summary, reason, findings, practice: findings.some(row => row.title === 'writingAi.priorities') ? null : practice };
}
