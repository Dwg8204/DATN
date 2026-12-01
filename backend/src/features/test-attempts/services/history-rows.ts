import { readingCefrEstimate } from '../policies/reading-cefr.policy';
export function presentHistoryRows(rows: Record<string, unknown>[]) {
  return rows.map(({ readingGrade, ...row }) => {
    if (row.component !== 'READING' || !readingGrade) return row;
    const estimate = readingCefrEstimate({
      component: 'READING',
      scope: String(row.scope),
      status: String(row.status),
      score: row.score as number | null,
      max_score: row.maxScore as number | null,
      result: readingGrade as Parameters<
        typeof readingCefrEstimate
      >[0]['result'],
    });
    return { ...row, estimatedCefr: estimate?.level ?? null };
  });
}
