import { Module, Global } from '@nestjs/common';
import { GrammarTestContentService } from '../../grammar-tests/services/grammar-test-content.service';
import { ReadingTestContentService } from '../../reading-tests/services/reading-test-content.service';
import { ListeningTestContentService } from '../../listening-tests/services/listening-test-content.service';
import { WritingTestContentService } from '../../writing-tests/services/writing-test-content.service';
import { SpeakingTestContentService } from '../../speaking-tests/services/speaking-test-content.service';
import { FullTestEligibilityPolicy } from './full-test-eligibility.policy';
@Global()
@Module({
  providers: [
    GrammarTestContentService,
    ReadingTestContentService,
    ListeningTestContentService,
    WritingTestContentService,
    SpeakingTestContentService,
    FullTestEligibilityPolicy,
  ],
  exports: [FullTestEligibilityPolicy],
})
export class FullTestEligibilityModule {}
