import { Injectable } from '@nestjs/common';
import { GrammarTestContentService } from '../../grammar-tests/services/grammar-test-content.service';
import { ReadingTestContentService } from '../../reading-tests/services/reading-test-content.service';
import { ListeningTestContentService } from '../../listening-tests/services/listening-test-content.service';
import { WritingTestContentService } from '../../writing-tests/services/writing-test-content.service';
import { SpeakingTestContentService } from '../../speaking-tests/services/speaking-test-content.service';
import {
  AttemptPurpose,
  SkillComponent,
  TestComponent,
} from '../../test-attempts/types/attempt.type';

export interface Candidate {
  component: TestComponent;
  purpose: AttemptPurpose;
  scope: string;
  status: string;
  archived_at: Date | null;
  is_placement: boolean;
  published_snapshot_id: string | null;
  schema_version: number;
}
@Injectable()
export class FullTestEligibilityPolicy {
  constructor(
    private readonly grammar: GrammarTestContentService,
    private readonly reading: ReadingTestContentService,
    private readonly listening: ListeningTestContentService,
    private readonly writing: WritingTestContentService,
    private readonly speaking: SpeakingTestContentService,
  ) {}
  eligible(
    candidate: Candidate,
    skill: SkillComponent,
    purpose: AttemptPurpose,
    snapshot: unknown,
  ): boolean {
    if (
      candidate.component !== skill ||
      candidate.purpose !== purpose ||
      candidate.scope !== 'FULL_SKILL' ||
      candidate.status !== 'PUBLISHED' ||
      candidate.archived_at !== null ||
      candidate.is_placement ||
      !candidate.published_snapshot_id ||
      candidate.schema_version !== 1
    )
      return false;
    const payload = snapshot as {
      mode?: string;
      component?: string;
      purpose?: string;
      parts?: Record<number, unknown>;
    } | null;
    if (
      payload?.mode !== 'full' ||
      !payload.parts ||
      (payload.component && payload.component !== skill) ||
      (payload.purpose && payload.purpose !== purpose)
    )
      return false;
    if (
      !(skill === 'GRAMMAR_VOCAB' ? [1, 2] : [1, 2, 3, 4]).every(
        (part) => payload.parts![part],
      )
    )
      return false;
    try {
      switch (skill) {
        case 'GRAMMAR_VOCAB':
          this.grammar.assertPublishable(
            snapshot as Parameters<
              GrammarTestContentService['assertPublishable']
            >[0],
          );
          break;
        case 'READING':
          this.reading.assertPublishable(
            snapshot as Parameters<
              ReadingTestContentService['assertPublishable']
            >[0],
          );
          break;
        case 'LISTENING':
          this.listening.assertPublishable(
            snapshot as Parameters<
              ListeningTestContentService['assertPublishable']
            >[0],
          );
          break;
        case 'WRITING':
          this.writing.assertPublishable(
            snapshot as Parameters<
              WritingTestContentService['assertPublishable']
            >[0],
          );
          break;
        case 'SPEAKING':
          this.speaking.assertPublishable(
            snapshot as Parameters<
              SpeakingTestContentService['assertPublishable']
            >[0],
          );
          break;
      }
      return true;
    } catch {
      return false;
    }
  }
}

/** Composition root for CLI seeds and tests that run without a Nest application. */
export function standaloneEligibilityPolicy() {
  return new FullTestEligibilityPolicy(
    new GrammarTestContentService(),
    new ReadingTestContentService(),
    new ListeningTestContentService(),
    new WritingTestContentService(),
    new SpeakingTestContentService(),
  );
}
