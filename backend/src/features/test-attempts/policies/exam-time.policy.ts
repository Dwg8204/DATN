import { SkillComponent } from '../types/attempt.type';

// Exam timing is fixed per skill. Practice does not use an exam deadline.
export const DURATION_MINUTES: Record<SkillComponent, number> = {
  GRAMMAR_VOCAB: 25,
  READING: 35,
  LISTENING: 40,
  WRITING: 50,
  SPEAKING: 12,
};

export function examDurationMinutes(component: SkillComponent): number | null {
  return DURATION_MINUTES[component] ?? null;
}
