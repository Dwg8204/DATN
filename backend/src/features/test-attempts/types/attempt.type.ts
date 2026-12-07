import type { WritingAssessment, FeedbackLocale } from '../../writing-assessment/contracts/writing-assessment-output';

export type SkillComponent = 'GRAMMAR_VOCAB' | 'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING';
export type TestComponent = SkillComponent | 'FULL_TEST';
export type AttemptPurpose = 'EXAM' | 'PRACTICE';
export type AnswerKind = 'CHOICE' | 'MATCH' | 'TEXT' | 'AUDIO';
export type Answer =
  | { kind: 'CHOICE' | 'MATCH'; optionId: string }
  | { kind: 'TEXT'; text: string }
  | { kind: 'AUDIO'; mediaKey: string };
export type Answers = Record<string, Answer>;

export type AssessableItem = {
  key: string;
  partNumber: number;
  kind: AnswerKind;
  optionIds?: string[];
  correctOptionId?: string;
  points: number;
  explanation?: string;
  sampleAnswer?: string;
  maxCharacters?: number;
};

export type AssessmentPaper = {
  component: SkillComponent;
  title: string;
  mode: string;
  parts: Record<string, unknown>;
  items: AssessableItem[];
};

export type AttemptRow = {
  full_test_attempt_id?: string | null;
  id: string;
  student_id: string;
  snapshot_id: string;
  test_id: string;
  version: number;
  component: SkillComponent;
  purpose: AttemptPurpose;
  scope: 'PART' | 'FULL_SKILL';
  part_number: number | null;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'ABANDONED';
  grading_status: string;
  assessment_revision: number;
  feedback_locale?: FeedbackLocale;
  result: AssessmentResult | Record<string, unknown> | null;
  score: string | null;
  max_score: string | null;
  estimated_cefr: string | null;
  started_at: Date;
  expires_at: Date | null;
  submitted_at: Date | null;
  completed_at: Date | null;
};

export type LockedAttemptRow = Omit<AttemptRow, 'test_id' | 'version'> & {
  test_id?: string;
  version?: number;
  test_title?: string;
};
export type AttemptMetadata = Pick<AttemptRow, 'id' | 'snapshot_id' | 'component' | 'purpose' | 'full_test_attempt_id'>;

export type ProgressRow = {
  attempt_id: string;
  answers: Answers;
  progress: Record<string, unknown>;
  revision: number;
  saved_at: Date;
  sealed_at: Date | null;
};
export type SavedProgressRow = Pick<ProgressRow, 'revision' | 'saved_at' | 'progress'>;

export type ItemOutcome = {
  key: string;
  partNumber: number;
  outcome: 'CORRECT' | 'INCORRECT' | 'SKIPPED' | 'PENDING' | 'ASSESSED';
  score: number;
  maxScore: number;
  /** Response-only field. Answers remain canonical in attempt_progress.answers. */
  selectedAnswer?: Answer | null;
  /** Human-readable selected option, resolved from the snapshot for display only. */
  selectedAnswerText?: string | null;
  assessment?: { transcript: string; feedback: string; criteria: Record<string, number>; qualityFlags: string[];
    details?: import('../assessments/speaking-ai-policy').SpeakingFeedbackDetail };
};
export type AssessmentResult = {
  scorePolicy?: string;
  schemaVersion: 1;
  method: 'OBJECTIVE' | 'PENDING_AI' | 'UNASSESSED' | 'SIMULATED' | 'AI';
  score: number | null;
  maxScore: number | null;
  counts: { correct: number; incorrect: number; skipped: number };
  parts: Array<{ partNumber: number; score: number | null; maxScore: number | null }>;
  items: ItemOutcome[];
  assistance?: { revealedKeys: string[] };
  gradingNotice?: string;
  writing?: WritingAssessment;
  speaking?: {
    provider: 'RANDOM' | 'LLM'; gradingRelease?: string; version: string; assessedAt: string;
    criteria: { grammarVocabulary: number; pronunciation: number; fluency: number; taskFulfillment: number };
    audit?: import('../assessments/speaking-ai-policy').AiAssessment['audit'];
    taskRatings?: import('../policies/aptis-productive-scale').TaskRating[];
    qualityFlags?: string[];
    aiCefrOpinion?: string | null;
    averagePercentage: number;
    estimatedCefr?: string | null;
    cefrReason?: string;
    partFeedback?: Array<{ partNumber: number; overview: string; strengths: string[]; weaknesses: string[]; suggestions: string[] }>;
    model?: string;
  };
};
