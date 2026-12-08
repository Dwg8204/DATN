// British Council, Aptis Scoring System v2.0 (2020), Appendix, Table 13.
export const APTIS_GENERAL_CUT_SCORES = {
  LISTENING: [8, 16, 24, 34, 42],
  READING: [8, 16, 26, 38, 46],
  SPEAKING: [4, 16, 26, 41, 48],
  WRITING: [6, 18, 26, 40, 48],
} as const;
export const APTIS_GENERAL_BANDS = ['A1', 'A2', 'B1', 'B2', 'C'] as const;

// British Council Aptis Technical Manual v2.2, Table 12 (scale points).
export const APTIS_GENERAL_SEM = {
  GRAMMAR_VOCAB: 2.97, LISTENING: 3.83, READING: 4.03, SPEAKING: 3.7, WRITING: 2,
} as const;
