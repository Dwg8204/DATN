import { SkillComponent } from '../../test-attempts/types/attempt.type';
export const DEFAULT_ORDER = [
  'GRAMMAR_VOCAB',
  'READING',
  'LISTENING',
  'WRITING',
  'SPEAKING',
] as const;
export { DURATION_MINUTES } from '../../test-attempts/policies/exam-time.policy';
export function validOrder(order: unknown): order is SkillComponent[] {
  return (
    Array.isArray(order) &&
    order.length === DEFAULT_ORDER.length &&
    DEFAULT_ORDER.every((skill) => order.includes(skill))
  );
}
