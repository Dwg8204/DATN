import { SkillComponent } from '../../test-attempts/types/attempt.type';
export interface PinnedTest {
  testId: string;
  snapshotId: string;
  title: string;
  durationMinutes: number;
}
export interface FullTestSnapshot {
  kind: 'FULL_TEST';
  details: { title: string; description?: string; cover?: unknown };
  order: SkillComponent[];
  components: Array<PinnedTest & { component: SkillComponent }>;
}
export interface FullTestProgress {
  kind: 'FULL_TEST';
  policyVersion: 'fulltest-flow-v1';
  source: 'PRESET' | 'RANDOM' | 'MANUAL';
  set: { testId: string; version: number } | null;
  title: string;
  order: SkillComponent[];
  components: Record<SkillComponent, PinnedTest>;
  currentIndex: number;
  transition: { after?: SkillComponent; deadline: string } | null;
  endedAt?: string;
  endedEarly: boolean;
  practiceExpiresAt: string | null;
}
